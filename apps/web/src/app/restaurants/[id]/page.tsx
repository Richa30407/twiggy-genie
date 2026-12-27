"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { BudgetBar } from "@/components/budget-bar";
import { ReplaceCartModal } from "@/components/replace-cart-modal";
import {
  AllergenBadge,
  JainBadge,
  SpiceMeter,
  VegTypeBadge
} from "@/components/safety-badges";
import { ApiClientError, apiFetch, formatINR } from "@/lib/api-client";
import type { CartView, DishItem, RestaurantItem } from "@/lib/types";

interface MenuResponse {
  restaurant: RestaurantItem;
  dishCount: number;
  blockedCount: number;
  dishes: DishItem[];
}

export default function RestaurantMenuPage() {
  const params = useParams<{ id: string }>();
  const restaurantId = params.id;
  const { user, cart, setCartDirect, notify } = useApp();

  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [spiceMax, setSpiceMax] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [includeBlocked, setIncludeBlocked] = useState(true);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{
    dishId: string;
    currentRestaurantName: string;
    requestedRestaurantName: string;
  } | null>(null);
  const [clearing, setClearing] = useState(false);

  const loadMenu = useCallback(async () => {
    if (!user || !restaurantId) return;
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set("query", query.trim());
      if (spiceMax !== "") sp.set("spice_level_max", spiceMax);
      if (maxPrice) sp.set("max_price", maxPrice);
      if (includeBlocked) sp.set("include_blocked", "true");

      const data = await apiFetch<MenuResponse>(
        `/api/v1/restaurants/${restaurantId}/menu?${sp.toString()}`
      );
      setMenu(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load menu.");
    } finally {
      setLoading(false);
    }
  }, [user, restaurantId, query, spiceMax, maxPrice, includeBlocked]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadMenu(), 120);
    return () => window.clearTimeout(t);
  }, [loadMenu]);

  async function handleAddToCart(dish: DishItem) {
    setAddingDishId(dish.id);
    try {
      const updated = await apiFetch<CartView>("/api/v1/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: dish.id, qty: 1 })
      });
      setCartDirect(updated);
      notify("success", `Added ${dish.name} to cart.`);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "DIFFERENT_RESTAURANT") {
        const details = err.details as {
          currentRestaurant?: { name: string };
          requestedRestaurant?: { name: string };
        };
        setConflict({
          dishId: dish.id,
          currentRestaurantName: details?.currentRestaurant?.name ?? "another restaurant",
          requestedRestaurantName:
            details?.requestedRestaurant?.name ?? menu?.restaurant.name ?? "this restaurant"
        });
      } else {
        notify(
          "error",
          err instanceof ApiClientError ? err.message : "Could not add dish."
        );
      }
    } finally {
      setAddingDishId(null);
    }
  }

  async function handleConfirmReplaceCart() {
    if (!conflict) return;
    setClearing(true);
    try {
      await apiFetch("/api/v1/cart", { method: "DELETE" });
      const updated = await apiFetch<CartView>("/api/v1/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: conflict.dishId, qty: 1 })
      });
      setCartDirect(updated);
      setConflict(null);
      notify("success", "Cart cleared and new dish added.");
    } catch (err) {
      notify(
        "error",
        err instanceof ApiClientError ? err.message : "Failed to switch restaurant."
      );
    } finally {
      setClearing(false);
    }
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card space-y-4 p-8">
          <h1 className="text-xl font-bold text-ink">Sign in to view this menu</h1>
          <Link href="/login" className="btn-primary">
            Log in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/restaurants"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to restaurants
      </Link>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {menu && (
        <>
          <div className="card space-y-4 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                    {menu.restaurant.name}
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-safe-soft px-2 py-1 text-xs font-bold text-safe">
                    <Star className="h-3.5 w-3.5 fill-safe" />
                    {menu.restaurant.rating.toFixed(1)}
                  </span>
                </div>
                <p className="text-sm text-ink-muted">
                  {menu.restaurant.cuisine} · {menu.restaurant.city} · Hours{" "}
                  {menu.restaurant.openHours} · {"₹".repeat(menu.restaurant.priceBand)}
                </p>
                {menu.restaurant.promptInjectionDetected && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-egg/30 bg-egg-soft px-3 py-1.5 text-xs font-medium text-egg">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    Catalog description flagged by prompt-injection scanner and isolated as
                    untrusted data.
                  </div>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                {menu.restaurant.isOpen ? (
                  <span className="rounded-lg bg-safe-soft px-3 py-1 text-xs font-bold text-safe">
                    Accepting orders
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-danger-soft px-3 py-1 text-xs font-bold text-danger">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Closed — ordering blocked
                  </span>
                )}
                {cart && cart.items.length > 0 && (
                  <Link href="/cart" className="btn-secondary py-1.5 text-xs">
                    <ShoppingBag className="h-3.5 w-3.5" />
                    View cart ({formatINR(cart.total)})
                  </Link>
                )}
              </div>
            </div>

            {cart && (
              <div className="border-t border-line pt-4">
                <BudgetBar total={cart.total} budget={user.budget} compact />
              </div>
            )}
          </div>

          <div className="card grid gap-3 p-4 sm:grid-cols-12">
            <div className="relative sm:col-span-5">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-subtle" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes..."
                className="input-field pl-10"
              />
            </div>
            <select
              value={spiceMax}
              onChange={(e) => setSpiceMax(e.target.value)}
              className="input-field sm:col-span-2"
              aria-label="Maximum spice level"
            >
              <option value="">Any spice</option>
              <option value="0">Mild only (0)</option>
              <option value="2">Up to 2/5</option>
              <option value="3">Up to 3/5</option>
              <option value="4">Up to 4/5</option>
            </select>
            <input
              type="number"
              min={50}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max price (₹)"
              className="input-field sm:col-span-2"
            />
            <label className="flex cursor-pointer items-center justify-end gap-2 text-xs font-medium text-ink-muted sm:col-span-3">
              <input
                type="checkbox"
                checked={includeBlocked}
                onChange={(e) => setIncludeBlocked(e.target.checked)}
                className="accent-spice"
              />
              Show blocked ({menu.blockedCount})
            </label>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {menu.dishes.map((d) => (
              <article
                key={d.id}
                className={`card flex flex-col justify-between gap-3 p-4 transition-colors ${
                  d.blocked ? "border-danger/20 bg-canvas/70 opacity-85" : ""
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <VegTypeBadge vegType={d.vegType} />
                        {d.jainFriendly && <JainBadge />}
                        <SpiceMeter level={d.spiceLevel} />
                      </div>
                      <h2 className="text-[15px] font-bold text-ink">{d.name}</h2>
                    </div>
                    <span className="shrink-0 text-base font-extrabold text-ink">
                      {formatINR(d.price)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {d.prepMinutes}m prep
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Star className="h-3 w-3 fill-egg text-egg" />
                      {d.rating.toFixed(1)}
                    </span>
                    {d.allergens.map((a) => (
                      <AllergenBadge key={a} allergen={a} />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                  {d.blocked ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      {d.blockReason}
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-safe">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Safe for your profile
                      </span>
                      <button
                        type="button"
                        disabled={!menu.restaurant.isOpen || addingDishId === d.id}
                        onClick={() => void handleAddToCart(d)}
                        className="btn-primary py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {addingDishId === d.id ? "Adding..." : "Add"}
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {loading && !menu && (
        <div className="card h-64 animate-pulse bg-surface/60" />
      )}

      {conflict && (
        <ReplaceCartModal
          currentRestaurantName={conflict.currentRestaurantName}
          requestedRestaurantName={conflict.requestedRestaurantName}
          busy={clearing}
          onCancel={() => setConflict(null)}
          onConfirmClear={() => void handleConfirmReplaceCart()}
        />
      )}
    </div>
  );
}
