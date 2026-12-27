import { Flame, Leaf, ShieldAlert } from "lucide-react";
import { formatAllergenLabel } from "@/lib/api-client";
import type { VegTypeValue } from "@/lib/types";

export function VegTypeBadge({ vegType }: { vegType: VegTypeValue }) {
  if (vegType === "veg") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-safe/25 bg-safe-soft px-2 py-0.5 text-[11px] font-semibold text-safe">
        <span className="h-2 w-2 rounded-full bg-safe" />
        Veg
      </span>
    );
  }
  if (vegType === "egg") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-egg/25 bg-egg-soft px-2 py-0.5 text-[11px] font-semibold text-egg">
        <span className="h-2 w-2 rounded-full bg-egg" />
        Egg
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-danger/25 bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
      <span className="h-2 w-2 rounded-full bg-danger" />
      Non-Veg
    </span>
  );
}

export function JainBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-safe/25 bg-safe-soft px-2 py-0.5 text-[11px] font-semibold text-safe">
      <Leaf className="h-3 w-3" />
      Jain
    </span>
  );
}

export function AllergenBadge({ allergen }: { allergen: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted">
      <ShieldAlert className="h-3 w-3 text-egg" />
      {formatAllergenLabel(allergen)}
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  if (level <= 0) {
    return (
      <span className="text-[11px] font-medium text-ink-subtle">Mild (0/5)</span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[11px] font-medium text-spice-hover"
      title={`Spice level ${level} of 5`}
    >
      <Flame className="h-3 w-3" />
      {level}/5
    </span>
  );
}
