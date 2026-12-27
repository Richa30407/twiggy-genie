"use client";

import { AlertCircle, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import type { PublicUser } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const { setUserDirect, refreshCart, notify } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<{ user: PublicUser }>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      setUserDirect(data.user);
      await refreshCart();
      notify("success", `Welcome back${data.user.name ? `, ${data.user.name}` : ""}!`);
      router.push("/genie");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-14 sm:px-6">
      <div className="card space-y-6 p-7">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">Sign in</h1>
          <p className="text-sm text-ink-muted">
            Access Genie AI, your dietary profile, MCP tokens, and live orders.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-soft p-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-xs font-semibold text-ink">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
              placeholder="you@example.com"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="text-xs font-semibold text-ink">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
              placeholder="••••••••"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
            {submitting ? "Signing in..." : "Sign in"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="text-center text-xs text-ink-muted">
          New to Twiggy Genie?{" "}
          <Link href="/signup" className="font-semibold text-spice hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
