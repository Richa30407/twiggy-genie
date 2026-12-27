"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  MapPin,
  RefreshCw,
  XCircle
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { OrderTimeline } from "@/components/order-timeline";
import { ApiClientError, apiFetch, formatINR } from "@/lib/api-client";
import type { TrackedOrder } from "@/lib/types";

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const { user, notify } = useApp();

  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!user || !orderId) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<TrackedOrder>(`/api/v1/orders/${orderId}`);
        setOrder(data);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : "Order not found.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, orderId]
  );

  useEffect(() => {
    void loadOrder(false);
  }, [loadOrder]);

  async function handleCancel() {
    if (!order) return;
    setCancelling(true);
    try {
      const updated = await apiFetch<TrackedOrder>(`/api/v1/orders/${order.orderId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by user from tracking page" })
      });
      setOrder(updated);
      notify("info", "Order cancelled.");
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Could not cancel order."
      );
      void loadOrder(true);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to orders
      </Link>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {loading && !order ? (
        <div className="card h-64 animate-pulse bg-surface/60" />
      ) : order ? (
        <>
          <div className="card space-y-5 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-ink-subtle">Order {order.orderId}</p>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
                  {order.restaurant.name}
                </h1>
                <p className="mt-1 text-xs text-ink-muted">
                  Placed {new Date(order.createdAt).toLocaleString("en-IN")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadOrder(true)}
                  disabled={refreshing}
                  className="btn-secondary py-2 text-xs"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                  Refresh status
                </button>
                {order.cancellable && (
                  <button
                    type="button"
                    id="btn-cancel-order"
                    disabled={cancelling}
                    onClick={() => void handleCancel()}
                    className="btn-danger py-2 text-xs"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {cancelling ? "Cancelling..." : "Cancel Order"}
                  </button>
                )}
              </div>
            </div>

            <OrderTimeline status={order.status} />

            {!order.cancellable && order.status !== "CANCELLED" && order.status !== "DELIVERED" && (
              <div className="flex items-center gap-2 rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs text-ink-muted">
                <AlertTriangle className="h-4 w-4 shrink-0 text-egg" />
                Cancellation is allowed only while status is <strong>PLACED</strong>. This
                order is now <strong>{order.status.replace(/_/g, " ")}</strong>.
              </div>
            )}
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="card space-y-4 p-5">
              <h2 className="text-base font-bold text-ink">Order Summary</h2>
              <ul className="divide-y divide-line text-sm">
                {order.items.map((item) => (
                  <li key={item.dishId} className="flex justify-between py-2">
                    <span className="text-ink">
                      {item.qty} × {item.name}
                    </span>
                    <span className="font-semibold text-ink">
                      {formatINR(item.lineTotal)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="space-y-1.5 border-t border-line pt-3 text-sm">
                <div className="flex justify-between text-ink-muted">
                  <span>Taxes & delivery fees</span>
                  <span className="font-medium text-safe">₹0</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-ink">
                  <span>Total paid</span>
                  <span>{formatINR(order.total)}</span>
                </div>
              </div>
              <div className="grid gap-2 pt-1 text-xs text-ink-muted">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-spice" />
                  {order.deliveryAddress ?? "Default city address"}
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-spice" />
                  ETA {order.estimatedMinutes} min ({order.prepMinutes}m prep +{" "}
                  {order.travelMinutes}m travel, {order.distanceKm} km)
                </div>
              </div>
            </div>

            <div className="card space-y-4 p-5">
              <h2 className="text-base font-bold text-ink">Status History</h2>
              <ol className="space-y-3 border-l-2 border-line pl-4">
                {order.statusHistory.map((h, i) => (
                  <li key={`${h.toStatus}-${i}`} className="relative space-y-0.5">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-spice" />
                    <p className="text-sm font-bold text-ink">
                      {h.toStatus.replace(/_/g, " ")}
                    </p>
                    <p className="text-xs text-ink-muted">{h.note ?? h.source}</p>
                    <p className="font-mono text-[11px] text-ink-subtle">
                      {new Date(h.at).toLocaleString("en-IN")} · {h.source}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
