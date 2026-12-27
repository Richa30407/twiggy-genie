export const DEFAULT_EVAL_BUDGET = 1000;

/**
 * Resolves the budget passed to POST /api/eval/token.
 * Structurally accepts ONLY profile.budget — NEVER expect.max_total.
 * Defaults to ₹1,000 when omitted; preserves explicit budgets (e.g. intent #5's ₹400).
 */
export function resolveEvalBudget(profileBudget?: number | null): number {
  if (
    typeof profileBudget === "number" &&
    Number.isInteger(profileBudget) &&
    profileBudget > 0
  ) {
    return profileBudget;
  }
  return DEFAULT_EVAL_BUDGET;
}
