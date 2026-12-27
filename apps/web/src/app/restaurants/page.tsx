"use client";

import { Clock, MapPin, Search, ShieldCheck, Star, Store } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { ApiClientError, apiFetch, formatDietLabel, formatINR } from "@/lib/api-client";
import { CITIES, CUISINES, type RestaurantItem } from "@/lib/types";

export default function RestaurantsPage() {
  const { user, loading: authLoading } = useApp();
  const [city, setCity] = useState("Bengaluru");
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [minRating, setMinRating] = useState("");
  const [priceBand, setPriceBand] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [openNow, setOpenNow] = useState(false);

  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.city) {
      setCity(user.city);
    }
  }, [user?.city]);

  const fetchRestaurants = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ city, limit: "50" });
      if (query.trim()) params.set("query", query.trim());
      if (cuisine) params.set("cuisine", cuisine);
      if (minRating) params.set("min_rating", minRating);
      if (priceBand) params.set("price_band", priceBand);
      if (openOnly) params.set("open_only", "true");
      if (openNow) params.set("open_now", "true");

      const data = await apiFetch<{ restaurants: RestaurantItem[] }>(
        `/api/v1/restaurants?${params.toString()}`
      );
      setRestaurants(data.restaurants);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load restaurants."
      );
    } finally {
      setLoading(false);
    }
  }, [user, city, query, cuisine, minRating, priceBand, openOnly, openNow]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchRestaurants();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchRestaurants]);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="card space-y-4 p-8">
          <Store className="mx-auto h-10 w-10 text-spice" />
          <h1 className="text-2xl font-bold text-ink">Sign in to discover restaurants</h1>
          <p className="text-sm text-ink-muted">
            Restaurant menus and safe-dish counts are personalized using your dietary and
            allergen profile from the real Twiggy backend.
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
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">
            Restaurants in {city}
          </h1>
          {user && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
              <ShieldCheck className="h-4 w-4 text-safe" />
              Filtered safely for <strong>{formatDietLabel(user.diet)}</strong>
              {user.allergens.length > 0 && ` · blocking ${user.allergens.join(", ")}`} ·
              budget {formatINR(user.budget)}
            </p>
          )}
        </div>
        <Link href="/genie" className="btn-primary">
          Ask Genie instead
        </Link>
      </div>

      <div className="card space-y-4 p-4 sm:p-5">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-subtle" />
            <input
              type="search"
              id="restaurant-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant name, cuisine, or dish..."
              className="input-field pl-10"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="input-field md:col-span-2"
            aria-label="City"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="input-field md:col-span-2"
            aria-label="Minimum rating"
          >
            <option value="">Any rating</option>
            <option value="4.5">4.5+ stars</option>
            <option value="4.0">4.0+ stars</option>
            <option value="3.5">3.5+ stars</option>
          </select>
          <select
            value={priceBand}
            onChange={(e) => setPriceBand(e.target.value)}
            className="input-field md:col-span-3"
            aria-label="Price band"
          >
            <option value="">Any price band</option>
            <option value="1">₹ · Budget-friendly</option>
            <option value="2">₹₹ · Casual</option>
            <option value="3">₹₹₹ · Premium</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCuisine("")}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              cuisine === ""
                ? "border-ink bg-ink text-white"
                : "border-line bg-surface text-ink-muted hover:border-ink/25"
            }`}
          >
            All cuisines
          </button>
          {CUISINES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(c === cuisine ? "" : c)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                cuisine === c
                  ? "border-spice bg-spice text-white"
                  : "border-line bg-surface text-ink-muted hover:border-ink/25"
              }`}
            >
              {c}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-4 text-xs font-medium text-ink-muted">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="accent-spice"
              />
              Accepting orders
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={openNow}
                onChange={(e) => setOpenNow(e.target.checked)}
                className="accent-spice"
              />
              Open now (IST)
            </label>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="card h-48 animate-pulse bg-surface/60 p-5" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="card py-14 text-center">
          <Store className="mx-auto h-8 w-8 text-ink-subtle" />
          <h2 className="mt-3 text-base font-bold text-ink">No restaurants match</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Try clearing a cuisine or rating filter, or switching cities.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((r) => (
            <Link
              key={r.id}
              href={`/restaurants/${r.id}`}
              className="card group flex flex-col justify-between p-5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lifted"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-ink group-hover:text-spice">
                      {r.name}
                    </h2>
                    <p className="text-xs font-medium text-ink-muted">
                      {r.cuisine} · {"₹".repeat(r.priceBand)}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-safe-soft px-2 py-1 text-xs font-bold text-safe">
                    <Star className="h-3.5 w-3.5 fill-safe" />
                    {r.rating.toFixed(1)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {r.isOpen ? (
                    <span className="rounded-md bg-safe-soft px-2 py-0.5 font-semibold text-safe">
                      Open · {r.openHours}
                    </span>
                  ) : (
                    <span className="rounded-md bg-danger-soft px-2 py-0.5 font-semibold text-danger">
                      Closed (no orders)
                    </span>
                  )}
                  <span className="rounded-md bg-canvas px-2 py-0.5 font-medium text-ink-muted">
                    {r.safeDishCount ?? 0} safe dishes
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {r.distanceKm !== undefined ? `${r.distanceKm} km` : r.city}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {r.estimatedMinutesFrom ? `~${r.estimatedMinutesFrom} min` : "View menu"}
                </span>
                {typeof r.minSafePrice === "number" && (
                  <span className="font-semibold text-ink">
                    From {formatINR(r.minSafePrice)}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
