"use client";

import { ArrowRight, Clock, Package } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ApiClientError, apiFetch, formatINR } from "@/lib/api-client";
import type { OrderStatus, TrackedOrder } from "@/lib/types";

function statusTone(status: OrderStatus): string {
  switch (status) {
    case "DELIVERED":
      return "bg-safe-soft text-safe border-safe/25";
    case "CANCELLED":
      return "bg-danger-soft text-danger border-danger/25";
    case "PLACED":
      return "bg-egg-soft text-egg border-egg/25";
    default:
      return "bg-spice-soft text-spice-hover border-spice/25";
  }
}

export default function OrdersPage() {
  const { user, loading: authLoading } = useApp();
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setError(null);
    apiFetch<{ orders: TrackedOrder[] }>("/api/v1/orders")
      .then((d) => setOrders(d.orders))
      .catch((err) =>
        setError(err instanceof ApiClientError ? err.message : "Failed to load orders.")
      )
      .finally(() => setLoading(false));
  }, [user]);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card space-y-4 p-8">
          <Package className="mx-auto h-10 w-10 text-spice" />
          <h1 className="text-xl font-bold text-ink">Sign in to view orders</h1>
          <Link href="/login" className="btn-primary">
            Log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Orders</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Track the 5-stage deterministic lifecycle or cancel eligible PLACED orders.
          </p>
        </div>
        <Link href="/genie" className="btn-primary">
          New order with Genie
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card h-28 animate-pulse bg-surface/60" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="card space-y-3 py-16 text-center">
          <Package className="mx-auto h-10 w-10 text-ink-subtle" />
          <h2 className="text-lg font-bold text-ink">No orders yet</h2>
          <p className="text-sm text-ink-muted">
            Place your first order via Genie AI or Browse Restaurants.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <Link
              key={order.orderId}
              href={`/orders/${order.orderId}`}
              className="card flex flex-wrap items-center justify-between gap-4 p-5 transition-all hover:shadow-lifted"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-ink">
                    {order.restaurant.name}
                  </h2>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${statusTone(order.status)}`}
                  >
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">
                  {order.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}
                </p>
                <p className="inline-flex items-center gap-2 font-mono text-[11px] text-ink-subtle">
                  <Clock className="h-3 w-3" />
                  Est. {order.estimatedMinutes}m ·{" "}
                  {new Date(order.createdAt).toLocaleString("en-IN")}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="text-base font-extrabold text-ink">
                    {formatINR(order.total)}
                  </p>
                  <p className="text-[11px] text-safe">₹0 fees</p>
                </div>
                <ArrowRight className="h-4 w-4 text-ink-subtle" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
