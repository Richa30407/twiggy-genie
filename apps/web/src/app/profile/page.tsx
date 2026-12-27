"use client";

import {
  Check,
  Copy,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type ApiTokenItem,
  type DietType,
  type GuardrailEventItem,
  type PublicUser
} from "@/lib/types";

export default function ProfilePage() {
  const { user, loading: authLoading, setUserDirect, refreshCart, notify } = useApp();

  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [saving, setSaving] = useState(false);

  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [tokenLabel, setTokenLabel] = useState("claude-desktop");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [events, setEvents] = useState<GuardrailEventItem[]>([]);

  useEffect(() => {
    if (!user) return;
    setName(user.name ?? "");
    setCity(user.city);
    setAddress(user.address ?? "");
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(user.budget);
    setLat(user.lat !== null ? String(user.lat) : "");
    setLng(user.lng !== null ? String(user.lng) : "");
  }, [user]);

  const loadTokensAndAudit = useCallback(async () => {
    if (!user) return;
    try {
      const [tRes, eRes] = await Promise.all([
        apiFetch<{ tokens: ApiTokenItem[] }>("/api/v1/tokens"),
        apiFetch<{ events: GuardrailEventItem[] }>("/api/v1/guardrail-events")
      ]);
      setTokens(tRes.tokens);
      setEvents(eRes.events);
    } catch {
      // Errors handled silently on initial fetch
    }
  }, [user]);

  useEffect(() => {
    void loadTokensAndAudit();
  }, [loadTokensAndAudit]);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card space-y-4 p-8">
          <User className="mx-auto h-10 w-10 text-spice" />
          <h1 className="text-xl font-bold text-ink">Sign in to manage your profile</h1>
          <Link href="/login" className="btn-primary">
            Log in
          </Link>
        </div>
      </div>
    );
  }

  function toggleAllergen(id: string) {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiFetch<{ user: PublicUser }>("/api/v1/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim() || null,
          city,
          address: address.trim() || null,
          diet,
          allergens,
          budget: Number(budget),
          lat: lat.trim() === "" ? null : Number(lat),
          lng: lng.trim() === "" ? null : Number(lng)
        })
      });
      setUserDirect(data.user);
      await refreshCart();
      notify("success", "Safety profile updated.");
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Failed to save profile."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateToken(e: FormEvent) {
    e.preventDefault();
    try {
      const created = await apiFetch<{ token: string; label: string }>("/api/v1/tokens", {
        method: "POST",
        body: JSON.stringify({ label: tokenLabel.trim() || "mcp-client" })
      });
      setNewToken(created.token);
      await loadTokensAndAudit();
      notify("success", "MCP bearer token created. Copy it now — shown once.");
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Failed to issue token."
      );
    }
  }

  async function handleRevokeToken(id: string) {
    try {
      await apiFetch(`/api/v1/tokens/${id}`, { method: "DELETE" });
      await loadTokensAndAudit();
      notify("info", "Token revoked.");
    } catch {
      notify("error", "Could not revoke token.");
    }
  }

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2000);
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: `${origin}/mcp`,
          headers: {
            Authorization: `Bearer ${newToken ?? "<YOUR_MCP_TOKEN>"}`
          }
        }
      }
    },
    null,
    2
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">
          Profile & MCP Access
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Manage your safety preferences, scoped MCP bearer tokens, and guardrail audit log.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={(e) => void handleSaveProfile(e)} className="card space-y-5 p-6 lg:col-span-6">
          <div className="flex items-center gap-2 border-b border-line pb-3">
            <ShieldCheck className="h-5 w-5 text-safe" />
            <h2 className="text-base font-bold text-ink">Dietary & Delivery Safety</h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="prof-name" className="text-xs font-semibold text-ink">
                Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="prof-city" className="text-xs font-semibold text-ink">
                City
              </label>
              <select
                id="prof-city"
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

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="prof-address" className="text-xs font-semibold text-ink">
                Delivery address
              </label>
              <input
                id="prof-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="prof-budget" className="text-xs font-semibold text-ink">
                Max budget (₹)
              </label>
              <input
                id="prof-budget"
                type="number"
                min={50}
                max={100000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="prof-lat" className="text-xs font-semibold text-ink">
                Latitude (optional for ETA)
              </label>
              <input
                id="prof-lat"
                type="number"
                step="any"
                placeholder="City centroid fallback"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="input-field"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="prof-lng" className="text-xs font-semibold text-ink">
                Longitude (optional for ETA)
              </label>
              <input
                id="prof-lng"
                type="number"
                step="any"
                placeholder="City centroid fallback"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-ink">Dietary preference</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {DIET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDiet(opt.value)}
                  className={`rounded-xl border p-2.5 text-left text-xs transition-colors ${
                    diet === opt.value
                      ? "border-spice bg-spice-soft font-semibold text-ink"
                      : "border-line bg-surface text-ink-muted hover:bg-canvas"
                  }`}
                >
                  <div className="font-bold text-ink">{opt.label}</div>
                  <div>{opt.description}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-ink">Blocked allergens</span>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map((a) => {
                const selected = allergens.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAllergen(a.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      selected
                        ? "border-danger/40 bg-danger-soft text-danger"
                        : "border-line bg-surface text-ink-muted"
                    }`}
                  >
                    {selected ? `✕ ${a.label}` : a.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? "Saving..." : "Save safety profile"}
          </button>
        </form>

        <div className="space-y-6 lg:col-span-6">
          <div className="card space-y-4 p-6">
            <div className="flex items-center gap-2 border-b border-line pb-3">
              <KeyRound className="h-5 w-5 text-spice" />
              <h2 className="text-base font-bold text-ink">MCP Bearer Tokens</h2>
            </div>

            <form onSubmit={(e) => void handleCreateToken(e)} className="flex gap-2">
              <input
                type="text"
                value={tokenLabel}
                onChange={(e) => setTokenLabel(e.target.value)}
                placeholder="Token label (e.g. cursor)"
                className="input-field"
              />
              <button type="submit" className="btn-primary shrink-0">
                Issue token
              </button>
            </form>

            {newToken && (
              <div className="space-y-2 rounded-xl border border-safe/30 bg-safe-soft p-3.5 text-xs">
                <p className="font-bold text-safe">
                  Copy your token now — only its SHA-256 hash is stored!
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg bg-surface px-2.5 py-2 font-mono text-[11px] text-ink">
                    {newToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText("token", newToken)}
                    className="btn-secondary shrink-0 py-1.5 text-xs"
                  >
                    {copiedKey === "token" ? (
                      <Check className="h-3.5 w-3.5 text-safe" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">
                  Claude Desktop / Cursor / MCP Inspector config
                </span>
                <button
                  type="button"
                  onClick={() => void copyText("snippet", mcpSnippet)}
                  className="inline-flex items-center gap-1 font-semibold text-spice hover:underline"
                >
                  {copiedKey === "snippet" ? "Copied" : "Copy JSON"}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-xl bg-ink p-3 font-mono text-[11px] leading-relaxed text-[#FAF8F5]">
                {mcpSnippet}
              </pre>
            </div>

            <div className="divide-y divide-line">
              {tokens.length === 0 ? (
                <p className="py-3 text-xs text-ink-subtle">No tokens issued yet.</p>
              ) : (
                tokens.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">
                        {t.label}{" "}
                        <span
                          className={`ml-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            t.active
                              ? "bg-safe-soft text-safe"
                              : "bg-canvas text-ink-subtle"
                          }`}
                        >
                          {t.active ? "Active" : "Revoked"}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-ink-subtle">
                        hash:{t.id}…
                      </p>
                    </div>
                    {t.active && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeToken(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-danger hover:bg-danger-soft"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card space-y-3 p-6">
            <div className="flex items-center gap-2 border-b border-line pb-3">
              <ShieldAlert className="h-5 w-5 text-egg" />
              <h2 className="text-base font-bold text-ink">Guardrail Activity</h2>
            </div>
            {events.length === 0 ? (
              <p className="text-xs text-ink-subtle">
                Blocked allergens, diets, budget limits, and prompt-injection detections
                appear here.
              </p>
            ) : (
              <ul className="max-h-64 divide-y divide-line overflow-y-auto text-xs">
                {events.slice(0, 15).map((ev) => (
                  <li key={ev.id} className="space-y-0.5 py-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink">
                        {ev.rule} · {ev.toolOrRoute}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          ev.severity === "BLOCK"
                            ? "bg-danger-soft text-danger"
                            : "bg-egg-soft text-egg"
                        }`}
                      >
                        {ev.severity}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-ink-subtle">
                      {ev.source} · {new Date(ev.createdAt).toLocaleString("en-IN")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
