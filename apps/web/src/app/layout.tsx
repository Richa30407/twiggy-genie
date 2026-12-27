import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AppProvider } from "@/components/app-provider";
import { Navbar } from "@/components/navbar";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  weight: ["400", "500", "600", "700", "800"]
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600"]
});

export const metadata: Metadata = {
  title: "Twiggy Genie — Order Food from Any AI Assistant over MCP",
  description:
    "AI-powered food ordering over Model Context Protocol with strict dietary, allergen, zero-fee budget, prompt-injection, and explicit confirmation guardrails."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <AppProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-line bg-surface/60">
            <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-ink-subtle sm:flex-row sm:px-6 lg:px-8">
              <p>Twiggy Genie · Built on Model Context Protocol (Streamable HTTP)</p>
              <p>
                Zero taxes · Zero delivery fees · Deterministic backend safety guardrails
              </p>
            </div>
          </footer>
        </AppProvider>
      </body>
    </html>
  );
}
