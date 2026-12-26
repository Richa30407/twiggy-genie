export const HIGH_VALUE_ORDER_THRESHOLD = 2000;

export interface PricedCartItem {
  price: number;
  qty: number;
}

export interface CartTotals {
  subtotal: number;
  taxesAndFees: 0;
  deliveryFee: 0;
  platformFee: 0;
  total: number;
  requiresHighValueConfirmation: boolean;
}

/**
 * Zero-fee policy: no tax, delivery, or platform fees are added.
 * The final payable total always equals the authoritative backend subtotal.
 */
export function computeCartTotals(items: readonly PricedCartItem[]): CartTotals {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  return {
    subtotal,
    taxesAndFees: 0,
    deliveryFee: 0,
    platformFee: 0,
    total: subtotal,
    requiresHighValueConfirmation: subtotal > HIGH_VALUE_ORDER_THRESHOLD
  };
}

export type BudgetCheckResult =
  | {
      allowed: true;
      budget: number;
      currentTotal: number;
      additionAmount: number;
      projectedTotal: number;
      remainingBudget: number;
    }
  | {
      allowed: false;
      code: "BUDGET_EXCEEDED";
      reason: string;
      budget: number;
      currentTotal: number;
      additionAmount: number;
      projectedTotal: number;
      overBy: number;
      remainingBudget: number;
    };

export function checkBudget(
  currentTotal: number,
  additionAmount: number,
  budget: number
): BudgetCheckResult {
  const projectedTotal = currentTotal + additionAmount;
  const remainingBudget = Math.max(0, budget - currentTotal);
  if (projectedTotal > budget) {
    const overBy = projectedTotal - budget;
    return {
      allowed: false,
      code: "BUDGET_EXCEEDED",
      reason: `Projected total ₹${projectedTotal} exceeds your budget of ₹${budget} by ₹${overBy}`,
      budget,
      currentTotal,
      additionAmount,
      projectedTotal,
      overBy,
      remainingBudget
    };
  }
  return {
    allowed: true,
    budget,
    currentTotal,
    additionAmount,
    projectedTotal,
    remainingBudget: budget - projectedTotal
  };
}
