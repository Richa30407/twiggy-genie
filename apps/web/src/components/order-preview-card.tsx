"use client";

import { AlertTriangle, CheckCircle2, Clock, MapPin, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ApiClientError, apiFetch, formatINR } from "@/lib/api-client";
import type { OrderPreview, TrackedOrder } from "@/lib/types";
import { useApp } from "./app-provider";

interface OrderPreviewCardProps {
  preview: OrderPreview;
  onOrderPlaced?: (order: TrackedOrder) => void;
  onDismiss?: () => void;
}

/**
 * Displays the complete zero-fee payable preview and requires an explicit human
 * click on "Confirm & Place Order". Calls the web-session-only consent endpoint
 * first before calling /api/v1/orders/place.
 */
export function OrderPreviewCard({
  preview,
  onOrderPlaced,
  onDismiss
}: OrderPreviewCardProps) {
  const { refreshCart, notify } = useApp();
  const [highValueAck, setHighValueAck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<TrackedOrder | null>(null);

  const needsExtraAck = preview.requiresHighValueConfirmation;
  const canConfirm = !submitting && (!needsExtraAck || highValueAck);

  async function handleConfirmAndPlace() {
    setSubmitting(true);
    setError(null);
    try {
      // Step 1: Human-only browser consent stamp (bearer tokens rejected with 403)
      await apiFetch(`/api/v1/confirmations/${preview.confirmationId}/consent`, {
        method: "POST"
      });

      // Step 2: Atomic transactional order placement bound to exact cart hash
      const order = await apiFetch<TrackedOrder>("/api/v1/orders/place", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: preview.confirmationId,
          confirm: true
        })
      });

      setPlaced(order);
      await refreshCart();
      notify("success", `Order placed at ${preview.restaurant.name}!`);
      onOrderPlaced?.(order);
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : "Could not confirm order. Please preview again.";
      setError(message);
      notify("error", message);
    } finally {
      setSubmitting(false);
    }
  }

  if (placed) {
    return (
      <div className="rounded-2xl border border-safe/25 bg-safe-soft p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-safe" />
          <div className="flex-1 space-y-2">
            <h3 className="text-base font-bold text-ink">Order Confirmed & Placed</h3>
            <p className="text-sm text-ink-muted">
              {placed.restaurant.name} · Final Total{" "}
              <strong className="text-ink">{formatINR(placed.total)}</strong> · Est.{" "}
              {placed.estimatedMinutes} min
            </p>
            <p className="font-mono text-xs text-ink-subtle">ID: {placed.orderId}</p>
            <div className="pt-1">
              <Link
                href={`/orders/${placed.orderId}`}
                className="btn-primary py-2 text-xs"
              >
                Track live order timeline
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const expiryLabel = new Date(preview.expiresAt).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit"
  });

  return (
    <div className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-safe">
            <ShieldCheck className="h-4 w-4" />
            Order Preview · Human Consent Required
          </div>
          <h3 className="mt-1 text-lg font-bold text-ink">{preview.restaurant.name}</h3>
          <p className="text-xs text-ink-muted">
            {preview.restaurant.cuisine} · {preview.restaurant.city}
          </p>
        </div>
        <span className="rounded-lg bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-subtle">
          Expires {expiryLabel}
        </span>
      </div>

      <ul className="divide-y divide-line text-sm">
        {preview.items.map((item) => (
          <li key={item.dishId} className="flex items-center justify-between py-2">
            <div>
              <span className="font-medium text-ink">
                {item.qty} × {item.name}
              </span>
              <span className="ml-2 text-xs text-ink-subtle">
                {formatINR(item.unitPrice)} each
              </span>
            </div>
            <span className="font-semibold text-ink">{formatINR(item.lineTotal)}</span>
          </li>
        ))}
      </ul>

      <div className="space-y-1.5 rounded-xl bg-canvas p-3.5 text-sm">
        <div className="flex justify-between text-ink-muted">
          <span>Item subtotal</span>
          <span>{formatINR(preview.subtotal)}</span>
        </div>
        <div className="flex justify-between text-ink-muted">
          <span>Taxes & fees</span>
          <span className="font-medium text-safe">₹0</span>
        </div>
        <div className="flex justify-between text-ink-muted">
          <span>Delivery & platform fee</span>
          <span className="font-medium text-safe">₹0</span>
        </div>
        <div className="flex justify-between border-t border-line pt-2 text-base font-bold text-ink">
          <span>Final payable total</span>
          <span>{formatINR(preview.total)}</span>
        </div>
        <p className="text-xs text-ink-subtle">
          Remaining budget after order: {formatINR(preview.remainingBudgetAfterOrder)} of{" "}
          {formatINR(preview.budget)}
        </p>
      </div>

      <div className="grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-xl border border-line p-2.5">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-spice" />
          <div>
            <div className="font-semibold text-ink">Delivery address</div>
            <div>{preview.deliveryAddress}</div>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-line p-2.5">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-spice" />
          <div>
            <div className="font-semibold text-ink">
              Est. {preview.eta.estimatedMinutes} min
            </div>
            <div>
              {preview.eta.prepMinutes}m prep + {preview.eta.travelMinutes}m travel (
              {preview.eta.distanceKm} km)
            </div>
            {preview.eta.approximationUsed && (
              <div className="mt-0.5 text-[10px] text-ink-subtle">
                Approx. using {preview.restaurant.city} centroid
              </div>
            )}
          </div>
        </div>
      </div>

      {needsExtraAck && (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-egg/30 bg-egg-soft p-3 text-xs text-ink">
          <input
            type="checkbox"
            checked={highValueAck}
            onChange={(e) => setHighValueAck(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-egg accent-spice"
          />
          <span>
            <strong className="text-egg">High-value order (above ₹2,000):</strong> I
            explicitly confirm placing this {formatINR(preview.total)} order.
          </span>
        </label>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger-soft p-3 text-xs text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          id={`confirm-place-order-${preview.confirmationId.slice(0, 8)}`}
          disabled={!canConfirm}
          onClick={() => void handleConfirmAndPlace()}
          className="btn-primary flex-1 sm:flex-none"
        >
          {submitting
            ? "Confirming & Placing..."
            : `Confirm & Place Order · ${formatINR(preview.total)}`}
        </button>
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="btn-secondary">
            Cancel preview
          </button>
        )}
      </div>
    </div>
  );
}
