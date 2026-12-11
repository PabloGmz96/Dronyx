import { describe, expect, test } from 'bun:test';
import { distinctStops, insideServiceArea, tripPosition, tripProgress } from '../src/lib/trips.js';

describe('service area', () => {
  test('includes the boundary and rejects points outside San Salvador pilot zone', () => {
    expect(insideServiceArea({ lat: 13.690, lng: -89.237 })).toBe(true);
    expect(insideServiceArea({ lat: 13.716, lng: -89.190 })).toBe(true);
    expect(insideServiceArea({ lat: 13.72, lng: -89.21 })).toBe(false);
    expect(insideServiceArea({ lat: NaN, lng: -89.21 })).toBe(false);
  });

  test('requires distinct pickup and destination', () => {
    expect(distinctStops({ lat: 13.70, lng: -89.21 }, { lat: 13.70, lng: -89.21 })).toBe(false);
    expect(distinctStops({ lat: 13.70, lng: -89.21 }, { lat: 13.704, lng: -89.21 })).toBe(true);
  });
});

describe('shared simulated flight', () => {
  const trip = {
    created_at: '2026-01-01T00:00:00.000Z',
    flight_seconds: 240,
    pickup_lat: 13.70,
    pickup_lng: -89.23,
    dropoff_lat: 13.71,
    dropoff_lng: -89.20,
  };
  const start = Date.parse(trip.created_at);

  test('clamps progress before departure and after arrival', () => {
    expect(tripProgress(trip, start - 1000)).toBe(0);
    expect(tripProgress(trip, start + 120_000)).toBe(0.5);
    expect(tripProgress(trip, start + 300_000)).toBe(1);
  });

  test('interpolates the same position for all clients at a given time', () => {
    expect(tripPosition(trip, start + 120_000)).toEqual([13.705, -89.215]);
    expect(tripPosition(trip, start + 300_000)).toEqual([13.71, -89.20]);
  });
});
