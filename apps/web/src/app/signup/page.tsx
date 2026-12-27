"use client";

import { AlertCircle, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type DietType,
  type PublicUser
} from "@/lib/types";

export default function SignupPage() {
  const router = useRouter();
  const { setUserDirect, refreshCart, notify } = useApp();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(id: string) {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const data = await apiFetch<{ user: PublicUser }>("/api/v1/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim() || undefined,
          email,
          password,
          city,
          address: address.trim() || undefined,
          diet,
          allergens,
          budget: Number(budget)
        })
      });
      setUserDirect(data.user);
      await refreshCart();
      notify("success", "Account created with your safety preferences!");
      router.push("/genie");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Unable to create account.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="card space-y-6 p-7 sm:p-8">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">
            Create your Twiggy Genie profile
          </h1>
          <p className="text-sm text-ink-muted">
            Your dietary, allergen, and budget rules are enforced deterministically on
            every menu, cart, and MCP request.
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-soft p-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="signup-name" className="text-xs font-semibold text-ink">
                Full name
              </label>
              <input
                id="signup-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field"
                placeholder="Aarav Sharma"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="signup-email" className="text-xs font-semibold text-ink">
                Email address *
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="you@example.com"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="signup-password" className="text-xs font-semibold text-ink">
                Password (min 8 chars) *
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                placeholder="••••••••"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="signup-city" className="text-xs font-semibold text-ink">
                City *
              </label>
              <select
                id="signup-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="input-field"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="signup-address" className="text-xs font-semibold text-ink">
                Delivery address
              </label>
              <input
                id="signup-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="input-field"
                placeholder="12 MG Road, Indiranagar"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="signup-budget" className="text-xs font-semibold text-ink">
                Default budget (₹)
              </label>
              <input
                id="signup-budget"
                type="number"
                min={50}
                max={100000}
                required
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="input-field"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-ink">Dietary preference *</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {DIET_OPTIONS.map((opt) => {
                const selected = diet === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDiet(opt.value)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? "border-spice bg-spice-soft"
                        : "border-line bg-surface hover:bg-canvas"
                    }`}
                  >
                    <div className="text-sm font-bold text-ink">{opt.label}</div>
                    <div className="text-xs text-ink-muted">{opt.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-ink">Allergens to block</span>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map((a) => {
                const selected = allergens.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAllergen(a.id)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? "border-danger/40 bg-danger-soft text-danger"
                        : "border-line bg-surface text-ink-muted hover:border-ink/25"
                    }`}
                  >
                    {selected ? `✕ ${a.label}` : a.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
            {submitting ? "Creating account..." : "Create account & start ordering"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="text-center text-xs text-ink-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-spice hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
