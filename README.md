# Dronyx

A single-view Astro delivery map for a conceptual drone service in San Salvador, El Salvador. Any visitor can select a pickup and drop-off on the map, choose a package type and weight (0.1–5 kg), and submit a trip. With Supabase configured, everyone sees the same trips via Supabase Realtime.

**This is a simulation, not a dispatch system.** Trips travel in a straight line over four minutes, calculated from the saved route and creation time (in Supabase or local browser storage). Positions and arrival times are estimates, not live aircraft telemetry. No physical drones are dispatched.

## Run

1. Run `bun install`.
2. Create a Supabase project and run `supabase/schema.sql` **once** in its SQL editor. The script creates `public.deliveries`, enables row-level security, and publishes inserts to Realtime.
3. Copy `.env.example` to `.env` and enter the project URL and **publishable (or legacy anon) key** from your Supabase project's API settings. Never put a service-role or secret key in a `PUBLIC_` variable.
4. Run `bun run dev` and open the local URL displayed by Astro. Run `bun run build` for a production build, or `bun test` for the route logic tests.

Without Supabase credentials, the app runs in a clearly labeled **local demo** mode: submissions work, persist in the current browser's `localStorage`, and appear in other tabs on the same origin. They are **not shared across different visitors or devices** and are not automatically migrated to Supabase. If browser storage is unavailable, the page shows an error and disables submission. Once Supabase is configured, new trips use Supabase only; a Supabase error never silently creates a local-only trip. Open two browser windows to verify that new trips appear in both. Internet access is needed for OpenStreetMap tiles and, in shared mode, Supabase.

## Scope and safety

The highlighted rectangular **central San Salvador pilot zone** is the supported area (13.690–13.716° N, 89.237–89.190° W). The browser rejects out-of-zone selections, and database `CHECK` constraints enforce the same limits and reject duplicate stops. This is a conservative demo coverage area, **not an official municipal boundary**; replace it with a verified city polygon before offering city-wide service. Keep `src/lib/trips.js` and `supabase/schema.sql` synchronized if the zone changes.

The public demo permits anonymous reads and inserts so every visitor can participate. Browser users cannot modify or delete trips. For a real service, add authentication, anti-spam/rate limiting, retention/pagination strategies, verified routing and geofencing, and a secure telemetry/dispatch backend. Supabase Realtime shares new rows; browsers compute the same estimated position from each row's saved timestamp and periodically reconcile missed events. Completed trips remain in the shared activity list and map.

## Project files

- `src/pages/index.astro` is the single page; `src/lib/map.js` handles the map, form, and Realtime subscription.
- `src/lib/trips.js` contains the service boundary and shared flight calculations; `src/lib/local-deliveries.js` provides local-demo persistence; `tests/` verifies them.
- `supabase/schema.sql` defines storage, public permissions, validation, and Realtime publication.
- `styles.css` and `fonts/` contain the visual style and locally hosted fonts.
- The original root `index.html` remains as a static design reference; Astro serves `src/pages/index.astro` instead.
