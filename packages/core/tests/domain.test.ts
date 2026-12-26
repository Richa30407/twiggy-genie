import { describe, expect, it } from "vitest";
import {
  calculateDeliveryEta,
  computeSimulatedStatus,
  generateBearerToken,
  hashBearerToken,
  hashPassword,
  isOrderCancellable,
  isRestaurantOpenNowIST,
  isWithinOpenHoursIST,
  parseOpenHours,
  verifyPassword
} from "../src/index.js";

describe("IST open_hours parser", () => {
  it("handles standard daytime window 10:00-23:00 in IST", () => {
    expect(parseOpenHours("10:00-23:00").isOvernight).toBe(false);
    // 04:30 UTC = 10:00 IST (open)
    expect(isWithinOpenHoursIST("10:00-23:00", new Date("2026-12-26T04:30:00Z"))).toBe(true);
    // 04:29 UTC = 09:59 IST (closed)
    expect(isWithinOpenHoursIST("10:00-23:00", new Date("2026-12-26T04:29:00Z"))).toBe(false);
    // 17:30 UTC = 23:00 IST (closed)
    expect(isWithinOpenHoursIST("10:00-23:00", new Date("2026-12-26T17:30:00Z"))).toBe(false);
  });

  it("handles overnight wrap-around window 18:00-02:00 in IST", () => {
    expect(parseOpenHours("18:00-02:00").isOvernight).toBe(true);
    // 12:30 UTC = 18:00 IST (open)
    expect(isWithinOpenHoursIST("18:00-02:00", new Date("2026-12-26T12:30:00Z"))).toBe(true);
    // 18:30 UTC = 00:00 IST next day (open)
    expect(isWithinOpenHoursIST("18:00-02:00", new Date("2026-12-26T18:30:00Z"))).toBe(true);
    // 20:00 UTC = 01:30 IST next day (open)
    expect(isWithinOpenHoursIST("18:00-02:00", new Date("2026-12-26T20:00:00Z"))).toBe(true);
    // 20:30 UTC = 02:00 IST next day (closed)
    expect(isWithinOpenHoursIST("18:00-02:00", new Date("2026-12-26T20:30:00Z"))).toBe(false);
    // 12:29 UTC = 17:59 IST (closed)
    expect(isWithinOpenHoursIST("18:00-02:00", new Date("2026-12-26T12:29:00Z"))).toBe(false);
  });

  it("always returns false when restaurant is_open flag is false", () => {
    expect(
      isRestaurantOpenNowIST(
        { isOpen: false, openHours: "10:00-23:00" },
        new Date("2026-12-26T06:00:00Z")
      )
    ).toBe(false);
  });
});

describe("Haversine delivery ETA calculator", () => {
  it("uses exact user coords when provided", () => {
    const eta = calculateDeliveryEta({
      restaurantCoords: { lat: 12.9716, lng: 77.5946 },
      userCity: "Bengaluru",
      userCoords: { lat: 12.9716, lng: 77.5946 },
      itemPrepMinutes: [10, 18]
    });
    expect(eta.approximationUsed).toBe(false);
    expect(eta.prepMinutes).toBe(18);
    expect(eta.travelMinutes).toBe(5);
    expect(eta.estimatedMinutes).toBe(23);
  });

  it("falls back to documented city centroid when user lat/lng are null", () => {
    const eta = calculateDeliveryEta({
      restaurantCoords: { lat: 13.04221, lng: 77.61355 },
      userCity: "Bengaluru",
      userCoords: { lat: null, lng: null },
      itemPrepMinutes: [10]
    });
    expect(eta.approximationUsed).toBe(true);
    expect(eta.distanceKm).toBeGreaterThan(7);
    expect(eta.travelMinutes).toBeGreaterThan(20);
    expect(eta.estimatedMinutes).toBe(eta.prepMinutes + eta.travelMinutes);
    expect(eta.approximationNote).toContain("city-centroid");
  });

  it("uses flat fallback for unknown city without coordinates", () => {
    const eta = calculateDeliveryEta({
      restaurantCoords: { lat: 12.97, lng: 77.59 },
      userCity: "UnknownCity",
      itemPrepMinutes: [12]
    });
    expect(eta.approximationUsed).toBe(true);
    expect(eta.travelMinutes).toBe(15);
    expect(eta.estimatedMinutes).toBe(27);
  });
});

describe("deterministic 5-stage order lifecycle and cancellation", () => {
  const createdAt = new Date("2026-12-26T10:00:00Z");

  it("allows cancellation ONLY when status is PLACED", () => {
    expect(isOrderCancellable("PLACED")).toBe(true);
    expect(isOrderCancellable("ACCEPTED")).toBe(false);
    expect(isOrderCancellable("PREPARING")).toBe(false);
    expect(isOrderCancellable("OUT_FOR_DELIVERY")).toBe(false);
    expect(isOrderCancellable("DELIVERED")).toBe(false);
    expect(isOrderCancellable("CANCELLED")).toBe(false);
  });

  it("advances deterministically through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED", () => {
    expect(
      computeSimulatedStatus(createdAt, "PLACED", 15, 30, new Date("2026-12-26T10:00:30Z"))
        .targetStatus
    ).toBe("PLACED");

    expect(
      computeSimulatedStatus(createdAt, "PLACED", 15, 30, new Date("2026-12-26T10:01:00Z"))
        .targetStatus
    ).toBe("ACCEPTED");

    expect(
      computeSimulatedStatus(createdAt, "PLACED", 15, 30, new Date("2026-12-26T10:03:00Z"))
        .targetStatus
    ).toBe("PREPARING");

    const out = computeSimulatedStatus(
      createdAt,
      "PLACED",
      15,
      30,
      new Date("2026-12-26T10:15:00Z")
    );
    expect(out.targetStatus).toBe("OUT_FOR_DELIVERY");
    expect(out.transitions.map((t) => t.toStatus)).toEqual([
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY"
    ]);

    const delivered = computeSimulatedStatus(
      createdAt,
      "PLACED",
      15,
      30,
      new Date("2026-12-26T10:35:00Z")
    );
    expect(delivered.targetStatus).toBe("DELIVERED");
    expect(delivered.transitions.map((t) => t.toStatus)).toEqual([
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED"
    ]);
  });

  it("does not advance CANCELLED or DELIVERED orders", () => {
    expect(
      computeSimulatedStatus(createdAt, "CANCELLED", 15, 30, new Date("2026-12-26T12:00:00Z"))
        .transitions
    ).toEqual([]);
    expect(
      computeSimulatedStatus(createdAt, "DELIVERED", 15, 30, new Date("2026-12-26T12:00:00Z"))
        .transitions
    ).toEqual([]);
  });
});

describe("crypto helpers", () => {
  it("generates 64-hex CSPRNG bearer tokens and hashes deterministically with SHA-256", () => {
    const t1 = generateBearerToken();
    const t2 = generateBearerToken();
    expect(t1.plaintextToken).toMatch(/^[a-f0-9]{64}$/);
    expect(t1.plaintextToken).not.toBe(t2.plaintextToken);
    expect(hashBearerToken(t1.plaintextToken)).toBe(t1.tokenHash);
    expect(t1.tokenHash).not.toBe(t1.plaintextToken);
  });

  it("hashes and verifies passwords with salted scrypt", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(await verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(await verifyPassword("wrong password", hash)).toBe(false);
    expect(await verifyPassword("anything", "malformed")).toBe(false);
  });
});
