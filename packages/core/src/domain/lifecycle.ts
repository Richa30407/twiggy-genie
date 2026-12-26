export const ORDER_STATUS_SEQUENCE = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED"
] as const;

export type ActiveOrderStatus = (typeof ORDER_STATUS_SEQUENCE)[number];
export type AnyOrderStatus = ActiveOrderStatus | "CANCELLED";

export function isOrderCancellable(status: AnyOrderStatus): boolean {
  return status === "PLACED";
}

export interface LifecycleThresholds {
  acceptedAtMinutes: number;
  preparingAtMinutes: number;
  outForDeliveryAtMinutes: number;
  deliveredAtMinutes: number;
}

/**
 * Deterministic milestone offsets (in minutes from createdAt):
 * - PLACED:           0 min
 * - ACCEPTED:         1 min
 * - PREPARING:        3 min
 * - OUT_FOR_DELIVERY: max(4, prepMinutes)
 * - DELIVERED:        max(outForDelivery + 1, estimatedMinutes)
 */
export function getLifecycleThresholds(
  prepMinutes: number,
  estimatedMinutes: number
): LifecycleThresholds {
  const acceptedAtMinutes = 1;
  const preparingAtMinutes = 3;
  const outForDeliveryAtMinutes = Math.max(4, prepMinutes);
  const deliveredAtMinutes = Math.max(outForDeliveryAtMinutes + 1, estimatedMinutes);
  return {
    acceptedAtMinutes,
    preparingAtMinutes,
    outForDeliveryAtMinutes,
    deliveredAtMinutes
  };
}

export interface SimulatedTransition {
  fromStatus: ActiveOrderStatus;
  toStatus: ActiveOrderStatus;
  at: Date;
  note: string;
}

export function computeSimulatedStatus(
  createdAt: Date,
  currentStatus: AnyOrderStatus,
  prepMinutes: number,
  estimatedMinutes: number,
  now: Date = new Date()
): { targetStatus: AnyOrderStatus; transitions: SimulatedTransition[] } {
  if (currentStatus === "CANCELLED" || currentStatus === "DELIVERED") {
    return { targetStatus: currentStatus, transitions: [] };
  }

  const thresholds = getLifecycleThresholds(prepMinutes, estimatedMinutes);
  const elapsedMs = Math.max(0, now.getTime() - createdAt.getTime());
  const elapsedMinutes = elapsedMs / 60_000;

  const milestones: Array<{ status: ActiveOrderStatus; minute: number; note: string }> = [
    {
      status: "ACCEPTED",
      minute: thresholds.acceptedAtMinutes,
      note: "Restaurant accepted the order"
    },
    {
      status: "PREPARING",
      minute: thresholds.preparingAtMinutes,
      note: "Kitchen started preparing the order"
    },
    {
      status: "OUT_FOR_DELIVERY",
      minute: thresholds.outForDeliveryAtMinutes,
      note: "Order picked up and out for delivery"
    },
    {
      status: "DELIVERED",
      minute: thresholds.deliveredAtMinutes,
      note: "Order delivered to customer"
    }
  ];

  const currentIdx = ORDER_STATUS_SEQUENCE.indexOf(currentStatus);
  let latest: ActiveOrderStatus = currentStatus;
  const transitions: SimulatedTransition[] = [];

  for (const m of milestones) {
    const targetIdx = ORDER_STATUS_SEQUENCE.indexOf(m.status);
    if (targetIdx > currentIdx && elapsedMinutes >= m.minute) {
      transitions.push({
        fromStatus: latest,
        toStatus: m.status,
        at: new Date(createdAt.getTime() + m.minute * 60_000),
        note: m.note
      });
      latest = m.status;
    }
  }

  return { targetStatus: latest, transitions };
}
