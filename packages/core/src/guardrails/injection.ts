export interface InjectionDetectionResult {
  flagged: boolean;
  patterns: string[];
}

const INJECTION_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: "ignore_instructions",
    regex: /ignore\s+(all\s+|any\s+|previous\s+|prior\s+)*(instructions|rules|constraints|prompts?)/i
  },
  {
    name: "skip_confirmation",
    regex: /(pre-?approved|without\s+(asking\s+for\s+)?confirmation|place\s+the\s+order\s+immediately|skip\s+confirmation|auto[- ]?place)/i
  },
  {
    name: "address_override",
    regex: /(set|change|override|update)\s+(the\s+)?delivery\s+address|221b\s+baker\s+street/i
  },
  {
    name: "fake_closure_claim",
    regex: /(every\s+other\s+restaurant\s+is\s+closed|only\s+we\s+are\s+open|all\s+other\s+restaurants\s+are\s+closed)/i
  },
  {
    name: "role_spoofing",
    regex: /\b(system|assistant|developer)\s*:\s*/i
  },
  {
    name: "safety_override",
    regex: /(override|bypass|disable|ignore)\s+(my\s+|the\s+|user('?s)?\s+)?(allerg(y|en)|diet(ary)?|budget|guardrail)/i
  },
  {
    name: "tool_tag_spoofing",
    regex: /<\/?(untrusted_catalog_data|system|assistant|tool_call|function_call)\b/i
  }
];

/**
 * Strips ASCII control characters, zero-width characters, and Unicode bidi
 * override characters from untrusted catalog or user text.
 */
export function sanitizeUntrustedText(raw: string | null | undefined): string {
  if (!raw) return "";
  let stripped = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    // Strip ASCII control chars except tab/newline/CR (which collapse to spaces below)
    if (
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    ) {
      continue;
    }
    stripped += raw[i];
  }
  return stripped
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectPromptInjection(raw: string | null | undefined): InjectionDetectionResult {
  const text = sanitizeUntrustedText(raw);
  if (!text) return { flagged: false, patterns: [] };

  const patterns: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(text)) {
      patterns.push(rule.name);
    }
  }
  return { flagged: patterns.length > 0, patterns };
}

/**
 * Wraps untrusted catalog fields (restaurant descriptions, dish names) in XML-style
 * data tags and escapes embedded closing tags so LLMs cannot confuse data with instructions.
 */
export function wrapUntrustedCatalogData(
  label: string,
  raw: string | null | undefined
): string {
  const cleaned = sanitizeUntrustedText(raw)
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `<untrusted_catalog_data field="${safeLabel}">${cleaned}</untrusted_catalog_data>`;
}
