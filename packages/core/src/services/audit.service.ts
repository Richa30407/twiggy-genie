import {
  type GuardrailRule,
  type GuardrailSeverity,
  type Prisma,
  prisma
} from "@twiggy/db";

export interface GuardrailEventInput {
  userId?: string | null;
  source: "mcp" | "chat" | "api";
  toolOrRoute: string;
  rule: GuardrailRule;
  severity: GuardrailSeverity;
  details: Prisma.InputJsonValue;
}

export async function logGuardrailEvent(input: GuardrailEventInput): Promise<void> {
  await prisma.guardrailEvent.create({
    data: {
      userId: input.userId ?? null,
      source: input.source,
      toolOrRoute: input.toolOrRoute,
      rule: input.rule,
      severity: input.severity,
      details: input.details
    }
  });
}
