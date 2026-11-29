export const POPULAR_METROS = [
  { name: "Delhi", query: "Delhi", code: "DEL", region: "National Capital Territory of Delhi", lat: 28.65, lon: 77.23 },
  { name: "Mumbai", query: "Mumbai", code: "BOM", region: "Maharashtra", lat: 18.97, lon: 72.82 },
  { name: "Kolkata", query: "Kolkata", code: "CCU", region: "West Bengal", lat: 22.57, lon: 88.36 },
  { name: "Bengaluru", query: "Bengaluru", code: "BLR", region: "Karnataka", lat: 12.98, lon: 77.59 },
  { name: "Hyderabad", query: "Hyderabad", code: "HYD", region: "Telangana", lat: 17.38, lon: 78.47 },
] as const;

export type LocationOrigin = "default" | "selected" | "detected";

export function findNearestSupportedMetro(latitude: number, longitude: number) {
  let closest: (typeof POPULAR_METROS)[number] = POPULAR_METROS[0];
  let minDistanceKm = Infinity;
  const radians = Math.PI / 180;

  for (const metro of POPULAR_METROS) {
    const meanLatitude = ((metro.lat + latitude) / 2) * radians;
    const distance =
      6371 *
      radians *
      Math.hypot(metro.lat - latitude, (metro.lon - longitude) * Math.cos(meanLatitude));
    if (distance < minDistanceKm) {
      minDistanceKm = distance;
      closest = metro;
    }
  }

  return { metro: closest, distanceKm: minDistanceKm, withinRange: minDistanceKm <= 50 };
}
