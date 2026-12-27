"use client";

import { AlertTriangle, Clock, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-provider";
import { BudgetBar } from "@/components/budget-bar";
import { OrderPreviewCard } from "@/components/order-preview-card";
import { VegTypeBadge } from "@/components/safety-badges";
import { ApiClientError, apiFetch, formatINR } from "@/lib/api-client";
import type { CartView, OrderPreview } from "@/lib/types";

export default function CartPage() {
  const router = useRouter();
  const { user, cart, setCartDirect, notify } = useApp();
  const [address, setAddress] = useState("");
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<OrderPreview | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card space-y-4 p-8">
          <ShoppingBag className="mx-auto h-10 w-10 text-spice" />
          <h1 className="text-xl font-bold text-ink">Sign in to view your cart</h1>
          <Link href="/login" className="btn-primary">
            Log in
          </Link>
        </div>
      </div>
    );
  }

  async function updateQty(dishId: string, nextQty: number) {
    setBusyDishId(dishId);
    setPreview(null);
    try {
      const updated = await apiFetch<CartView>(`/api/v1/cart/items/${dishId}`, {
        method: "PATCH",
        body: JSON.stringify({ qty: nextQty })
      });
      setCartDirect(updated);
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Could not update quantity."
      );
    } finally {
      setBusyDishId(null);
    }
  }

  async function clearCart() {
    try {
      const updated = await apiFetch<CartView>("/api/v1/cart", { method: "DELETE" });
      setCartDirect(updated);
      setPreview(null);
      notify("info", "Cart cleared.");
    } catch {
      notify("error", "Could not clear cart.");
    }
  }

  async function handlePreviewOrder() {
    setPreviewing(true);
    try {
      const data = await apiFetch<OrderPreview>("/api/v1/orders/preview", {
        method: "POST",
        body: JSON.stringify({
          delivery_address: address.trim() || user?.address || undefined
        })
      });
      setPreview(data);
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Could not preview order."
      );
    } finally {
      setPreviewing(false);
    }
  }

  const isEmpty = !cart || cart.items.length === 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Your Cart</h1>
          {cart?.restaurant && (
            <p className="mt-1 text-sm text-ink-muted">
              Single-restaurant cart ·{" "}
              <Link
                href={`/restaurants/${cart.restaurant.id}`}
                className="font-semibold text-ink hover:text-spice hover:underline"
              >
                {cart.restaurant.name}
              </Link>{" "}
              ({cart.restaurant.city})
            </p>
          )}
        </div>
        {!isEmpty && (
          <button
            type="button"
            onClick={() => void clearCart()}
            className="btn-secondary py-2 text-xs text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear cart
          </button>
        )}
      </div>

      {isEmpty ? (
        <div className="card space-y-4 py-16 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-ink-subtle" />
          <h2 className="text-lg font-bold text-ink">Your cart is empty</h2>
          <p className="text-sm text-ink-muted">
            Browse real menus or ask Genie AI to build a safe meal within your budget.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link href="/restaurants" className="btn-secondary">
              Browse restaurants
            </Link>
            <Link href="/genie" className="btn-primary">
              Order with Genie
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {cart.safetyWarnings.length > 0 && (
              <div className="space-y-1.5 rounded-2xl border border-danger/25 bg-danger-soft p-4 text-xs text-danger">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4" />
                  Safety warnings detected
                </div>
                {cart.safetyWarnings.map((w) => (
                  <p key={w.dishId}>
                    <strong>{w.dishName}:</strong> {w.reason}
                  </p>
                ))}
              </div>
            )}

            <div className="card divide-y divide-line">
              {cart.items.map((item) => (
                <div
                  key={item.dishId}
                  className="flex flex-wrap items-center justify-between gap-4 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <VegTypeBadge vegType={item.vegType} />
                      <span className="text-xs text-ink-subtle">
                        {item.prepMinutes}m prep
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-ink">{item.name}</h3>
                    <p className="text-xs text-ink-muted">
                      {formatINR(item.unitPrice)} each
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="inline-flex items-center rounded-xl border border-line bg-canvas">
                      <button
                        type="button"
                        disabled={busyDishId === item.dishId}
                        onClick={() => void updateQty(item.dishId, item.qty - 1)}
                        className="p-2 text-ink-muted hover:text-ink disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-7 text-center text-sm font-bold text-ink">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        disabled={busyDishId === item.dishId}
                        onClick={() => void updateQty(item.dishId, item.qty + 1)}
                        className="p-2 text-ink-muted hover:text-ink disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="min-w-16 text-right text-sm font-bold text-ink">
                      {formatINR(item.lineTotal)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {preview && (
              <OrderPreviewCard
                preview={preview}
                onDismiss={() => setPreview(null)}
                onOrderPlaced={(order) => {
                  setPreview(null);
                  router.push(`/orders/${order.orderId}`);
                }}
              />
            )}
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="card space-y-4 p-5">
              <h2 className="text-base font-bold text-ink">Bill & Budget Summary</h2>
              <BudgetBar total={cart.total} budget={user.budget} />

              <div className="space-y-2 border-t border-line pt-3 text-sm">
                <div className="flex justify-between text-ink-muted">
                  <span>Item subtotal</span>
                  <span>{formatINR(cart.subtotal)}</span>
                </div>
                <div className="flex justify-between text-ink-muted">
                  <span>Taxes & fees</span>
                  <span className="font-medium text-safe">₹0</span>
                </div>
                <div className="flex justify-between text-ink-muted">
                  <span>Delivery & platform fee</span>
                  <span className="font-medium text-safe">₹0</span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 text-base font-extrabold text-ink">
                  <span>Final payable</span>
                  <span>{formatINR(cart.total)}</span>
                </div>
              </div>

              {cart.eta && (
                <div className="flex items-start gap-2 rounded-xl bg-canvas p-3 text-xs text-ink-muted">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-spice" />
                  <div>
                    <div className="font-semibold text-ink">
                      Est. delivery: {cart.eta.estimatedMinutes} min
                    </div>
                    <div>
                      {cart.eta.prepMinutes}m prep + {cart.eta.travelMinutes}m travel (
                      {cart.eta.distanceKm} km)
                    </div>
                    {cart.eta.approximationUsed && cart.eta.approximationNote && (
                      <div className="mt-0.5 text-[10px] text-ink-subtle">
                        {cart.eta.approximationNote}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="cart-address" className="text-xs font-semibold text-ink">
                  Delivery address
                </label>
                <input
                  id="cart-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={user.address ?? `${user.city} (default city address)`}
                  className="input-field"
                />
              </div>

              <button
                type="button"
                id="btn-preview-order"
                disabled={previewing || cart.safetyWarnings.length > 0}
                onClick={() => void handlePreviewOrder()}
                className="btn-primary w-full py-3"
              >
                {previewing ? "Generating preview..." : "Preview Order"}
              </button>
              <p className="text-center text-[11px] text-ink-subtle">
                Next step shows an itemized confirmation card before placing your order.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
