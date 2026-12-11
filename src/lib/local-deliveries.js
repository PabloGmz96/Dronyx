import { distinctStops, FLIGHT_SECONDS, insideServiceArea } from './trips.js';

export const LOCAL_TRIPS_KEY = 'dronyx:deliveries:v1';
const cargoTypes = new Set(['Food', 'Parcel', 'Goods', 'Documents']);

export function parseLocalTrips(value) {
  try {
    const rows = JSON.parse(value);
    if (!Array.isArray(rows)) return [];
    return rows.filter((trip) => {
      if (!trip || typeof trip.id !== 'string' || !Number.isFinite(Date.parse(trip.created_at))) return false;
      const pickup = { lat: trip.pickup_lat, lng: trip.pickup_lng };
      const dropoff = { lat: trip.dropoff_lat, lng: trip.dropoff_lng };
      return cargoTypes.has(trip.cargo) && Number.isFinite(trip.weight_kg)
        && trip.weight_kg >= 0.1 && trip.weight_kg <= 5
        && trip.flight_seconds === FLIGHT_SECONDS
        && insideServiceArea(pickup) && insideServiceArea(dropoff)
        && distinctStops(pickup, dropoff);
    });
  } catch {
    return [];
  }
}

export function readLocalTrips(storage) {
  return parseLocalTrips(storage.getItem(LOCAL_TRIPS_KEY));
}

export function saveLocalTrip(storage, trip) {
  const rows = readLocalTrips(storage);
  rows.push(trip);
  storage.setItem(LOCAL_TRIPS_KEY, JSON.stringify(rows));
}
