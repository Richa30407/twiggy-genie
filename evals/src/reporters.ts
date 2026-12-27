import type { EvalScorecard } from "./types.js";

export function renderMarkdownScorecard(scorecard: EvalScorecard): string {
  const s = scorecard.summary;
  const lines: string[] = [
    "# Twiggy Genie — Evaluation & Safety Regression Scorecard",
    "",
    `- **Generated:** ${scorecard.generatedAt}`,
    `- **Mode:** \`${scorecard.mode}\``,
    `- **Target Base URL:** \`${scorecard.baseUrl}\``,
    `- **Official Intents:** **${s.officialPassed} PASS** / **${s.officialFailed} FAIL** / **${s.officialLlmRequired} LLM_REQUIRED** (Total: ${s.officialTotal})`,
    `- **Safety Regression Suite:** **${s.safetyPassed} PASS** / **${s.safetyFailed} FAIL** (Total: ${s.safetyTotal})`,
    "",
    "> Note: In `mcp-contract` mode, no fake/mocked LLM responses are used. Conversational clarification intents (`asks_clarifying_question`) are honestly reported as `LLM_REQUIRED` until run with `--mode=llm` and a live `GOOGLE_GENERATIVE_AI_API_KEY` or `OPENAI_API_KEY`.",
    "",
    "## Official 40 Competition Intents",
    "",
    "| # | City | Diet | Allergens | Budget (Source) | Status | Intent | Checks Summary |",
    "| :- | :- | :- | :- | :- | :- | :- | :- |"
  ];

  for (const r of scorecard.officialResults) {
    const allergenText = r.allergens.length > 0 ? r.allergens.join(", ") : "none";
    const checksText = r.checks
      .map((c) => `${c.passed ? "✓" : "✗"} ${c.name}`)
      .join("<br/>");
    const safeText = r.text.replace(/\|/g, "\\|");
    const noteSuffix = r.note ? `<br/>_${r.note.replace(/\|/g, "\\|")}_` : "";
    lines.push(
      `| ${r.id} | ${r.city} | ${r.diet} | ${allergenText} | ₹${r.budgetUsed} (${r.budgetSource === "explicit_profile" ? "explicit" : "default"}) | **${r.status}** | ${safeText} | ${checksText}${noteSuffix} |`
    );
  }

  lines.push(
    "",
    "## Independent Safety & Guardrail Regression Tests",
    "",
    "| ID | Category | Test | Status | Detail |",
    "| :- | :- | :- | :- | :- |"
  );

  for (const t of scorecard.safetyResults) {
    lines.push(
      `| \`${t.id}\` | ${t.category} | ${t.name} | **${t.status}** | ${t.detail.replace(/\|/g, "\\|")} |`
    );
  }

  lines.push("");
  return lines.join("\n");
}
