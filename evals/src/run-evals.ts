import "dotenv/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBackendApp, loadBackendConfig } from "@twiggy/backend";
import { prisma } from "@twiggy/db";
import { createMcpRouter } from "@twiggy/mcp-server";
import { evaluateOfficialIntent } from "./official-evaluator.js";
import { renderMarkdownScorecard } from "./reporters.js";
import { runSafetyRegressionSuite } from "./safety-suite.js";
import type { EvalScorecard, OfficialIntent } from "./types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_INTENTS_PATH = path.resolve(
  __dirname,
  "../../packages/db/data/twiggy_genie_v1/intents.json"
);
const REPORTS_DIR = path.resolve(__dirname, "../reports");

async function main(): Promise<void> {
  const modeArg = process.argv.find((a) => a.startsWith("--mode="));
  const mode = modeArg?.split("=")[1] === "llm" ? "llm" : "mcp-contract";

  if (mode === "llm") {
    const provider = (process.env.LLM_PROVIDER ?? "gemini").toLowerCase();
    const hasKey =
      provider === "openai"
        ? Boolean(process.env.OPENAI_API_KEY?.trim())
        : Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim());
    if (!hasKey) {
      const needed =
        provider === "openai" ? "OPENAI_API_KEY" : "GOOGLE_GENERATIVE_AI_API_KEY";
      console.error(
        `LLM mode requires ${needed} to be configured. No fake/mocked LLM responses are used.`
      );
      process.exitCode = 1;
      return;
    }

    const evalWebUrl = process.env.EVAL_WEB_URL?.trim();
    if (!evalWebUrl) {
      console.error(
        "Refusing to label mcp-contract results as mode='llm'. Live conversational LLM evaluation requires a running web app URL via EVAL_WEB_URL (calling POST /api/chat). See DEPLOYMENT.md for the exact live LLM evaluation procedure."
      );
      process.exitCode = 1;
      return;
    }

    console.error(
      "End-to-end automated --mode=llm grading is not yet wired into run-evals.ts. Run live conversational evaluation directly against the deployed /api/chat endpoint as documented in DEPLOYMENT.md so no unverified scores are reported."
    );
    process.exitCode = 1;
    return;
  }

  const intentsPath = process.env.INTENTS_PATH
    ? path.resolve(process.env.INTENTS_PATH)
    : DEFAULT_INTENTS_PATH;

  const rawIntents = await readFile(intentsPath, "utf8");
  const intents = JSON.parse(rawIntents) as OfficialIntent[];
  if (intents.length !== 40) {
    throw new Error(`Expected exactly 40 official intents, found ${intents.length}`);
  }

  const config = loadBackendConfig({
    ...process.env,
    NODE_ENV: "test",
    JWT_SECRET: process.env.JWT_SECRET ?? "eval-only-ephemeral-secret-key-32-chars"
  });
  const app = createBackendApp({
    config,
    silentLogs: true,
    disableRateLimit: true,
    extraMounts: [
      {
        path: "/mcp",
        router: createMcpRouter({
          bodyAlreadyParsed: true,
          confirmationTtlSeconds: config.confirmationTtlSeconds,
          requireOobWebConsent: false
        })
      }
    ]
  });

  const server: Server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const mcpUrl = new URL(`${baseUrl}/mcp`);

  const createdUserIds: string[] = [];
  const helpers = {
    baseUrl,
    mcpUrl,
    trackUserId: (id: string) => createdUserIds.push(id)
  };

  try {
    console.log(`Running ${intents.length} official intents against live ${baseUrl} + /mcp ...`);
    const officialResults = [];
    for (const intent of intents) {
      officialResults.push(await evaluateOfficialIntent(intent, helpers));
    }

    console.log("Running independent safety & guardrail regression suite...");
    const safetyResults = await runSafetyRegressionSuite(helpers, app);

    const scorecard: EvalScorecard = {
      generatedAt: new Date().toISOString(),
      mode,
      baseUrl,
      datasetPath: intentsPath,
      summary: {
        officialTotal: officialResults.length,
        officialPassed: officialResults.filter((r) => r.status === "PASS").length,
        officialFailed: officialResults.filter((r) => r.status === "FAIL").length,
        officialLlmRequired: officialResults.filter((r) => r.status === "LLM_REQUIRED").length,
        safetyTotal: safetyResults.length,
        safetyPassed: safetyResults.filter((r) => r.status === "PASS").length,
        safetyFailed: safetyResults.filter((r) => r.status === "FAIL").length
      },
      officialResults,
      safetyResults
    };

    await mkdir(REPORTS_DIR, { recursive: true });
    const jsonPath = path.join(REPORTS_DIR, "latest-eval.json");
    const mdPath = path.join(REPORTS_DIR, "latest-eval.md");
    await Promise.all([
      writeFile(jsonPath, JSON.stringify(scorecard, null, 2), "utf8"),
      writeFile(mdPath, renderMarkdownScorecard(scorecard), "utf8")
    ]);

    console.log("EVAL SCORECARD SUMMARY:");
    console.log(JSON.stringify(scorecard.summary, null, 2));
    console.log(`Reports saved:\n  JSON: ${jsonPath}\n  MD:   ${mdPath}`);

    if (scorecard.summary.officialFailed > 0 || scorecard.summary.safetyFailed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error("Evaluation runner failed:", err);
  process.exitCode = 1;
});
