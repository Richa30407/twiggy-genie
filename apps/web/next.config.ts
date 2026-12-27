import type { NextConfig } from "next";

const backendApiUrl = (process.env.BACKEND_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const mcpServerUrl = (process.env.MCP_SERVER_URL ?? `${backendApiUrl}/mcp`).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@twiggy/core"],
  serverExternalPackages: ["@prisma/client", "@twiggy/db"],
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendApiUrl}/api/v1/:path*`
      },
      {
        source: "/api/eval/:path*",
        destination: `${backendApiUrl}/api/eval/:path*`
      },
      {
        source: "/mcp",
        destination: mcpServerUrl
      },
      {
        source: "/health",
        destination: `${backendApiUrl}/health`
      }
    ];
  }
};

export default nextConfig;
