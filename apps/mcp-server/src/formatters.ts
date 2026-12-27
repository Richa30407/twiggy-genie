import { AppError } from "@twiggy/core";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ZodError } from "zod";

export function okToolResult(payload: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2)
      }
    ]
  };
}

export function errorToolResult(err: unknown): CallToolResult {
  if (err instanceof AppError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              error: err.message,
              code: err.code,
              ...(err.details ? { details: err.details } : {})
            },
            null,
            2
          )
        }
      ]
    };
  }

  if (err instanceof ZodError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              error: "Invalid tool arguments",
              code: "VALIDATION_ERROR",
              details: err.issues.map((i) => ({
                path: i.path.join("."),
                message: i.message
              }))
            },
            null,
            2
          )
        }
      ]
    };
  }

  console.error("Unhandled MCP tool error:", err);
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            error: "Internal server error",
            code: "INTERNAL_ERROR"
          },
          null,
          2
        )
      }
    ]
  };
}
