"use client";

import {
  AlertTriangle,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wrench
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app-provider";
import { BudgetBar } from "@/components/budget-bar";
import { OrderPreviewCard } from "@/components/order-preview-card";
import { ReplaceCartModal } from "@/components/replace-cart-modal";
import { ApiClientError, apiFetch, formatDietLabel, formatINR } from "@/lib/api-client";
import type { CartView, OrderPreview } from "@/lib/types";

interface ToolTraceEntry {
  name: string;
  isError: boolean;
  blockedByGuard?: boolean;
  summary: string;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTrace?: ToolTraceEntry[];
  previewConfirmation?: OrderPreview | null;
}

interface ChatSessionSummary {
  id: string;
  title: string;
  updatedAt: string;
}

interface LlmStatus {
  provider: "gemini" | "openai";
  model: string;
  configured: boolean;
  missingEnvVar: string | null;
}

const STARTER_PROMPTS = [
  "Find a top-rated restaurant open now in my city",
  "Suggest something mild under my budget",
  "Show me what is currently in my cart",
  "Preview my order so I can review and confirm"
];

export default function GenieChatPage() {
  const { user, loading: authLoading, cart, setCartDirect, refreshCart, notify } = useApp();
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cartConflict, setCartConflict] = useState<{
    currentRestaurant: { id: string; name: string };
    requestedRestaurant: { id: string; name: string };
    message: string;
  } | null>(null);
  const [clearing, setClearing] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void fetch("/api/chat")
      .then((r) => r.json())
      .then((d: LlmStatus) => setLlmStatus(d))
      .catch(() => undefined);
  }, []);

  const loadSessions = useCallback(async () => {
    if (!user) return;
    const res = await fetch("/api/chat/sessions", { credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { sessions: ChatSessionSummary[] };
      setSessions(data.sessions);
    }
  }, [user]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function selectSession(id: string) {
    setActiveSessionId(id);
    setError(null);
    const res = await fetch(`/api/chat/sessions/${id}`, { credentials: "include" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      session: {
        messages: Array<{
          id: string;
          role: string;
          content: string;
          toolCalls?: ToolTraceEntry[] | null;
        }>;
      };
    };
    setMessages(
      data.session.messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          id: m.id,
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
          toolTrace: Array.isArray(m.toolCalls) ? m.toolCalls : undefined
        }))
    );
  }

  function startNewSession() {
    setActiveSessionId(null);
    setMessages([]);
    setError(null);
    setCartConflict(null);
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    setInput("");

    const tempUserId = `u-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempUserId, role: "user", content: trimmed }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          sessionId: activeSessionId ?? undefined,
          message: trimmed
        })
      });

      const payload = (await res.json().catch(() => ({}))) as {
        sessionId?: string;
        reply?: string;
        error?: string;
        toolTrace?: ToolTraceEntry[];
        previewConfirmation?: OrderPreview | null;
        cartConflict?: {
          currentRestaurant: { id: string; name: string };
          requestedRestaurant: { id: string; name: string };
          message: string;
        } | null;
      };

      if (!res.ok) {
        throw new Error(payload.error ?? `Chat request failed (${res.status})`);
      }

      if (payload.sessionId) {
        setActiveSessionId(payload.sessionId);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: payload.reply ?? "",
          toolTrace: payload.toolTrace ?? [],
          previewConfirmation: payload.previewConfirmation ?? null
        }
      ]);

      if (payload.cartConflict) {
        setCartConflict(payload.cartConflict);
      }

      void refreshCart();
      void loadSessions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Genie could not reply.";
      setError(msg);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(input);
  }

  async function handleConfirmClearCart() {
    setClearing(true);
    try {
      const cleared = await apiFetch<CartView>("/api/v1/cart", { method: "DELETE" });
      setCartDirect(cleared);
      const reqName = cartConflict?.requestedRestaurant.name ?? "the new restaurant";
      setCartConflict(null);
      notify("success", "Cart cleared. Asking Genie to continue...");
      await sendMessage(`I cleared my cart. Please add the dish from ${reqName} now.`);
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Could not clear cart."
      );
    } finally {
      setClearing(false);
    }
  }

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card space-y-4 p-8">
          <Sparkles className="mx-auto h-10 w-10 text-spice" />
          <h1 className="text-2xl font-bold text-ink">Sign in to chat with Genie</h1>
          <p className="text-sm text-ink-muted">
            Genie connects to the live <strong>/mcp</strong> Streamable HTTP server using
            your personal dietary, allergen, and budget guardrails.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link href="/login" className="btn-secondary">
              Log in
            </Link>
            <Link href="/signup" className="btn-primary">
              Create account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:px-6 lg:grid-cols-12 lg:px-8">
      {/* Left sidebar: chat sessions */}
      <aside className="hidden space-y-3 lg:col-span-3 lg:block">
        <button
          type="button"
          onClick={startNewSession}
          className="btn-secondary w-full justify-start"
        >
          <MessageSquarePlus className="h-4 w-4 text-spice" />
          New conversation
        </button>

        <div className="card max-h-[65vh] divide-y divide-line overflow-y-auto">
          {sessions.length === 0 ? (
            <p className="p-4 text-xs text-ink-subtle">No previous chats yet.</p>
          ) : (
            sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void selectSession(s.id)}
                className={`w-full px-4 py-3 text-left text-xs transition-colors ${
                  activeSessionId === s.id
                    ? "bg-spice-soft font-semibold text-spice-hover"
                    : "text-ink-muted hover:bg-canvas"
                }`}
              >
                <p className="truncate font-medium text-ink">{s.title}</p>
                <p className="mt-0.5 text-[10px] text-ink-subtle">
                  {new Date(s.updatedAt).toLocaleDateString("en-IN")}
                </p>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Center: Genie AI Chat */}
      <section className="card flex min-h-[70vh] flex-col overflow-hidden lg:col-span-6">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-spice text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h1 className="text-sm font-bold text-ink">Genie AI Assistant</h1>
              <p className="text-[11px] text-ink-subtle">
                Live /mcp tools ·{" "}
                {llmStatus ? `${llmStatus.provider} (${llmStatus.model})` : "Checking LLM"}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-safe-soft px-2.5 py-1 text-[10px] font-bold text-safe">
            <ShieldCheck className="h-3 w-3" />
            Human confirm enforced
          </span>
        </div>

        {llmStatus && !llmStatus.configured && (
          <div className="mx-4 mt-4 flex items-start gap-2.5 rounded-xl border border-egg/35 bg-egg-soft p-3.5 text-xs text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-egg" />
            <div>
              <strong className="text-egg">LLM API key not configured:</strong> Set{" "}
              <code className="rounded bg-surface px-1 py-0.5 font-mono">
                {llmStatus.missingEnvVar}
              </code>{" "}
              in your server environment to enable real {llmStatus.provider} tool calling.
              No fake or hardcoded responses are used. You can still browse, filter, build
              carts, and order via{" "}
              <Link href="/restaurants" className="font-semibold text-spice underline">
                Restaurants
              </Link>
              .
            </div>
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <div className="space-y-5 py-6 text-center">
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-ink">
                  What are you craving{user?.name ? `, ${user.name}` : ""}?
                </h2>
                <p className="mx-auto max-w-md text-xs text-ink-muted">
                  Ask in natural language. Genie dynamically calls the live 8 MCP tools and
                  always asks for your explicit button confirmation before placing an order.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(p)}
                    className="rounded-full border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-spice/40 hover:bg-spice-soft"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`space-y-2 ${m.role === "user" ? "flex flex-col items-end" : ""}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-ink text-white"
                      : "border border-line bg-canvas text-ink"
                  }`}
                >
                  {m.content}
                </div>

                {m.toolTrace && m.toolTrace.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {m.toolTrace.map((t, i) => (
                      <span
                        key={`${t.name}-${i}`}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                          t.blockedByGuard
                            ? "border-egg/35 bg-egg-soft text-egg"
                            : t.isError
                              ? "border-danger/25 bg-danger-soft text-danger"
                              : "border-line bg-surface text-ink-muted"
                        }`}
                      >
                        <Wrench className="h-2.5 w-2.5" />
                        {t.name}: {t.summary}
                      </span>
                    ))}
                  </div>
                )}

                {m.previewConfirmation && (
                  <div className="w-full pt-1">
                    <OrderPreviewCard preview={m.previewConfirmation} />
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-canvas px-4 py-2.5 text-xs text-ink-muted">
              <Sparkles className="h-3.5 w-3.5 animate-pulse text-spice" />
              Calling live MCP tools...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-danger/25 bg-danger-soft p-3 text-xs text-danger">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-line bg-surface p-3.5"
        >
          <input
            type="text"
            id="genie-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g., Find something spicy under ₹300 with no peanuts..."
            className="input-field flex-1"
            disabled={sending}
          />
          <button
            type="submit"
            id="genie-send"
            disabled={sending || !input.trim()}
            className="btn-primary shrink-0 px-4 py-2.5"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>

      {/* Right sidebar: live safety profile + mini-cart */}
      <aside className="space-y-4 lg:col-span-3">
        {user && (
          <div className="card space-y-2.5 p-4 text-xs">
            <h2 className="font-bold text-ink">Active Guardrails</h2>
            <p className="text-ink-muted">
              <strong className="text-ink">City:</strong> {user.city}
            </p>
            <p className="text-ink-muted">
              <strong className="text-ink">Diet:</strong> {formatDietLabel(user.diet)}
            </p>
            <p className="text-ink-muted">
              <strong className="text-ink">Allergens:</strong>{" "}
              {user.allergens.length > 0 ? user.allergens.join(", ") : "None"}
            </p>
            <BudgetBar total={cart?.total ?? 0} budget={user.budget} compact />
          </div>
        )}

        <div className="card space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <ShoppingBag className="h-4 w-4 text-spice" />
              Live Cart
            </h2>
            <Link href="/cart" className="text-xs font-semibold text-spice hover:underline">
              Open cart
            </Link>
          </div>

          {!cart || cart.items.length === 0 ? (
            <p className="text-xs text-ink-subtle">No items yet.</p>
          ) : (
            <>
              <p className="text-xs font-semibold text-ink">{cart.restaurant?.name}</p>
              <ul className="divide-y divide-line text-xs">
                {cart.items.map((item) => (
                  <li key={item.dishId} className="flex justify-between py-1.5">
                    <span className="text-ink-muted">
                      {item.qty}× {item.name}
                    </span>
                    <span className="font-semibold text-ink">
                      {formatINR(item.lineTotal)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-line pt-2 text-xs font-bold text-ink">
                <span>Total (₹0 fees)</span>
                <span>{formatINR(cart.total)}</span>
              </div>
              <Link href="/cart" className="btn-primary w-full py-2 text-xs">
                Preview & Confirm Order
              </Link>
            </>
          )}
        </div>
      </aside>

      {cartConflict && (
        <ReplaceCartModal
          currentRestaurantName={cartConflict.currentRestaurant.name}
          requestedRestaurantName={cartConflict.requestedRestaurant.name}
          busy={clearing}
          onCancel={() => setCartConflict(null)}
          onConfirmClear={() => void handleConfirmClearCart()}
        />
      )}
    </div>
  );
}
