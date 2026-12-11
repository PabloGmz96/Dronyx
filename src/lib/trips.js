// Keep this pilot zone in sync with the CHECK constraints in supabase/schema.sql.
export const SERVICE_AREA = {
  south: 13.690,
  north: 13.716,
  west: -89.237,
  east: -89.190,
};

export const FLIGHT_SECONDS = 240;

export function insideServiceArea({ lat, lng }) {
  return Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= SERVICE_AREA.south && lat <= SERVICE_AREA.north
    && lng >= SERVICE_AREA.west && lng <= SERVICE_AREA.east;
}

export function distinctStops(pickup, dropoff) {
  return Math.abs(pickup.lat - dropoff.lat) + Math.abs(pickup.lng - dropoff.lng) > 0.002;
}

// The database stores the departure time and route. Every visitor derives the
// same estimated position without depending on an open browser to advance it.
export function tripProgress(trip, now = Date.now()) {
  const started = Date.parse(trip.created_at);
  if (!Number.isFinite(started)) return 0;
  return Math.min(1, Math.max(0, (now - started) / (trip.flight_seconds * 1000)));
}

export function tripPosition(trip, now = Date.now()) {
  const progress = tripProgress(trip, now);
  return [
    trip.pickup_lat + (trip.dropoff_lat - trip.pickup_lat) * progress,
    trip.pickup_lng + (trip.dropoff_lng - trip.pickup_lng) * progress,
  ];
}
