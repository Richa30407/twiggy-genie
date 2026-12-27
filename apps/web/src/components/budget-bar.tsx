import { formatINR } from "@/lib/api-client";

export function BudgetBar({
  total,
  budget,
  compact = false
}: {
  total: number;
  budget: number;
  compact?: boolean;
}) {
  const safeBudget = Math.max(1, budget);
  const pct = Math.min(100, Math.round((total / safeBudget) * 100));
  const remaining = Math.max(0, budget - total);
  const nearLimit = pct >= 85;
  const over = total > budget;

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink-muted">
          Payable <strong className="text-ink">{formatINR(total)}</strong> of{" "}
          {formatINR(budget)}
        </span>
        <span
          className={`font-semibold ${
            over ? "text-danger" : nearLimit ? "text-egg" : "text-safe"
          }`}
        >
          {over ? `Over by ${formatINR(total - budget)}` : `${formatINR(remaining)} left`}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            over ? "bg-danger" : nearLimit ? "bg-egg" : "bg-safe"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {!compact && (
        <p className="text-[11px] text-ink-subtle">
          Zero taxes, zero delivery fees, and zero platform fees — final total equals subtotal.
        </p>
      )}
    </div>
  );
}
