import { describe, expect, test } from 'bun:test';
import { LOCAL_TRIPS_KEY, parseLocalTrips, readLocalTrips, saveLocalTrip } from '../src/lib/local-deliveries.js';

const trip = {
  id: 'a-valid-trip',
  created_at: '2026-01-01T00:00:00.000Z',
  flight_seconds: 240,
  cargo: 'Food',
  weight_kg: 1,
  pickup_lat: 13.70,
  pickup_lng: -89.23,
  dropoff_lat: 13.71,
  dropoff_lng: -89.20,
};

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

describe('local demo deliveries', () => {
  test('saves and restores multiple trips', () => {
    const store = storage();
    saveLocalTrip(store, trip);
    saveLocalTrip(store, { ...trip, id: 'another-trip', cargo: 'Parcel' });
    expect(readLocalTrips(store).map((row) => row.id)).toEqual(['a-valid-trip', 'another-trip']);
    expect(JSON.parse(store.getItem(LOCAL_TRIPS_KEY))).toHaveLength(2);
  });

  test('ignores corrupt or out-of-zone stored trips', () => {
    expect(parseLocalTrips('not JSON')).toEqual([]);
    expect(parseLocalTrips('{}')).toEqual([]);
    expect(parseLocalTrips(JSON.stringify([null, { ...trip, pickup_lat: 14 }, trip]))).toEqual([trip]);
  });
});
