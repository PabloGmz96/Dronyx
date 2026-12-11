import L from 'leaflet';
import { createClient } from '@supabase/supabase-js';
import { distinctStops, FLIGHT_SECONDS, insideServiceArea, SERVICE_AREA, tripPosition, tripProgress } from './trips.js';
import { LOCAL_TRIPS_KEY, readLocalTrips, saveLocalTrip } from './local-deliveries.js';

const $ = (id) => document.getElementById(id);
const map = L.map('map', { zoomControl: false, scrollWheelZoom: false }).setView([13.703, -89.2135], 13);
L.control.zoom({ position: 'bottomleft' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);

const bounds = L.latLngBounds(
  [SERVICE_AREA.south, SERVICE_AREA.west],
  [SERVICE_AREA.north, SERVICE_AREA.east],
);
map.setMaxBounds(bounds.pad(0.55));
map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
L.rectangle(bounds, { color: '#078c80', weight: 2, dashArray: '7 7', fillColor: '#13a99a', fillOpacity: 0.09, interactive: false }).addTo(map);

const preview = L.layerGroup().addTo(map);
const flightLayer = L.layerGroup().addTo(map);
const trips = new Map();
const visuals = new Map();
let pickup = null;
let dropoff = null;
let selecting = 'pickup';
let selectedTrip = null;
let pending = false;
let loaded = false;
let fetching = false;
let subscribed = false;

const url = import.meta.env.PUBLIC_SUPABASE_URL;
const key = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const configured = Boolean(url && key && !url.includes('your-project') && !key.startsWith('your-'));
const database = configured ? createClient(url, key) : null;
let localStorageReady = false;
if (!database) {
  try {
    const testKey = `${LOCAL_TRIPS_KEY}:test`;
    localStorage.setItem(testKey, '1');
    localStorage.removeItem(testKey);
    localStorageReady = true;
  } catch {
    // Private browsing or disabled storage can prevent local persistence.
  }
}
const timeFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/El_Salvador', hour: 'numeric', minute: '2-digit' });

function message(text, isError = false) {
  $('form-message').textContent = text;
  $('form-message').classList.toggle('is-error', isError);
}

function connection(text, online = false) {
  $('connection-label').textContent = text;
  document.querySelector('.live-badge').classList.toggle('is-online', online);
}

function stopText(point) {
  return point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Select on map';
}

function selectStop(which) {
  selecting = which;
  for (const [name, button] of [['pickup', $('pickup-button')], ['dropoff', $('dropoff-button')]]) {
    button.classList.toggle('is-active', which === name);
    button.setAttribute('aria-pressed', String(which === name));
  }
  $('map-instruction').textContent = which === 'pickup'
    ? '01 / Select a pickup point inside the service zone'
    : '02 / Select a drop-off point inside the service zone';
}

function updateForm() {
  $('pickup-value').textContent = stopText(pickup);
  $('dropoff-value').textContent = stopText(dropoff);
  $('submit-button').disabled = (!database && !localStorageReady) || !pickup || !dropoff || pending;
  preview.clearLayers();
  if (pickup) L.circleMarker(pickup, { radius: 10, color: '#202728', weight: 3, fillColor: '#ffdf20', fillOpacity: 1 }).bindTooltip('Pickup').addTo(preview);
  if (dropoff) L.circleMarker(dropoff, { radius: 10, color: '#202728', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindTooltip('Drop-off').addTo(preview);
  if (pickup && dropoff) L.polyline([pickup, dropoff], { color: '#202728', weight: 2, dashArray: '5 8' }).addTo(preview);
}

$('pickup-button').addEventListener('click', () => selectStop('pickup'));
$('dropoff-button').addEventListener('click', () => selectStop('dropoff'));
map.on('click', ({ latlng }) => {
  if (!insideServiceArea(latlng)) {
    message('That point is outside the San Salvador pilot zone. Choose a point inside the dashed border.', true);
    return;
  }
  if (selecting === 'pickup') {
    pickup = latlng;
    selectStop('dropoff');
  } else {
    dropoff = latlng;
  }
  message('Stops selected on the map. Both must be inside the service zone.');
  updateForm();
});

function sortedTrips() {
  return [...trips.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}

function renderFlights() {
  flightLayer.clearLayers();
  visuals.clear();
  for (const trip of trips.values()) {
    const complete = tripProgress(trip) >= 1;
    const focused = selectedTrip === trip.id;
    const route = L.polyline(
      [[trip.pickup_lat, trip.pickup_lng], [trip.dropoff_lat, trip.dropoff_lng]],
      { color: complete ? '#768d85' : '#078c80', weight: focused ? 4 : 2.5, opacity: complete ? 0.5 : 0.85, dashArray: complete ? '4 7' : undefined },
    ).addTo(flightLayer);
    route.bindTooltip(`DX-${trip.id.slice(0, 8).toUpperCase()} · ${trip.cargo}`);
    const marker = L.marker(tripPosition(trip), {
      icon: L.divIcon({ className: complete ? 'aircraft-icon is-complete' : 'aircraft-icon', html: `<span aria-hidden="true">${complete ? '✓' : '✳'}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
    }).bindTooltip(`DX-${trip.id.slice(0, 8).toUpperCase()} · ${complete ? 'Delivered' : 'Estimated position'}`)
      .addTo(flightLayer);
    marker.on('click', () => focusTrip(trip.id));
    visuals.set(trip.id, { marker, complete });
  }
  updatePositions();
  renderFeed();
}

function updatePositions() {
  let airborne = 0;
  let changed = false;
  for (const trip of trips.values()) {
    const visual = visuals.get(trip.id);
    if (!visual) continue;
    const complete = tripProgress(trip) >= 1;
    if (!complete) airborne++;
    visual.marker.setLatLng(tripPosition(trip));
    if (complete !== visual.complete) changed = true;
  }
  $('active-count').textContent = String(airborne);
  $('total-count').textContent = String(trips.size);
  if (changed) renderFlights();
}

function focusTrip(id) {
  selectedTrip = id;
  const trip = trips.get(id);
  if (!trip) return;
  map.flyTo(tripPosition(trip), Math.max(map.getZoom(), 14), { duration: 0.6 });
  renderFlights();
}

function renderFeed() {
  const list = $('delivery-list');
  list.replaceChildren();
  $('activity-count').textContent = String(trips.size).padStart(2, '0');
  if (!trips.size) {
    const empty = document.createElement('li');
    empty.className = 'empty-activity';
    empty.textContent = loaded ? 'No deliveries yet. Set two stops to start the first trip.' : 'Connecting to the network…';
    list.append(empty);
    return;
  }
  for (const trip of sortedTrips()) {
    const complete = tripProgress(trip) >= 1;
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `trip-button${selectedTrip === trip.id ? ' is-focused' : ''}`;
    button.setAttribute('aria-label', `Follow delivery DX-${trip.id.slice(0, 8).toUpperCase()}, ${trip.cargo}, ${complete ? 'delivered' : 'airborne'}`);
    const icon = document.createElement('span');
    icon.className = `trip-icon${complete ? ' is-complete' : ''}`;
    icon.textContent = complete ? '✓' : '✳';
    const detail = document.createElement('span');
    detail.className = 'trip-detail';
    const name = document.createElement('strong');
    name.textContent = `DX-${trip.id.slice(0, 8).toUpperCase()} · ${trip.cargo}`;
    const meta = document.createElement('small');
    meta.textContent = `${timeFormatter.format(new Date(trip.created_at))} · ${trip.weight_kg} kg`;
    detail.append(name, meta);
    const status = document.createElement('span');
    status.className = `trip-status${complete ? ' is-complete' : ''}`;
    status.textContent = complete ? 'Delivered' : `${Math.ceil((1 - tripProgress(trip)) * trip.flight_seconds / 60)}m left`;
    button.append(icon, detail, status);
    button.addEventListener('click', () => focusTrip(trip.id));
    item.append(button);
    list.append(item);
  }
}

$('delivery-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if ((!database && !localStorageReady) || !pickup || !dropoff || pending) return;
  if (!insideServiceArea(pickup) || !insideServiceArea(dropoff) || !distinctStops(pickup, dropoff)) {
    message('Choose two different points inside the highlighted zone (at least ~200 m apart).', true);
    return;
  }
  const weight = Number($('weight').value);
  if (!Number.isFinite(weight) || weight < 0.1 || weight > 5 || !Number.isInteger(weight * 10)) {
    message('Enter a weight from 0.1 to 5.0 kg, in 0.1 kg steps.', true);
    return;
  }
  pending = true;
  updateForm();
  $('submit-button').textContent = 'Launching…';
  const cargo = new FormData(event.currentTarget).get('cargo');
  const details = {
    cargo,
    weight_kg: weight,
    pickup_lat: pickup.lat,
    pickup_lng: pickup.lng,
    dropoff_lat: dropoff.lat,
    dropoff_lng: dropoff.lng,
  };
  let data;
  try {
    if (database) {
      const result = await database.from('deliveries').insert(details).select().single();
      if (result.error) throw result.error;
      data = result.data;
    } else {
      data = { ...details, id: crypto.randomUUID(), created_at: new Date().toISOString(), flight_seconds: FLIGHT_SECONDS };
      saveLocalTrip(localStorage, data);
    }
  } catch (error) {
    message(`Could not create delivery: ${error.message}`, true);
    return;
  } finally {
    pending = false;
    $('submit-button').innerHTML = 'Launch delivery <span aria-hidden="true">↗</span>';
    updateForm();
  }
  trips.set(data.id, data);
  selectedTrip = data.id;
  pickup = null;
  dropoff = null;
  selectStop('pickup');
  updateForm();
  message(`Delivery DX-${data.id.slice(0, 8).toUpperCase()} is on the map. ${database ? 'Shared with everyone.' : 'Saved in this browser only.'} Its position is an estimate.`);
  renderFlights();
});

async function refreshTrips() {
  if (fetching) return;
  fetching = true;
  try {
    // Page through the complete history; Supabase limits the number of rows
    // returned in a single request. Realtime inserts are merged by id.
    const snapshot = new Date().toISOString();
    const pageSize = 100;
    let offset = 0;
    while (true) {
      const { data, error } = await database.from('deliveries').select('*')
        .lte('created_at', snapshot)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const trip of data) trips.set(trip.id, trip);
      if (data.length < pageSize) break;
      offset += pageSize;
    }
    loaded = true;
    renderFlights();
    connection(subscribed ? 'LIVE · ALL TRIPS' : 'RECONNECTING · SYNCED', subscribed);
  } catch (error) {
    loaded = true;
    renderFeed();
    connection('NETWORK UNAVAILABLE');
    message(`Could not load deliveries: ${error.message}`, true);
  } finally {
    fetching = false;
  }
}

if (!database) {
  loaded = true;
  if (localStorageReady) {
    for (const trip of readLocalTrips(localStorage)) trips.set(trip.id, trip);
    connection('LOCAL DEMO · THIS BROWSER');
    $('network-copy').textContent = 'Plan a trip across the San Salvador pilot zone. Local demo deliveries are saved in this browser, not shared with other visitors.';
    message('Local demo: deliveries are saved in this browser. Add Supabase credentials to share them across visitors.');
    renderFlights();
    window.addEventListener('storage', (event) => {
      if (event.key !== LOCAL_TRIPS_KEY && event.key !== null) return;
      trips.clear();
      for (const trip of readLocalTrips(localStorage)) trips.set(trip.id, trip);
      if (selectedTrip && !trips.has(selectedTrip)) selectedTrip = null;
      renderFlights();
    });
  } else {
    connection('LOCAL STORAGE UNAVAILABLE');
    message('Browser storage is unavailable. Enable it or add Supabase credentials to create deliveries.', true);
    renderFeed();
  }
} else {
  database.channel('all-deliveries')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deliveries' }, ({ new: trip }) => {
      trips.set(trip.id, trip);
      renderFlights();
    })
    .subscribe((status) => {
      subscribed = status === 'SUBSCRIBED';
      if (subscribed) void refreshTrips();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') connection('RECONNECTING · SYNCED');
    });
  void refreshTrips();
  setInterval(refreshTrips, 60_000); // Reconcile missed events after a disconnect.
}
setInterval(updatePositions, 1000);
setInterval(renderFeed, 10_000);
