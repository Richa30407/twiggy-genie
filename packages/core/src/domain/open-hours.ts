const IST_OFFSET_MINUTES = 5 * 60 + 30; // UTC+05:30 (no DST in India)
const MINUTES_PER_DAY = 24 * 60;
const OPEN_HOURS_RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

export interface ParsedOpenHours {
  opens: string;
  closes: string;
  openMinutes: number;
  closeMinutes: number;
  isOvernight: boolean;
}

export function parseOpenHours(openHours: string): ParsedOpenHours {
  const match = OPEN_HOURS_RE.exec(openHours.trim());
  if (!match) {
    throw new Error(`Invalid open_hours format: "${openHours}"`);
  }
  const openH = Number(match[1]);
  const openM = Number(match[2]);
  const closeH = Number(match[3]);
  const closeM = Number(match[4]);
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;

  return {
    opens: `${match[1]}:${match[2]}`,
    closes: `${match[3]}:${match[4]}`,
    openMinutes,
    closeMinutes,
    isOvernight: closeMinutes < openMinutes
  };
}

/**
 * Returns minutes since midnight in IST (Asia/Kolkata, UTC+05:30).
 */
export function getMinutesSinceMidnightIST(now: Date): number {
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  return (utcMinutes + IST_OFFSET_MINUTES) % MINUTES_PER_DAY;
}

/**
 * Accurate IST open-hours check handling both normal (10:00-23:00) and
 * overnight wrap-around (18:00-02:00) intervals.
 */
export function isWithinOpenHoursIST(
  openHours: string,
  now: Date = new Date()
): boolean {
  const parsed = parseOpenHours(openHours);
  const current = getMinutesSinceMidnightIST(now);

  if (parsed.openMinutes === parsed.closeMinutes) {
    // 24-hour window (e.g. 00:00-00:00)
    return true;
  }

  if (!parsed.isOvernight) {
    // Standard daytime range [open, close)
    return current >= parsed.openMinutes && current < parsed.closeMinutes;
  }

  // Overnight wrap-around range [open, 24:00) U [00:00, close)
  return current >= parsed.openMinutes || current < parsed.closeMinutes;
}

/**
 * Combined open_now check for search filters:
 * requires BOTH restaurant.is_open === true AND current IST time within open_hours.
 */
export function isRestaurantOpenNowIST(
  restaurant: { isOpen: boolean; openHours: string },
  now: Date = new Date()
): boolean {
  if (!restaurant.isOpen) return false;
  return isWithinOpenHoursIST(restaurant.openHours, now);
}
