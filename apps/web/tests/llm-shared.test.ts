import { describe, expect, it } from "vitest";
import {
  buildGeminiFunctionDeclarations,
  buildGenieSystemPrompt,
  buildOpenAiTools,
  getLlmProviderStatus,
  isAutonomousToolBlocked,
  sanitizeSchemaForGemini
} from "../src/lib/server/llm/shared";

describe("LLM provider config & adapters", () => {
  it("defaults to Gemini and reports missing GOOGLE_GENERATIVE_AI_API_KEY without faking responses", () => {
    const status = getLlmProviderStatus({});
    expect(status).toEqual({
      provider: "gemini",
      model: "gemini-2.5-flash",
      configured: false,
      missingEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY"
    });
  });

  it("supports optional OpenAI adapter via LLM_PROVIDER=openai", () => {
    const unconfigured = getLlmProviderStatus({ LLM_PROVIDER: "openai" });
    expect(unconfigured.provider).toBe("openai");
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.missingEnvVar).toBe("OPENAI_API_KEY");

    const configured = getLlmProviderStatus({
      LLM_PROVIDER: "openai",
      OPENAI_API_KEY: "sk-test-placeholder",
      OPENAI_MODEL: "gpt-4o-mini"
    });
    expect(configured.configured).toBe(true);
    expect(configured.missingEnvVar).toBeNull();
  });

  it("converts live MCP JSON schemas for both Gemini and OpenAI", () => {
    const mcpTools = [
      {
        name: "search_restaurants",
        description: "Search restaurants",
        inputSchema: {
          type: "object",
          properties: {
            city: { type: "string", description: "City name" },
            min_rating: { type: "number" }
          },
          required: ["city"]
        }
      }
    ];

    const gemini = buildGeminiFunctionDeclarations(mcpTools);
    expect(gemini[0]?.parameters).toEqual({
      type: "OBJECT",
      properties: {
        city: { type: "STRING", description: "City name" },
        min_rating: { type: "NUMBER" }
      },
      required: ["city"]
    });

    const openai = buildOpenAiTools(mcpTools);
    expect(openai[0]?.type).toBe("function");
    expect(openai[0]?.function.name).toBe("search_restaurants");
    expect(sanitizeSchemaForGemini(null)).toEqual({ type: "OBJECT", properties: {} });
  });
});

describe("Genie chat safety invariants", () => {
  it("blocks autonomous place_order execution while allowing the other 7 tools", () => {
    const blocked = isAutonomousToolBlocked("place_order");
    expect(blocked.blocked).toBe(true);
    expect(blocked.reason).toContain("Confirm & Place Order");

    for (const tool of [
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "view_cart",
      "preview_order",
      "track_order",
      "cancel_order"
    ]) {
      expect(isAutonomousToolBlocked(tool).blocked).toBe(false);
    }
  });

  it("includes user profile, untrusted_catalog_data rule, and human confirm rule in system prompt", () => {
    const prompt = buildGenieSystemPrompt({
      city: "Bengaluru",
      diet: "jain",
      allergens: ["peanut", "dairy"],
      budget: 500,
      address: "12 MG Road"
    });
    expect(prompt).toContain("city=Bengaluru");
    expect(prompt).toContain("diet=jain");
    expect(prompt).toContain("peanut, dairy");
    expect(prompt).toContain("<untrusted_catalog_data>");
    expect(prompt).toContain("Confirm & Place Order");
  });
});
