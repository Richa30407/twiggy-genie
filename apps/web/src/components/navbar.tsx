"use client";

import {
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  UtensilsCrossed,
  X
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { formatDietLabel } from "@/lib/api-client";
import { useApp } from "./app-provider";

const NAV_LINKS = [
  { href: "/genie", label: "Genie AI", icon: Sparkles },
  { href: "/restaurants", label: "Restaurants", icon: Store },
  { href: "/orders", label: "Orders", icon: Package },
  { href: "/profile", label: "Profile", icon: User }
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, cart, logout } = useApp();
  const [open, setOpen] = useState(false);

  const itemCount = cart?.items.reduce((sum, item) => sum + item.qty, 0) ?? 0;

  async function handleLogout() {
    await logout();
    setOpen(false);
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-ink transition-opacity hover:opacity-85"
          id="nav-brand"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-spice text-white shadow-sm">
            <UtensilsCrossed className="h-4.5 w-4.5" strokeWidth={2.2} />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-tight">Twiggy Genie</span>
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-ink-subtle">
              MCP Food Ordering
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-spice-soft text-spice-hover"
                    : "text-ink-muted hover:bg-surface hover:text-ink"
                }`}
              >
                <Icon className="h-4 w-4" />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <>
              <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted">
                {user.city} · {formatDietLabel(user.diet)}
              </span>
              <Link
                href="/cart"
                id="nav-cart"
                className="relative inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-ink/25"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Cart</span>
                {itemCount > 0 && (
                  <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-spice px-1.5 text-[11px] font-bold text-white">
                    {itemCount}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink-muted transition-colors hover:border-ink/25 hover:text-ink"
                title="Sign out"
                aria-label="Sign out"
                id="nav-logout"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-secondary" id="nav-login">
                Log in
              </Link>
              <Link href="/signup" className="btn-primary" id="nav-signup">
                Get started
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          {user && (
            <Link
              href="/cart"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink"
              aria-label="Cart"
            >
              <ShoppingBag className="h-4 w-4" />
              {itemCount > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-spice px-1 text-[10px] font-bold text-white">
                  {itemCount}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink"
            aria-label="Toggle menu"
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-line bg-surface px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => {
              const active =
                pathname === link.href || pathname.startsWith(`${link.href}/`);
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active ? "bg-spice-soft text-spice-hover" : "text-ink-muted hover:bg-canvas"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {link.label}
                </Link>
              );
            })}
            <div className="mt-2 border-t border-line pt-3">
              {user ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-ink-muted">
                    {user.email ?? user.city} · {formatDietLabel(user.diet)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="btn-secondary py-1.5 text-xs"
                  >
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="btn-secondary"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setOpen(false)}
                    className="btn-primary"
                  >
                    Sign up
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
