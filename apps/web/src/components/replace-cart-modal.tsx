"use client";

import { AlertTriangle } from "lucide-react";

interface ReplaceCartModalProps {
  currentRestaurantName: string;
  requestedRestaurantName: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirmClear: () => void;
}

export function ReplaceCartModal({
  currentRestaurantName,
  requestedRestaurantName,
  busy = false,
  onCancel,
  onConfirmClear
}: ReplaceCartModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="replace-cart-title"
    >
      <div className="card w-full max-w-md space-y-4 p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-egg-soft text-egg">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <div>
            <h3 id="replace-cart-title" className="text-base font-bold text-ink">
              Start a new cart?
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              Twiggy Genie enforces single-restaurant carts. Your cart currently has
              items from <strong className="text-ink">{currentRestaurantName}</strong>.
              Clear it to add dishes from{" "}
              <strong className="text-ink">{requestedRestaurantName}</strong>?
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onCancel} className="btn-secondary" disabled={busy}>
            Keep current cart
          </button>
          <button
            type="button"
            onClick={onConfirmClear}
            className="btn-primary"
            disabled={busy}
          >
            {busy ? "Clearing..." : "Clear cart & add item"}
          </button>
        </div>
      </div>
    </div>
  );
}
