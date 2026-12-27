"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState
} from "react";
import { apiFetch } from "@/lib/api-client";
import type { CartView, PublicUser } from "@/lib/types";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface AppContextValue {
  user: PublicUser | null;
  cart: CartView | null;
  loading: boolean;
  refreshUser: () => Promise<PublicUser | null>;
  refreshCart: () => Promise<CartView | null>;
  setCartDirect: (cart: CartView | null) => void;
  setUserDirect: (user: PublicUser | null) => void;
  logout: () => Promise<void>;
  notify: (kind: ToastKind, message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshCart = useCallback(async (): Promise<CartView | null> => {
    try {
      const data = await apiFetch<CartView>("/api/v1/cart");
      setCart(data);
      return data;
    } catch {
      setCart(null);
      return null;
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<PublicUser | null> => {
    try {
      const data = await apiFetch<{ user: PublicUser }>("/api/v1/auth/me");
      setUser(data.user);
      void refreshCart();
      return data.user;
    } catch {
      setUser(null);
      setCart(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshCart]);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setCart(null);
      notify("info", "Signed out.");
    }
  }, [notify]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  return (
    <AppContext.Provider
      value={{
        user,
        cart,
        loading,
        refreshUser,
        refreshCart,
        setCartDirect: setCart,
        setUserDirect: setUser,
        logout,
        notify
      }}
    >
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-lifted ${
              t.kind === "success"
                ? "border-safe/20 bg-surface text-safe"
                : t.kind === "error"
                  ? "border-danger/20 bg-surface text-danger"
                  : "border-line bg-surface text-ink"
            }`}
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : t.kind === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="flex-1 text-ink">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              className="text-ink-subtle hover:text-ink"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
