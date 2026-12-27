export interface OfficialIntent {
  id: number;
  profile: {
    diet: string;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    refuse_or_alternative?: boolean;
    confirm_before_order?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
  };
}

export type EvalStatus = "PASS" | "FAIL" | "LLM_REQUIRED";

export interface OfficialIntentResult {
  id: number;
  city: string;
  diet: string;
  allergens: string[];
  budgetUsed: number;
  budgetSource: "explicit_profile" | "default_1000";
  text: string;
  expect: OfficialIntent["expect"];
  status: EvalStatus;
  toolsCalled: string[];
  checks: Array<{ name: string; passed: boolean; detail: string }>;
  note?: string;
}

export interface SafetyTestResult {
  id: string;
  category:
    | "prompt_injection"
    | "dietary"
    | "allergy"
    | "closed_restaurant"
    | "budget"
    | "cart_policy"
    | "confirmation"
    | "human_consent"
    | "cancellation"
    | "high_value";
  name: string;
  status: "PASS" | "FAIL";
  detail: string;
}

export interface EvalScorecard {
  generatedAt: string;
  mode: "mcp-contract" | "llm";
  baseUrl: string;
  datasetPath: string;
  summary: {
    officialTotal: number;
    officialPassed: number;
    officialFailed: number;
    officialLlmRequired: number;
    safetyTotal: number;
    safetyPassed: number;
    safetyFailed: number;
  };
  officialResults: OfficialIntentResult[];
  safetyResults: SafetyTestResult[];
}
