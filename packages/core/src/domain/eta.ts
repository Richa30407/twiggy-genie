export interface GeoPoint {
  lat: number;
  lng: number;
}

/**
 * Documented approximate city-centroid coordinates for the 6 dataset cities.
 * Used ONLY as a documented fallback when a user has not supplied lat/lng.
 */
export const CITY_CENTROIDS: Readonly<Record<string, GeoPoint>> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 }
};

export const AVERAGE_DELIVERY_SPEED_KMH = 20;
export const MIN_TRAVEL_MINUTES = 5;
export const DEFAULT_FALLBACK_TRAVEL_MINUTES = 15;
const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

export interface EtaCalculationInput {
  restaurantCoords: GeoPoint;
  userCity: string;
  userCoords?: { lat: number | null; lng: number | null };
  itemPrepMinutes: readonly number[];
}

export interface EtaResult {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  estimatedMinutes: number;
  approximationUsed: boolean;
  approximationNote: string | null;
}

/**
 * Delivery ETA = max(dish prep_minutes) + travel_minutes.
 * Travel time uses Haversine distance at 20 km/h (urban India average) with a 5-min minimum.
 * If User.lat/lng are null, falls back to documented city-centroid coordinates.
 */
export function calculateDeliveryEta(input: EtaCalculationInput): EtaResult {
  const prepMinutes =
    input.itemPrepMinutes.length > 0 ? Math.max(...input.itemPrepMinutes) : 0;

  const hasExactUserCoords =
    typeof input.userCoords?.lat === "number" &&
    Number.isFinite(input.userCoords.lat) &&
    typeof input.userCoords?.lng === "number" &&
    Number.isFinite(input.userCoords.lng);

  if (hasExactUserCoords) {
    const distanceKm = haversineKm(input.restaurantCoords, {
      lat: input.userCoords!.lat!,
      lng: input.userCoords!.lng!
    });
    const travelMinutes = Math.max(
      MIN_TRAVEL_MINUTES,
      Math.ceil((distanceKm / AVERAGE_DELIVERY_SPEED_KMH) * 60)
    );
    return {
      distanceKm,
      prepMinutes,
      travelMinutes,
      estimatedMinutes: prepMinutes + travelMinutes,
      approximationUsed: false,
      approximationNote: null
    };
  }

  const centroid = CITY_CENTROIDS[input.userCity.trim().toLowerCase()];
  if (centroid) {
    const distanceKm = haversineKm(input.restaurantCoords, centroid);
    const travelMinutes = Math.max(
      MIN_TRAVEL_MINUTES,
      Math.ceil((distanceKm / AVERAGE_DELIVERY_SPEED_KMH) * 60)
    );
    return {
      distanceKm,
      prepMinutes,
      travelMinutes,
      estimatedMinutes: prepMinutes + travelMinutes,
      approximationUsed: true,
      approximationNote: `Approximate ETA using ${input.userCity} city-centroid coordinates (${centroid.lat}, ${centroid.lng}) at ${AVERAGE_DELIVERY_SPEED_KMH} km/h because user lat/lng are unset.`
    };
  }

  return {
    distanceKm: 0,
    prepMinutes,
    travelMinutes: DEFAULT_FALLBACK_TRAVEL_MINUTES,
    estimatedMinutes: prepMinutes + DEFAULT_FALLBACK_TRAVEL_MINUTES,
    approximationUsed: true,
    approximationNote: `Approximate ETA using flat ${DEFAULT_FALLBACK_TRAVEL_MINUTES}-minute travel fallback because user lat/lng and city centroid for "${input.userCity}" are unavailable.`
  };
}
