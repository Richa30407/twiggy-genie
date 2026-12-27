import {
  Bike,
  Check,
  ChefHat,
  ClipboardCheck,
  Home,
  ReceiptText,
  XCircle
} from "lucide-react";
import type { OrderStatus } from "@/lib/types";

const STAGES: Array<{ key: OrderStatus; label: string; icon: typeof ReceiptText }> = [
  { key: "PLACED", label: "Placed", icon: ReceiptText },
  { key: "ACCEPTED", label: "Accepted", icon: ClipboardCheck },
  { key: "PREPARING", label: "Preparing", icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery", icon: Bike },
  { key: "DELIVERED", label: "Delivered", icon: Home }
];

export function OrderTimeline({ status }: { status: OrderStatus }) {
  if (status === "CANCELLED") {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-danger/25 bg-danger-soft p-4">
        <XCircle className="h-6 w-6 shrink-0 text-danger" />
        <div>
          <p className="text-sm font-bold text-danger">Order Cancelled</p>
          <p className="text-xs text-ink-muted">
            This order was cancelled while in PLACED status.
          </p>
        </div>
      </div>
    );
  }

  const activeIdx = STAGES.findIndex((s) => s.key === status);

  return (
    <ol className="grid gap-3 sm:grid-cols-5">
      {STAGES.map((stage, idx) => {
        const done = idx < activeIdx || status === "DELIVERED";
        const current = idx === activeIdx && status !== "DELIVERED";
        const Icon = stage.icon;

        return (
          <li
            key={stage.key}
            className={`relative flex items-center gap-3 rounded-2xl border p-3 sm:flex-col sm:items-start sm:gap-2 ${
              done
                ? "border-safe/30 bg-safe-soft"
                : current
                  ? "border-spice/40 bg-spice-soft"
                  : "border-line bg-canvas"
            }`}
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                done
                  ? "bg-safe text-white"
                  : current
                    ? "bg-spice text-white"
                    : "bg-surface text-ink-subtle"
              }`}
            >
              {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
            </span>
            <div>
              <p
                className={`text-xs font-bold ${
                  done ? "text-safe" : current ? "text-spice-hover" : "text-ink-subtle"
                }`}
              >
                {stage.label}
              </p>
              <p className="text-[11px] text-ink-muted">
                {done ? "Completed" : current ? "In progress" : "Upcoming"}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
