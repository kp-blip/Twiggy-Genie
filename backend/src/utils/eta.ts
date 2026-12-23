import crypto from 'crypto';
import { EtaBreakdown } from '../types';

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Deterministic city centroids derived from the mean (lat, lng) of the 20
 * restaurants per city in dataset/restaurants.json.
 */
export const CITY_CENTROIDS: Readonly<Record<string, Coordinates>> = {
  bengaluru: { lat: 12.96801, lng: 77.5871 },
  mumbai: { lat: 19.05897, lng: 72.87822 },
  delhi: { lat: 28.62248, lng: 77.21457 },
  hyderabad: { lat: 17.38923, lng: 78.48036 },
  pune: { lat: 18.51159, lng: 73.87447 },
  chennai: { lat: 13.06893, lng: 80.27467 },
};

/**
 * Deterministic ETA Formula:
 *   ETA (minutes) = dish_prep_minutes + travel_minutes
 *
 * Where travel_minutes is computed deterministically from coordinates:
 *   1. User coordinates:
 *      - Start from the centroid of `userCity` (or `restaurantCity` if `userCity`
 *        is omitted or unknown).
 *      - If `userAddress` is non-empty, derive a stable offset in [-0.025°, +0.025°]
 *        for lat and lng from the SHA-256 hash of the normalized address string
 *        (≈ ±2.7 km within the city). This keeps ETA deterministic across calls
 *        without external geocoding or randomness.
 *   2. Straight-line distance:
 *      - Haversine formula with Earth radius R = 6371 km.
 *   3. Urban road distance & travel time:
 *      - road_distance_km = straight_line_km × 1.3 (urban road tortuosity factor)
 *      - average delivery speed = 25 km/h (≈ 2.4 minutes per km)
 *      - pickup/handoff buffer = 5 minutes
 *      - travel_minutes = max(6, round(5 + road_distance_km × 2.4))
 *   4. Total ETA:
 *      - eta_minutes = max(0, round(dish_prep_minutes)) + travel_minutes
 */
const EARTH_RADIUS_KM = 6371;
const ROAD_TORTUOSITY_FACTOR = 1.3;
const MINUTES_PER_ROAD_KM = 60 / 25; // 2.4 min/km at 25 km/h average urban speed
const HANDOFF_BUFFER_MINUTES = 5;
const MIN_TRAVEL_MINUTES = 6;
const MAX_ADDRESS_OFFSET_DEG = 0.025;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_KM * c;
}

export function getUserCoordinates(
  userCity: string | null | undefined,
  userAddress: string | null | undefined,
  fallbackCity: string
): Coordinates {
  const normalizedUserCity = userCity?.trim().toLowerCase() ?? '';
  const normalizedFallbackCity = fallbackCity.trim().toLowerCase();

  const base =
    CITY_CENTROIDS[normalizedUserCity] ??
    CITY_CENTROIDS[normalizedFallbackCity] ??
    CITY_CENTROIDS.bengaluru;

  const cleanAddress = userAddress?.trim().toLowerCase() ?? '';
  if (!cleanAddress) {
    return { lat: base.lat, lng: base.lng };
  }

  const hash = crypto.createHash('sha256').update(cleanAddress).digest();
  // Map unsigned 16-bit ints [0, 65535] deterministically into [-1, +1]
  const latUnit = (hash.readUInt16BE(0) / 65535) * 2 - 1;
  const lngUnit = (hash.readUInt16BE(2) / 65535) * 2 - 1;

  return {
    lat: Number((base.lat + latUnit * MAX_ADDRESS_OFFSET_DEG).toFixed(5)),
    lng: Number((base.lng + lngUnit * MAX_ADDRESS_OFFSET_DEG).toFixed(5)),
  };
}

export function calculateTravelTime(
  restaurantCoords: Coordinates,
  userCity: string | null | undefined,
  userAddress: string | null | undefined,
  restaurantCity: string
): { distance_km: number; travel_minutes: number } {
  const userCoords = getUserCoordinates(userCity, userAddress, restaurantCity);
  const straightLineKm = haversineDistanceKm(restaurantCoords, userCoords);
  const roadDistanceKm = straightLineKm * ROAD_TORTUOSITY_FACTOR;
  const travelMinutes = Math.max(
    MIN_TRAVEL_MINUTES,
    Math.round(HANDOFF_BUFFER_MINUTES + roadDistanceKm * MINUTES_PER_ROAD_KM)
  );

  return {
    distance_km: Number(straightLineKm.toFixed(2)),
    travel_minutes: travelMinutes,
  };
}

export function calculateEta(
  dishPrepMinutes: number,
  restaurantCoords: Coordinates,
  userCity: string | null | undefined,
  userAddress: string | null | undefined,
  restaurantCity: string
): EtaBreakdown {
  const safePrep = Math.max(0, Math.round(dishPrepMinutes));
  const { distance_km, travel_minutes } = calculateTravelTime(
    restaurantCoords,
    userCity,
    userAddress,
    restaurantCity
  );

  return {
    distance_km,
    prep_minutes: safePrep,
    travel_minutes,
    eta_minutes: safePrep + travel_minutes,
  };
}
