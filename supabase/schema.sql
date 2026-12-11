-- Run once in the Supabase SQL editor. This is a simulated tracking demo, not aircraft dispatch.
create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  cargo text not null check (cargo in ('Food', 'Parcel', 'Goods', 'Documents')),
  weight_kg numeric(3,1) not null check (weight_kg between 0.1 and 5.0),
  pickup_lat double precision not null check (pickup_lat between 13.690 and 13.716),
  pickup_lng double precision not null check (pickup_lng between -89.237 and -89.190),
  dropoff_lat double precision not null check (dropoff_lat between 13.690 and 13.716),
  dropoff_lng double precision not null check (dropoff_lng between -89.237 and -89.190),
  flight_seconds integer not null default 240 check (flight_seconds = 240),
  constraint stops_must_differ check (
    abs(pickup_lat - dropoff_lat) + abs(pickup_lng - dropoff_lng) > 0.002
  )
);

create index deliveries_created_at_idx on public.deliveries (created_at desc);
alter table public.deliveries enable row level security;

-- Public demo: any visitor can see every trip and submit one; nobody can
-- change or delete a trip from the browser. Defaults prevent forged timestamps.
revoke all on public.deliveries from anon, authenticated;
grant select on public.deliveries to anon, authenticated;
grant insert (cargo, weight_kg, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng)
  on public.deliveries to anon, authenticated;

create policy "Everyone can see deliveries" on public.deliveries
  for select to anon, authenticated using (true);
create policy "Visitors can submit deliveries" on public.deliveries
  for insert to anon, authenticated with check (true);

alter publication supabase_realtime add table public.deliveries;
