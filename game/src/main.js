// Door to Destination 2075: Globe Journey. Concept 2075, simulated. No tracking, no storage, no network calls.
import * as THREE from 'three';
import DATA from '../data/journeys.json';
import EMDATA from '../data/emergency.json';
import LANDROUTES from '../data/land_routes.json';
import ROADROUTES from '../data/road_routes.json';
import AIRPORTS from '../data/airports_2075.json';
import { V3, clamp, lerp, smooth, seg, easeInOut, ll2v, v2ll, fmtHM, fmtClock, fmtInt, fmtKwh, gcKm, studioEnv, DEG } from './util.js';
import { MODE } from './modes.js';
import { Globe, altitudeProfile, kmToU, slerp, sp1oCruiseShare, SP1O_CRUISE_KMH, hx5Sub, HX5_SUB_ALT, sp1Boost } from './globe.js';
import { StreetScene } from './street.js';
import { AirScene, LAYERS } from './air.js';
import { CorridorScene } from './corridor.js';
import { HubScene } from './hub.js';
import { SpaceScene } from './space.js';
import { CruiseScene } from './cruise.js';
import { EffectComposer } from 'three-addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three-addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three-addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three-addons/postprocessing/OutputPass.js';

const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const PLACES = Object.fromEntries(DATA.places.map((p) => [p.id, p]));
const HUBS = Object.fromEntries(DATA.hubs.map((h) => [h.id, h]));
// six identical stations in low orbit; the player chooses any start and any destination
const STATIONS = Object.fromEntries(DATA.stations.map((s) => [s.id, { id: s.id, name: s.name, sub: 'station · equatorial ring, 500 km', space: true }]));
const SPD = Object.assign({ hs_kmh: 550, trunk_kmh: 250, air_kmh: 250 }, DATA.speeds || {});   // the timing model's pod speeds
const REGIONS = ['Europe', 'Africa', 'Asia', 'North America', 'South America', 'Oceania'];
// journeys.json stores each distinct leg once; a chain is a list of indices into DATA.legs
const LEGS = DATA.legs;
const chainOf = (c) => c && ({ option: c.option, vehicle: c.vehicle, legs: c.legs.map((i) => LEGS[i]), min: c.legs.reduce((a, i) => a + LEGS[i].min, 0), kwh_per_pax: c.kwh, kwh_per_pax_upper: c.kwh_upper, from_hub: c.from_hub, to_hub: c.to_hub, flags: c.flags });
function tripOf(o, d) { const t = DATA.trips[`${o}>${d}`]; return t ? { kind: { m: 'model', r: 'reversed', a: 'auto' }[t.k], pair_id: t.pair, km: t.km, fastest: chainOf(t.f), default: t.d ? chainOf(t.d) : null, y2026: t.y } : null; }
const OCC = DATA.occupants;

// ------------------------------------------------------------------ renderer and scenes
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shots') });
// Quality: a 3200 x 2000 laptop screen is 6.4 million pixels, so the drawing buffer is capped (about 2.4 million in
// Auto) and, if frames still run slow, Auto steps the resolution down and then turns shadows off.
const QUAL = { mode: Q.get('q') || 'auto', scale: 1, shadows: true, glow: !Q.has('noglow'), glowWanted: !Q.has('noglow'), slowT: 0, settle: 0 };
function pixelRatio() {
  if (Q.has('shots')) return 1;
  const cap = { high: 4.4e6, auto: 2.4e6, low: 1.1e6 }[QUAL.mode] || 2.4e6;
  return Math.max(.5, Math.min(window.devicePixelRatio || 1, Math.sqrt(cap / (window.innerWidth * window.innerHeight))) * QUAL.scale);
}
function applyQuality() {
  renderer.setPixelRatio(pixelRatio()); renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (composer) { composer.setPixelRatio(pixelRatio()); composer.setSize(window.innerWidth, window.innerHeight); }
  const sh = QUAL.shadows && QUAL.mode !== 'low';
  for (const S of Object.values(scenes)) if (S.sunL && 'castShadow' in S.sunL && S.wantsShadow !== false) S.sunL.castShadow = sh && !!S.hasShadow;
  for (const b of document.querySelectorAll('[data-q]')) b.classList.toggle('on', b.dataset.q === QUAL.mode);
  for (const b of document.querySelectorAll('[data-glow]')) b.classList.toggle('on', (b.dataset.glow === '1') === (QUAL.glow && QUAL.mode !== 'low'));
}
function autoQuality(rawMs) {
  if (QUAL.mode !== 'auto' || Q.has('shots') || document.hidden) return;
  if (QUAL.settle > 0) { QUAL.settle -= rawMs; return; }
  QUAL.avg = QUAL.avg === undefined ? rawMs : QUAL.avg * .95 + rawMs * .05;
  QUAL.slowT = QUAL.avg > 24 ? QUAL.slowT + rawMs : 0;              // under about 42 frames a second
  if (QUAL.slowT > 1500) {
    if (QUAL.glow) QUAL.glow = false; else if (QUAL.scale > .62) QUAL.scale *= .8; else if (QUAL.shadows) QUAL.shadows = false; else return;   // the glow is the first luxury to go
    QUAL.slowT = 0; QUAL.settle = 1200; QUAL.avg = undefined; applyQuality();
  }
}
renderer.setPixelRatio(pixelRatio());
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const env = studioEnv(renderer);
// Glow: bright things (light bars, engine plumes, the Sun, lamps) bleed a little light, as in a camera. The scene is
// drawn into a float buffer, the bright part is blurred and added back, then tone-mapped. Off in Low; Auto drops it if frames run slow.
let composer = null, rpass = null;
{ const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: +(Q.get('aa') || 4) });
  composer = new EffectComposer(renderer, rt); rpass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera()); composer.addPass(rpass);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .5, 1.05)); composer.addPass(new OutputPass()); }
function draw(scene, camera) { if (QUAL.glow && QUAL.mode !== 'low') { rpass.scene = scene; rpass.camera = camera; composer.render(); } else renderer.render(scene, camera); }
const ctx = { renderer, env };
const globe = new Globe(DATA, $('labels'));
// The five local scenes are built one per frame after the globe is on screen, and each is warmed up (shaders
// compiled, textures uploaded) so that no scene stalls the first time it appears.
const scenes = {};
let ready = false;
const BUILD = [['street', () => new StreetScene(ctx)], ['air', () => new AirScene(ctx)], ['corridor', () => new CorridorScene(ctx)], ['hub', () => new HubScene(ctx)], ['space', () => new SpaceScene(ctx)], ['cruise', () => new CruiseScene(ctx)]];
function warm(S) {
  const hidden = [], seen = new Set();
  S.scene.traverse((o) => {
    if (!o.visible) { hidden.push(o); o.visible = true; }
    for (const m of (Array.isArray(o.material) ? o.material : o.material ? [o.material] : [])) for (const k of ['map', 'emissiveMap', 'alphaMap']) { const tx = m[k]; if (tx && tx.isTexture && !seen.has(tx)) { seen.add(tx); renderer.initTexture(tx); } }
  });
  // shaders differ between drawing to the screen and drawing to the glow buffer: warm the one that will be used
  const glow = QUAL.glow && QUAL.mode !== 'low'; if (glow) renderer.setRenderTarget(composer.renderTarget1);
  renderer.compile(S.scene, S.camera);
  if (S.warmExtra) S.warmExtra(renderer);
  if (glow) renderer.setRenderTarget(null);
  for (const o of hidden) o.visible = false;
}
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
async function buildScenes() {
  const btn = $('start'), label = btn.innerHTML;
  for (let i = 0; i < BUILD.length; i++) {
    btn.disabled = true; btn.innerHTML = `Preparing the scenes… ${i + 1} of ${BUILD.length}`;
    await nextFrame();
    const [k, make] = BUILD[i], t0 = performance.now(); scenes[k] = make(); scenes[k].hasShadow = !!(scenes[k].sunL && scenes[k].sunL.castShadow);
    const t1 = performance.now(); await nextFrame(); const t2 = performance.now(); warm(scenes[k]); buildTimes[k] = [Math.round(t1 - t0), Math.round(performance.now() - t2)];
  }
  ready = true; btn.innerHTML = label; btn.disabled = !state.J; applyQuality(); QUAL.settle = 1500;
  if (pendingStart) { const s = pendingStart; pendingStart = null; s(); }
}
let pendingStart = null; const buildTimes = {};

// ------------------------------------------------------------------ journeys
function chainFor(o, d, choice) {
  if (STATIONS[d]) {
    const s = DATA.space[o]; if (!s) return null;
    return { kind: 'space', space: s, legs: s.legs.map((i) => LEGS[i]), min: s.min, vehicle: 'SP1O', y2026: null, trip: null };
  }
  const t = tripOf(o, d); if (!t) return null;
  const c = (choice === 'default' && t.default) ? t.default : t.fastest;
  return { kind: t.kind, trip: t, chain: c, legs: c.legs, min: c.min, vehicle: c.vehicle, y2026: t.y2026 || null };
}
function buildJourney(o, d, choice = 'fastest') {
  const J = chainFor(o, d, choice); if (!J) return null;
  const origin = PLACES[o], dest = PLACES[d] || STATIONS[d];
  const legs = J.legs.map((l) => realRoute({ ...l }));
  const beats = []; let t0 = 0;
  legs.forEach((l, i) => {
    const prev = legs[i - 1], next = legs[i + 1];
    const b = { leg: l, i, t0, mode: l.mode, info: {} };
    switch (l.mode) {
      case 'DOOR': if (next && next.mode === 'A') { b.scene = 'air'; b.info.door = true; } else { b.scene = 'street'; b.info.beat = 'door'; if (next && ['H', 'T', 'DEP'].includes(next.mode)) { b.info.leaveTo = next.mode; b.until = () => scenes.street.inPort(); } } break;
      case 'STREETS': case 'R': b.scene = 'street'; b.info.beat = 'drive'; if (next && ['H', 'T', 'DEP'].includes(next.mode)) { b.info.leaveTo = next.mode; b.until = () => scenes.street.inPort(); } break;
      case 'T': case 'H': {
        b.scene = 'corridor'; if (l.mode === 'H') l.label = l.label.replace('on a carrier sled at 550 km/h', 'on its own maglev at 550 km/h').replace('on the pod\'s own maglev', 'on its own maglev');
        // what the road starts from and leads to, so the scene joins its neighbours
        const pm = prev && prev.mode, nm = next && next.mode, gname = (x) => ((x && x.label.match(/at (.*?):/)) || [])[1] || 'Gate';
        b.info = { startKind: pm === 'A' ? 'pad' : pm === 'ARR' ? 'gate' : 'city', endKind: nm === 'DEP' ? 'gate' : nm === 'A' ? 'pad' : 'city', gateName: pm === 'ARR' ? gname(prev) : nm === 'DEP' ? gname(next) : '' };
        break;
      }
      case 'A': b.scene = 'air'; b.info.flip = legs.slice(0, i).some((x) => ['SP1', 'HX5', 'QSA'].includes(x.mode)); break;
      case 'DEP': case 'ARR': {
        const apron = /^Spaceplane /.test(l.label), gate = apron || /Spaceport|Platform/.test(l.label), dep = l.mode === 'DEP';   // J117: the SP-1 also flies from airports
        const fly = dep ? next : prev; const hub = HUBS[(dep ? J.chain?.from_hub : J.chain?.to_hub)] || null;
        const gateName = (l.label.match(/at (.*?):/) || [])[1] || '';
        const gateHub = DATA.hubs.find((h) => h.shown === gateName || h.name === gateName);
        b.scene = 'hub'; b.info = { hubKind: gate ? 'gate' : 'airport', dir: dep ? 'dep' : 'arr', vehicle: fly ? fly.mode : 'HX5', hubName: gateName, from: prev && prev.mode, seaPlatform: !!(gateHub && gateHub.sea_platform) };
        // Gates are runway spaceports (user, 2026-11-24): the handling minutes are the model's, the wording is the new design's
        if (apron) l.label = dep ? `Spaceplane departure at ${gateName}: airside spur to the spaceplane apron, board from the pod, taxi, runway take-off`
          : `Spaceplane arrival at ${gateName}: runway landing, taxi in, pod and cassette meet at the apron, airside spur to the terminal`;
        else if (gate) l.label = dep ? `Spaceport departure at ${gateName}: spur to the stand, board from the pod, taxi, runway take-off`
          : /Platform/.test(l.label) ? `Platform arrival at ${gateName}: runway landing, taxi in, into a waiting pod` : `Spaceport arrival at ${gateName}: runway landing, taxi in, pod and cassette meet at the stand, spur to the terminal`;
        break;
      }
      case 'QSA': case 'HX5': case 'SP1': case 'SP1O': b.scene = 'globe'; b.cruise = l.mode === 'SP1O' ? [.3, .62] : [.2, .52]; break;   // part of the flight is shown from alongside the aircraft
      case 'DOCK': b.scene = 'space'; b.info = { kind: 'dock-station', stationName: dest.name }; break;
      default: b.scene = 'globe';
    }
    b.secs = MODE[l.mode]?.secs || 10;
    beats.push(b); t0 += l.min;
  });
  if (STATIONS[d]) beats.push({ leg: { mode: 'INSIDE', label: `Down the end-wall lift to Harbour Town: inside ${dest.name}, the land closes overhead`, min: 0, km: 0, pod_kwh: 0, seat_kwh: 0, from: null, to: null }, i: legs.length, t0, mode: 'INSIDE', scene: 'space', info: { kind: 'inside-meridian', stationName: dest.name }, secs: 20 });
  const lastHop = !STATIONS[d] && legs[legs.length - 1].mode === 'A';
  if (lastHop) beats.push({ leg: { mode: 'ARRIVE', label: `Road mode from the garden pad to the door, ${dest.name}`, min: 0, km: 0, pod_kwh: 0, seat_kwh: 0, from: [dest.lat, dest.lon], to: [dest.lat, dest.lon] }, i: legs.length, t0, mode: 'ARRIVE', scene: 'air', info: { homeArrive: true }, secs: 9 });
  else if (!STATIONS[d]) beats.push({ leg: { mode: 'ARRIVE', label: `Road mode through the city to the kerb at the door, ${dest.name}`, min: 0, km: 0, pod_kwh: 0, seat_kwh: 0, from: [dest.lat, dest.lon], to: [dest.lat, dest.lon] }, i: legs.length, t0, mode: 'ARRIVE', scene: 'street', info: { beat: 'arrive', destName: dest.name }, secs: 30, until: () => scenes.street.isParked() });
  // city streets after the flight are the drive in from the highway; a street beat that follows another carries straight on
  { const fi = beats.findIndex((b) => ['SP1', 'HX5', 'QSA'].includes(b.mode)); const ni = beats.findIndex((b) => b.scene !== 'street' && b.scene !== 'air'); beats.forEach((b, i) => { if (b.scene === 'street') { b.info.inbound = (fi >= 0 && i > fi) || (ni >= 0 && i > ni); b.info.continuing = i > 0 && beats[i - 1].scene === 'street'; } }); }
  // departure at 08:00 local solar time, 15 March 2075
  const startUTC = Date.UTC(2075, 2, 15, 8, 0) - origin.lon / 15 * 3600e3;
  // a space trip is timed to a station pass: one crosses any meridian of the equator every 17 minutes
  const spb = beats.find((b) => b.mode === 'SP1O');
  if (spb) { const s = J.space; spb.leg.to = globe.alignStation(d, s.gate_lat, s.gate_lon, startUTC + spb.t0 * 6e4, startUTC + (spb.t0 + spb.leg.min) * 6e4); spb.leg.label = spb.leg.label.replace('to the station', `to ${dest.name}`); }
  const legSum = legs.reduce((a, l) => a + l.min, 0);
  return { o, d, origin, dest, choice, legs, beats, total: legSum, J, startUTC, space: !!STATIONS[d] };
}

// ------------------------------------------------------------------ the real map
// Every ground leg is routed on the real road network (tools/road_network.py: Natural Earth roads, real tunnels and
// bridges, a cross-country guideway only where the road map has a gap) and drawn along that route on the globe. The
// land check (tools/land_routes.py) is the fallback for a leg the road router has not seen.
const ROUTE = new Map();
{ const k = (p) => `${(+p[0]).toFixed(2)},${(+p[1]).toFixed(2)}`;
  for (const v of [...Object.values(ROADROUTES.legs), ...Object.values(LANDROUTES.legs)]) { if (v.path && ROUTE.has(`${k(v.path[0])}>${k(v.path[v.path.length - 1])}`)) continue; if (!v.path) { if (v.status) ROUTE.set(v.label, v); continue; } const a = v.path[0], b = v.path[v.path.length - 1];
    ROUTE.set(`${k(a)}>${k(b)}`, { ...v, path: v.path }); ROUTE.set(`${k(b)}>${k(a)}`, { ...v, path: [...v.path].reverse() }); }
  ROUTE.key = k; }
function realRoute(l) {
  if (!['H', 'T', 'R'].includes(l.mode) || !l.from || !l.to) return l;
  const r = ROUTE.get(`${ROUTE.key(l.from)}>${ROUTE.key(l.to)}`) || ROUTE.get(l.label);
  if (!r) return l;
  const out = { ...l, landStatus: r.status, roadKm: r.road_km, newKm: r.cross_km };
  if (r.path) out.path = r.path;
  const tun = (r.links || []).map((s) => s.replace(/ \(.*\)$/, ''));
  if (tun.length) out.label = `${l.label} · via the ${tun.join(' and the ')}`;
  if (r.status === 'causeway') out.label = `${out.label} · the Gate stands at sea: a causeway to the coast (2075 proposal)`;
  if (r.status === 'no_land_link' || r.status === 'no_land') out.label = `${l.label} · OPEN POINT: no bridge or tunnel crosses this strait today`;
  return out;
}

// ------------------------------------------------------------------ emergencies
// An emergency plays like a journey: the alarm, the pod's hop to the patient, the care and pick-up at the house, the hop to
// hospital and the handover. Times: the pod's hops are the timing model's air-hop rule; the other steps are tagged in the data.
const EMS = EMDATA.scenarios;
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function buildEmergency(sc) {
  const origin = { name: sc.place.name, lat: sc.place.lat, lon: sc.place.lon }, dest = { name: sc.hospital.name, lat: sc.hospital.lat, lon: sc.hospital.lon };
  const at = [origin.lat, origin.lon], ht = [dest.lat, dest.lon], S = sc.steps, sos = S.filter((s) => s.mode === 'SOS'), hops = S.filter((s) => s.mode === 'A');
  const care = S.find((s) => s.mode === 'CARE'), hand = S.find((s) => s.mode === 'HAND');
  const k0 = hops[0].km / 111, dir = Math.atan2(ht[0] - at[0], ht[1] - at[1]) + 2.2, from0 = [at[0] + k0 * Math.sin(dir), at[1] + k0 * Math.cos(dir) / Math.cos(at[0] * Math.PI / 180)];
  const legs = [
    { mode: 'SOS', label: `${sc.person}: ${sc.condition}, ${sc.place.where}`, min: sos.reduce((a, s) => a + s.min, 0), km: 0, pod_kwh: 0, seat_kwh: 0, from: at, to: at },
    { ...hops[0], seat_kwh: 0, from: from0, to: at },
    { ...care, seat_kwh: 0, from: at, to: at },
    { ...hops[1], seat_kwh: 0, from: at, to: ht },
    { ...hand, seat_kwh: 0, from: ht, to: ht },
  ];
  const parts = care.label.split('; '), kinds = ['SOS', 'IN', 'CARE', 'OUT', 'HAND'];
  const lines = [sos.map((s) => s.label), [hops[0].label], [cap1(parts[1] || parts[0]), cap1(parts[2] || parts[1] || parts[0])], [hops[1].label], [hand.label]];
  const sign = [sc.place.name, `${sc.person} · ${sc.place.where}`];
  let t0 = 0; const beats = legs.map((l, i) => { const b = { leg: l, i, t0, mode: l.mode, scene: 'air', info: { em: { kind: kinds[i], sc, lines: lines[i] }, flip: kinds[i] === 'IN', sign }, secs: l.mode === 'A' ? 24 : MODE[l.mode].secs }; t0 += l.min; return b; });
  const y = sc.y2026, order = y.parts.map((_, i) => 'p' + i);
  const y2026 = { min: y.min, estimate: y.estimate, route: y.route, who: 'patient', parts: Object.fromEntries(y.parts.map((p, i) => ['p' + i, p[1]])), order, names: Object.fromEntries(y.parts.map((p, i) => ['p' + i, p[0]])), note: y.note };
  const startUTC = Date.UTC(2075, 2, 15, 14, 20) - origin.lon / 15 * 3600e3;
  return { o: 'em', d: 'em', origin, dest, choice: 'fastest', legs, beats, total: t0, J: { kind: 'emergency', y2026, chain: { kwh_per_pax: sc.pod_kwh } }, startUTC, space: false, emergency: sc };
}
function startEmergency(id) {
  const pool = EMS.filter((s) => s.id !== state.lastEm), sc = EMS.find((s) => s.id === id) || pool[Math.floor(Math.random() * pool.length)];
  state.lastEm = sc.id; state.J = buildEmergency(sc); document.body.classList.add('emergency');
  globe.setTime(new Date(state.J.startUTC)); globe.drawRoute(state.J.legs); startJourney();
}

// ------------------------------------------------------------------ UI: planner
const state = { o: 'london', d: 'sydney', choice: 'fastest', J: null, playing: false, speed: 1, bi: 0, bt: 0, mode: 'plan', ended: false };
{ const byRegion = (sel) => { for (const reg of REGIONS) { const g = document.createElement('optgroup'); g.label = reg; for (const p of DATA.places.filter((q) => q.region === reg).sort((a, b) => a.name.localeCompare(b.name))) g.appendChild(new Option(p.name + (p.rural ? ' · rural' : ''), p.id)); sel.appendChild(g); } };
  byRegion($('origin')); byRegion($('dest'));
  const g3 = document.createElement('optgroup'); g3.label = 'Stations in orbit'; for (const s of Object.values(STATIONS)) g3.appendChild(new Option(`${s.name} · ${s.sub}`, s.id)); $('dest').appendChild(g3); }
const FEATURED = [['csorvas', 'singapore'], ['london', 'sydney'], ['paris', 'tokyo'], ['zermatt', 'ollantaytambo'], ['new_york', 'daedalus'], ['nairobi', 'apollo']];
for (const [o, d] of FEATURED) {
  const b = document.createElement('button'); b.className = 'chip'; const dn = (PLACES[d] || STATIONS[d]).name;
  b.innerHTML = `${PLACES[o] ? PLACES[o].name : o} <span>→</span> ${dn}`; if (STATIONS[d]) b.classList.add('space');
  b.onclick = () => { state.o = o; state.d = d; plan(); showView('journey'); };
  $('featured').appendChild(b);
}
$('origin').onchange = () => { state.o = $('origin').value; plan(); };
$('dest').onchange = () => { state.d = $('dest').value; plan(); };
$('swap').onclick = () => { if (STATIONS[state.d]) return; [state.o, state.d] = [state.d, state.o]; plan(); };
for (const b of document.querySelectorAll('[data-choice]')) b.onclick = () => { state.choice = b.dataset.choice; plan(); };
$('start').onclick = () => startJourney();
// the tablet: the dock switches the app views; the status-bar clock shows the time of day in 2075
document.body.dataset.view = 'journey';
const showView = (v) => { document.body.dataset.view = v; for (const s of document.querySelectorAll('.tb-view')) s.classList.toggle('on', s.dataset.view === v); for (const b of document.querySelectorAll('.tb-dock button')) b.classList.toggle('on', b.dataset.go === v); };
for (const b of document.querySelectorAll('.tb-dock button')) b.onclick = () => showView(b.dataset.go);
// the airport network: the globe layer and the figures
globe.setAirports(AIRPORTS.airports);
for (const b of document.querySelectorAll('[data-air]')) b.onclick = () => { const on = b.dataset.air === '1'; globe.setAirportsVisible(on); for (const x of document.querySelectorAll('[data-air]')) x.classList.toggle('on', x === b); };
{ const N = AIRPORTS, A = N.airports, cv = N.coverage_curve, c0 = N.coverage_today, k = N.kept_by_size, pct = (x) => x > .995 && x < 1 ? `${(x * 100).toFixed(2)}%` : `${Math.round(x * 1000) / 10}%`;
  const added = A.filter((a) => a.size === 'new'), gained = added.reduce((s, a) => s + (a.pop_added || 0), 0);
  $('netStats').innerHTML = `<div><b>${fmtInt(A.length)}</b><span>airports, each with hypersonic and spaceplane stands: ${fmtInt(N.kept)} of today's kept (${fmtInt(k.large)} large, ${fmtInt(k.medium)} medium, ${fmtInt(k.small)} small) and ${fmtInt(N.new)} new</span></div>
    <div><b>${pct(cv['60'])}</b><span>of the people in the listed towns within an hour of one (${pct(c0['60'])} with today's airports alone)</span></div>
    <div><b>${pct(cv['30'])}</b><span>within 30 min · ${pct(cv['45'])} within 45 min</span></div><div><b>${N.mean_access_min} min</b><span>average door to airport (${N.mean_access_today_min} min today)</span></div>
    <div><b>${fmtInt(N.new)} new</b><span>${added.length ? `first: near ${added.slice(0, 3).map((a) => a.town).join(', ')} · ${(gained / 1e6).toFixed(1)} million people brought within an hour` : 'none needed'}</span></div><div><b>${fmtInt(A.filter((a) => a.model_hub).length)}</b><span>of them are hubs in the timing model already</span></div>`; }
{ const tick = () => { const d = new Date(); $('tbClock').textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} 2075`; }; tick(); setInterval(tick, 15000); }
$('sos').onclick = () => startEmergency();
for (const s of EMS) { const b = document.createElement('button'); b.innerHTML = `<span>${s.title}<small>${s.place.name.replace(/, .*/, '')} → ${s.hospital.name}</small></span><b>${Math.round(s.total_min)} min<small>2026: ${s.y2026.estimate ? '≈ ' : ''}${fmtHM(s.y2026.min)}</small></b>`; b.title = `${s.person}: ${s.condition}. 2026: ${s.y2026.estimate ? 'about ' : ''}${fmtHM(s.y2026.min)}`; b.onclick = () => startEmergency(s.id); $('sosList').appendChild(b); }
// click a place on the globe: first the start, then the destination, and so on; a station is always a destination
$('labels').addEventListener('click', (e) => {
  const id = e.target?.dataset?.id; if (!id || state.mode !== 'plan' || !(PLACES[id] || STATIONS[id])) return;
  if (STATIONS[id] || state.pickNext === 'd') { if (id !== state.o) { state.d = id; state.pickNext = 'o'; } } else { if (id === state.d) state.d = state.o; state.o = id; state.pickNext = 'd'; }
  plan();
});

// our own step icons (24 x 24, drawn as strokes)
const ICONS = {
  door: '<path d="M4 11l8-6 8 6v8H4z"/><path d="M10 19v-5h4v5"/>',
  road: '<path d="M8 3L5 21M16 3l3 18M12 5v3M12 11v3M12 17v3"/>',
  air: '<circle cx="6" cy="7" r="3"/><circle cx="18" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 12h6M12 10v4"/>',
  hs: '<path d="M2 18h20M2 6h20M4 12h11M12 9l3 3-3 3"/>',
  dep: '<path d="M3 20h18M4 15l4 1 11-6c1.5-.8 2.6.4 1.4 1.5L11 18l-5 .5z"/>',
  arr: '<path d="M3 20h18M20 15l-4 1L5 10c-1.5-.8-2.6.4-1.4 1.5L13 18l5 .5z"/>',
  flight: '<path d="M12 2l2.4 8.5L21 17l-6.5-1.5L13.5 21h-3l-1-5.5L3 17l6.6-6.5z"/>',
  space: '<path d="M12 7l1.7 5.6 4.5 4.3-4.5-1-.7 3.6h-2l-.7-3.6-4.5 1 4.5-4.3z"/><path d="M4 6a11 11 0 0 1 16 0"/>',
  dock: '<path d="M5 7.5C5 5 19 5 19 7.5v9C19 19 5 19 5 16.5z"/><path d="M5 7.5C5 10 19 10 19 7.5M12 10v9"/>',
  town: '<path d="M3 20h18M7 20v-5M4.5 15a2.5 3.5 0 1 1 5 0zM12 20v-7l4-3 4 3v7"/>',
  sos: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5 12h3l1.5-3 2 6 1.5-3h4"/>',
  care: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  hosp: '<path d="M4 20V8l8-4 8 4v12M4 20h16M10 20v-4h4v4M12 8v5M9.5 10.5h5"/>',
};
const ICON_OF = { SOS: 'sos', CARE: 'care', HAND: 'hosp', DOOR: 'door', ARRIVE: 'door', STREETS: 'road', R: 'road', T: 'road', A: 'air', H: 'hs', DEP: 'dep', ARR: 'arr', QSA: 'flight', HX5: 'flight', SP1: 'space', SP1O: 'space', DOCK: 'dock', INSIDE: 'town' };
const icon = (mode) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[ICON_OF[mode] || 'road']}</svg>`;
const stepName = (b) => (b.mode === 'ARRIVE' ? 'To the door' : (MODE[b.mode] || {}).short || 'Step');
// The trip as a timeline, like a city journey planner: the clock time at each step (local solar time at the start),
// a line in the mode's colour, what happens, how long it takes, and the real route (km by road, tunnels and bridges).
function itinerary(J) {
  const t0 = J.startUTC, lon = J.origin.lon ?? 0, hm = (min) => localSolar(t0 + min * 6e4, lon);
  let t = 0, h = '';
  for (const l of J.legs) {
    const m = MODE[l.mode] || { color: '#8aa0b6', name: l.mode }, via = (l.label.match(/ · via the (.*?)(?: · |$)/) || [])[1];
    const km = l.roadKm ? `${fmtInt(l.roadKm)} km by road${l.newKm > 20 ? ` (${fmtInt(l.newKm)} km of new guideway)` : ''}` : l.km > 0 ? `${fmtInt(l.km)} km` : '';
    const what = { DOOR: 'Doors shut, bags in the cassette', STREETS: 'City streets', R: 'City streets', A: 'Pod air hop', H: `High-speed road · ${SPD.hs_kmh} km/h`, T: `Grid trunk · ${SPD.trunk_kmh} km/h`, DEP: 'Board and taxi out', ARR: 'Taxi in, into the pod', HX5: 'HX-5 hypersonic', QSA: 'QSA supersonic', SP1: 'SP-1 spaceplane', SP1O: 'SP-1/O to the station', DOCK: 'Dock at the station' }[l.mode] || m.name;
    const landKm = (l.mode === 'HX5' || l.mode === 'SP1') && (l.label.match(/([\d,]+) km over land subsonic/) || [])[1];   // the model's figure
    const hx = l.mode === 'HX5' ? (l.flight && l.flight.routing === 'sea' ? 'Mach 5 over sea' : 'Mach 5') + (landKm ? ` · ${landKm} km over land, subsonic` : '')
      : l.mode === 'SP1' && landKm ? `rockets over the sea only · ${landKm} km over land, subsonic`
      : l.mode === 'QSA' ? 'Mach 1.15 over land, no boom reaches the ground · Mach 1.7 over sea' : '';
    const air = ['HX5', 'QSA', 'SP1'].includes(l.mode) ? 'take-off to landing' : '';   // boarding and taxi are the steps either side
    h += `<div class="it" style="--c:${m.color}"><span class="tm">${hm(t)}</span><i></i><div><b>${what}</b><em>${fmtHM(l.min)}</em><span>${[km, air, hx, via ? `via the ${via}` : ''].filter(Boolean).join(' · ')}</span></div></div>`;
    t += l.min;
  }
  return `<div class="itin">${h}<div class="it end"><span class="tm">${hm(t)}</span><i></i><div><b>Arrive · ${J.dest.name}</b></div></div></div>`;
}
// the journey as one horizontal line: a block for each step, wider for the long ones, with the clock time it starts
function ribbon(J) {
  const t0 = J.startUTC, lon = J.origin.lon ?? 0, hm = (min) => localSolar(t0 + min * 6e4, lon);
  const NAME = { DOOR: 'Door', STREETS: 'Streets', R: 'Streets', A: 'Air hop', H: 'High-speed road', T: 'Grid trunk', DEP: 'Board, taxi out', ARR: 'Taxi in, to pod', HX5: 'HX-5 hypersonic', QSA: 'QSA supersonic', SP1: 'SP-1 spaceplane', SP1O: 'SP-1/O to orbit', DOCK: 'Dock' };
  const dur = (m) => m < 59.5 ? `${Math.max(1, Math.round(m))} min` : fmtHM(m);
  let t = 0, h = '';
  J.legs.forEach((l, i) => {
    const m = MODE[l.mode] || { color: '#8aa0b6' }, km = l.roadKm ? `${fmtInt(l.roadKm)} km` : l.km > 0 ? `${fmtInt(l.km)} km` : '';
    h += `<button class="rb-seg" data-leg="${i}" style="--c:${m.color};flex-grow:${clamp(Math.sqrt(Math.max(l.min, 1)) / 2.2, 1.3, 3).toFixed(2)}" title="${l.label.replace(/"/g, '&quot;')} · ${fmtHM(l.min)}. Click to play from this step."><span class="tm">${hm(t)}</span><i></i><b>${NAME[l.mode] || m.short || l.mode}</b><em>${dur(l.min)}${km ? ` · ${km}` : ''}</em></button>`;
    t += l.min;
  });
  return `<div class="rb-line">${h}<div class="rb-end"><span class="tm">${hm(t)}</span><i></i><b>${J.dest.name.replace(/, Hungary/, '')}</b><em>arrive</em></div></div>`;
}
function legChips(legs) {
  return legs.map((l) => { const m = MODE[l.mode] || {}; return `<span class="lc" style="--c:${m.color}" title="${l.label} · ${fmtHM(l.min)}">${m.short}</span>`; }).join('');
}
function energyOf(J) {
  if (J.space) { const s = J.J.space; return { pax: s.kwh, note: 'Earth part only: the flight to orbit is not in the timing model' }; }
  return { pax: J.J.chain.kwh_per_pax, upper: J.J.chain.kwh_per_pax_upper, note: '' };
}
function plan() {
  if ($('origin').value !== state.o) $('origin').value = state.o; if ($('dest').value !== state.d) $('dest').value = state.d;
  globe.setSelected(state.o, state.d);
  if (state.o === state.d) { $('summary').innerHTML = '<p class="muted">Pick two different places.</p>'; $('start').disabled = true; return; }
  const J = buildJourney(state.o, state.d, state.choice); state.J = J;
  for (const b of document.querySelectorAll('[data-choice]')) b.classList.toggle('on', b.dataset.choice === state.choice);
  const tr = tripOf(state.o, state.d);
  $('choiceRow').style.display = tr && tr.default ? 'flex' : 'none';
  if (!J) { $('summary').innerHTML = STATIONS[state.d] ? '<p class="muted">The timing model finds no Gate within reach of this start, so there is no trip to a station from here. Try another start.</p>' : '<p class="muted">The timing model finds no chain for this pair: the two places are too close for a long-haul flight and have no ground link or shared airport in the model. Try another pair.</p>'; $('start').disabled = true; globe.clearRoute(); return; }
  $('start').disabled = !ready;
  const e = energyOf(J), y = J.J.y2026;
  const sv = J.space && J.J.space, kindTag = J.space ? `<span class="tag gold">One spaceplane flight from ${sv.gate_name}, no change of aircraft: ${sv.straight_up ? 'straight up to the ring, as a station comes over' : `${fmtInt(sv.arc_km)} km of hypersonic cruise to the equator at about Mach 8, then the climb to the ring`} · Earth legs from the timing model · the flight up is this game's proposal</span>`
    : J.J.kind === 'model' ? `<span class="tag">Timing-model pair ${J.J.trip.pair_id}</span>` : J.J.kind === 'reversed' ? `<span class="tag">Model pair ${J.J.trip.pair_id}, reversed</span>` : `<span class="tag warn">Auto-routed by the model's rules · launch corridors not checked</span>`;
  const estTag = y && y.estimate ? '<span class="tag">2026 time is an estimate, fitted to the 12 sourced trips</span>' : '';
  const alt = tr && tr.default ? (state.choice === 'fastest' ? `Hive default (energy rule): ${fmtHM(tr.default.min)} by ${MODE[tr.default.vehicle]?.short || tr.default.vehicle}` : `Fastest: ${fmtHM(tr.fastest.min)} by ${MODE[tr.fastest.vehicle]?.short || tr.fastest.vehicle}`) : '';
  const y26 = y ? `<div class="cmp"><div><b>${y.estimate ? '≈ ' : ''}${fmtHM(y.min)}</b><span>2026 · ${y.vehicles} ${y.vehicles === 1 ? 'vehicle' : 'vehicles'} · ${y.security} security ${y.security === 1 ? 'check' : 'checks'}${y.opposite ? ' · (sourced the other way)' : ''}${y.estimate ? ' · estimate' : ''}</span></div><div><b class="cy">${(y.min / J.total).toFixed(1)}×</b><span>faster in 2075</span></div></div>`
    : J.space ? `<div class="cmp"><div><b>—</b><span>2026: no public passenger service to an orbital station</span></div></div>` : '';
  $('summary').innerHTML = `
    <div class="total"><span class="big">${fmtHM(J.total)}</span><span class="lbl">door to door, 2075</span></div>
    <div class="chips">${legChips(J.legs)}</div>
    ${y26}
    ${alt ? `<div class="kv sub alt"><span>${alt}</span></div>` : ''}`;
  $('routebar').innerHTML = `
    <div class="rb-head"><span class="cap">Step by step</span><span class="rb-note">clock times at ${J.origin.name.replace(/, Hungary| \(.*\)/, '')}, local solar time</span>
      <span class="rb-kv" title="${e.upper ? `Upper bound (the seat's share of a full flight): ${fmtKwh(e.upper)}. ` : ''}${e.note || ''}">Energy per passenger <b>${fmtKwh(e.pax)}</b></span>
      <span class="tags">${kindTag}${estTag}${(J.J.chain?.flags || []).map((f) => `<span class="tag warn">${f}</span>`).join('')}</span></div>
    ${ribbon(J)}`;
  for (const s of $('routebar').querySelectorAll('.rb-seg')) { s.onmouseenter = () => globe.highlightLeg(+s.dataset.leg); s.onmouseleave = () => globe.highlightLeg(-1); s.onclick = () => { startJourney(); const go = () => { if (state.mode === 'play' && state.J) { jump(Math.min(+s.dataset.leg, state.J.beats.length - 1)); state.playing = true; } }; if (ready) go(); }; }
  globe.setTime(new Date(J.startUTC)); globe.drawRoute(J.legs); globe.frameRoute(J.legs);
  { const ids = J.space ? [J.J.space.gate] : J.J.chain && J.J.chain.from_hub ? [J.J.chain.from_hub, J.J.chain.to_hub] : [];   // the journey's airports, named on the globe
    globe.setRouteAirports(ids.map((id) => HUBS[id]).filter(Boolean).map((h) => ({ name: h.shown || h.name, lat: h.lat, lon: h.lon }))); }
}

// ------------------------------------------------------------------ playback
function startJourney() {
  if (!state.J) return;
  if (!ready) { pendingStart = startJourney; return; }
  QUAL.settle = 1200; QUAL.slowT = 0;
  state.mode = 'play'; state.playing = true; state.bi = 0; state.bt = 0; state.ended = false; state.lastBeat = -9;
  document.body.classList.add('playing'); document.body.classList.remove('ended');
  buildTimeline(); enterBeat(0);
  document.body.classList.remove('clean', 'help'); inset = true; document.body.classList.add('hint'); clearTimeout(HUDS.hintT); HUDS.hintT = setTimeout(() => document.body.classList.remove('hint'), 9000);
}
function exitJourney() { lookReset(); document.body.classList.remove('clean', 'help', 'hint', 'emergency'); state.cruising = false; state.mode = 'plan'; state.playing = false; document.body.classList.remove('playing', 'ended'); activeScene = 'globe'; plan(); }
const setSpeed = (s) => { state.speed = s; for (const x of document.querySelectorAll('[data-speed]')) x.classList.toggle('on', +x.dataset.speed === s); };
const toggleClean = () => { inset = !document.body.classList.toggle('clean'); document.body.classList.remove('hint'); };
const toggleHelp = (on) => document.body.classList.toggle('help', on);
$('cleanBtn').onclick = toggleClean; $('showUi').onclick = toggleClean; $('helpBtn').onclick = () => toggleHelp(); $('helpClose').onclick = () => toggleHelp(false);
$('exit').onclick = exitJourney; $('viewBtn').onclick = () => lookReset(); $('again').onclick = () => startJourney(); $('newtrip').onclick = exitJourney;
$('play').onclick = () => { if (state.ended) { startJourney(); return; } state.playing = !state.playing; };
$('prev').onclick = () => jump(Math.max(0, state.bi - (state.bt < 1.5 ? 1 : 0)));
$('next').onclick = () => jump(Math.min(state.J.beats.length - 1, state.bi + 1));
for (const b of document.querySelectorAll('[data-speed]')) b.onclick = () => setSpeed(+b.dataset.speed);
function jump(i) { state.bi = i; state.bt = 0; state.ended = false; document.body.classList.remove('ended'); enterBeat(i); }
let activeScene = 'globe';
// Seams (test hook): every change of scene in a played journey, with the speed on each side and, when the city drive
// hands over to the road, the trunk or the airport, whether the pod really was inside the port
const SEAMS = [];
function enterBeat(i) {
  const J = state.J, b = J.beats[i], follows = state.lastBeat === i - 1 && activeScene === b.scene && b.scene !== 'hub' && !b.info.em;
  if (!follows && state.lastBeat === i - 1 && i > 0 && SEAMS.length < 5000) { const a = J.beats[i - 1]; const s = { trip: `${state.o}>${state.d}`, from: `${a.mode}/${a.scene}`, to: `${b.mode}/${b.scene}`, vEnd: state.lastSpeed ?? null, inPort: a.info && a.info.leaveTo ? scenes.street.inPort() : null }; SEAMS.push(s); state.seamOpen = s; } if (!follows) fadeIn(); activeScene = b.scene; state.lastBeat = i; state.hold = 0; state.cruising = false; HUDS.beat = -1;   // two Gate beats in a row are two aircraft: a cut
  if (b.scene === 'globe') {
    globe.drawRoute(J.legs);
  } else if (b.scene === 'street') scenes.street.enter(b.leg, { ...b.info, continuing: b.info.continuing && follows, follows, originName: J.origin.name });
  else if (b.scene === 'air' && b.info.em) { scenes.air.sprintKmh = EMDATA.sprint_kmh || 450; scenes.air.setEmergency(b.info.em); scenes.air.enter(b.leg, { flip: !!b.info.flip, signLines: b.info.sign }); }
  else if (b.scene === 'air') {
    scenes.air.setEmergency(null);
    const hop = b.mode === 'DOOR' ? J.beats[i + 1] : b.mode === 'ARRIVE' ? J.beats[i - 1] : b;
    if (!follows || scenes.air.leg !== hop.leg) scenes.air.enter(hop.leg, { flip: !!hop.info.flip, name: hop.info.flip ? J.dest.name : J.origin.name, arriving: !!hop.info.flip });
  }
  else if (b.scene === 'corridor') scenes.corridor.enter(b.leg, b.info);
  else if (b.scene === 'hub') scenes.hub.enter(b.leg, b.info);
  else if (b.scene === 'space') scenes.space.enter(b.leg, b.info);
  updateTimeline();
}
function beatSecs(b) { return b.secs / state.speed; }
// a short fade from black softens each change of scene
function fadeIn(camOnly) { if (camOnly) TRACE.camCut = true; else TRACE.cut = true; const f = $('fade'); f.style.transition = 'none'; f.style.opacity = '1'; requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity .45s ease'; f.style.opacity = '0'; })); }

// ------------------------------------------------------------------ timeline and HUD
function buildTimeline() {
  const J = state.J, tl = $('tl'); tl.innerHTML = '';
  const W = J.beats.map((b) => Math.max(b.leg.min, 0)), tot = W.reduce((a, b) => a + b, 0) || 1;
  J.beats.forEach((b, i) => {
    const m = MODE[b.mode] || { color: '#e8eef5', short: 'Door' };
    const el = document.createElement('button'); el.className = 'seg'; el.style.setProperty('--c', m.color);
    el.style.flex = `${Math.max(W[i] / tot, .052)} 1 0`; el.title = `${b.leg.label} · ${fmtHM(b.leg.min)}`;
    el.innerHTML = `<i></i><span class="ic">${icon(b.mode)}</span><span class="nm">${b.mode === 'ARRIVE' ? 'Door' : m.short}</span><span class="du">${b.leg.min > 0 ? fmtHM(b.leg.min) : ''}</span>`; if (b.mode === 'INSIDE') el.style.flex = '.06 1 0';
    el.onclick = () => jump(i); tl.appendChild(el);
  });
  const J26 = J.J.y2026;
  $('cmp26').style.display = J26 ? '' : 'none';
  if (J26) {
    const parts = J26.parts, order = J26.order || ['access', 'preflight', 'flights', 'connections', 'arrival', 'transfer'];
    const names = J26.names || { access: 'getting to the airport', preflight: 'check-in, security, boarding', flights: 'in the air', connections: 'waiting for a connection', arrival: 'landing, immigration, bags', transfer: 'to the door' };
    $('bar26').innerHTML = order.map((k, i) => `<i class="p26 ${J26.order ? 'e' + i : k}" style="flex:${parts[k]} 1 0" title="${names[k]} · ${fmtHM(parts[k])}"></i>`).join('');
    $('tot26').textContent = (J26.estimate ? '≈ ' : '') + fmtHM(J26.min); state.names26 = names; state.order26 = order;
  }
  $('tot75').textContent = fmtHM(J.total); $('totTop').textContent = fmtHM(J.total);
  { let e = 0; const occ = J.emergency ? 1 : OCC; for (const b of J.beats) { b.e0 = e; b.pax = ['SP1O', 'DOCK', 'INSIDE', 'ARRIVE'].includes(b.mode) ? 0 : (b.leg.pod_kwh || 0) / occ + (b.leg.seat_kwh || 0); e += b.pax; } }
  $('trip').textContent = J.emergency ? `Emergency · ${J.emergency.title} · ${J.origin.name} → ${J.dest.name}` : `${J.origin.name} → ${J.dest.name}`;
  setText($('cmpCap'), J.emergency ? 'Same emergency, 2026' : 'Same trip, same moment');
  setText($('capEta'), J.emergency ? 'Treatment in' : 'Arrives in'); setText($('capEn'), J.emergency ? 'Energy · the pod' : 'Energy · per passenger'); setText($('endCap'), J.emergency ? 'Patient in treatment' : 'Journey complete');
  if (J.emergency) { setText($('vWho'), J.emergency.person); ECG.t = 0; ECG.J = null; }
}
function updateTimeline() {
  const segs = $('tl').children; for (let i = 0; i < segs.length; i++) { segs[i].classList.toggle('on', i === state.bi); segs[i].classList.toggle('done', i < state.bi); }
}
function simMinutes() {
  const J = state.J, b = J.beats[state.bi]; if (!b) return J.total;
  return b.t0 + clamp(state.bt / beatSecs(b), 0, 1) * b.leg.min;
}
function localSolar(utcMs, lon) { const d = new Date(utcMs + lon / 15 * 3600e3); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; }
function dayFactor(utcMs, lat, lon) { const s = sunDir(utcMs); return clamp((ll2v(lat, lon).dot(s) + .08) / .3, 0, 1); }
const _sd = V3(); function sunDir(utcMs) { globe.setTime(new Date(utcMs)); return globe.sun.clone(); }

const HUDS = { t: 0, beat: -1 };
const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const GAUGE = { v: -1, max: 0 };
{ let s = ''; for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 - i / 8), c = Math.cos(a), n = Math.sin(a), r0 = i % 2 ? 71 : 68; s += `<line x1="${(100 + c * r0).toFixed(1)}" y1="${(100 - n * r0).toFixed(1)}" x2="${(100 + c * 75).toFixed(1)}" y2="${(100 - n * 75).toFixed(1)}"/>`; } $('gTicks').innerHTML = s; }
const fmtAlt = (m) => m >= 99500 ? [fmtInt(m / 1000), 'km'] : m >= 1000 ? [(m / 1000).toLocaleString('en-GB', { maximumFractionDigits: 1 }), 'km'] : [fmtInt(m), 'm'];
function hud(dt) {
  const J = state.J, b = J.beats[state.bi], l = b.leg, m = MODE[b.mode] || { name: 'Arrival', color: '#FFB347', short: 'Door' };
  const p = clamp(state.bt / beatSecs(b), 0, 1), t = simMinutes();
  setText($('clk'), fmtClock(t)); if (J.emergency) vitals(b, p, dt);
  if (HUDS.seg !== $('tl').children[state.bi]) { if (HUDS.seg) HUDS.seg.style.setProperty('--p', '0'); HUDS.seg = $('tl').children[state.bi]; }
  if (HUDS.seg) HUDS.seg.style.setProperty('--p', p.toFixed(2));
  $('tripFill').style.width = `${(clamp(t / J.total, 0, 1) * 100).toFixed(1)}%`;
  if (J.J.y2026) { $('mark26').style.left = `${(clamp(t / J.J.y2026.min, 0, 1) * 100).toFixed(1)}%`; $('mark75').style.left = `${(t / J.total * 100).toFixed(1)}%`; }
  HUDS.t -= dt; if (HUDS.t > 0 && HUDS.beat === state.bi) return; HUDS.t = .1;
  const newBeat = HUDS.beat !== state.bi; HUDS.beat = state.bi;
  const comp = b.leg.min > 0 ? b.leg.min * 60 / beatSecs(b) : 0;
  setText($('comp'), comp > 0 ? `time ×${fmtInt(comp)}` : 'real time');
  const utc = J.startUTC + t * 60e3, left = Math.max(0, J.total - t);
  setText($('eta'), left > .5 ? `${J.emergency ? 'treatment in' : 'arrives in'} ${fmtHM(left)}` : J.emergency ? 'in treatment' : 'arrived');
  const locHtml = `${J.origin.name.replace(' village, Hungary', '')} <b>${localSolar(utc, J.origin.lon)}</b>` + (J.dest.lat !== undefined ? ` · ${J.dest.name} <b>${localSolar(utc, J.dest.lon)}</b>` : '') + '<small>local solar time</small>';
  if (HUDS.loc !== locHtml) { HUDS.loc = locHtml; $('loc').innerHTML = locHtml; }
  // ---- the "now" card: what is happening, in plain words, and what comes next
  const tel = telemetry(b, p); state.lastSpeed = tel.speed; if (state.seamOpen) { state.seamOpen.vStart = tel.speed; state.seamOpen = null; }
  if (newBeat) {
    $('legcard').style.setProperty('--c', m.color); $('dock').style.setProperty('--c', m.color); $('lcIco').innerHTML = icon(b.mode);
    setText($('lcMode'), b.mode === 'ARRIVE' ? 'Arrival · road mode' : m.name); setText($('lcStep'), `step ${state.bi + 1} of ${J.beats.length}`); setText($('lcLabel'), l.label);
    const nb = J.beats[state.bi + 1]; HUDS.next = nb ? [`<span class="ico" style="--nc:${(MODE[nb.mode] || {}).color || '#93aac0'}">${icon(nb.mode)}</span><span>Next: <b>${nb.mode === 'ARRIVE' ? 'the last streets to the door' : (MODE[nb.mode] || {}).name || stepName(nb)}</b></span>`, b.t0 + l.min] : ['<span>This is <b>the last step</b> of the trip</span>', 0];
  }
  setText($('lcPhase'), tel.phase || l.label);
  { const toNext = HUDS.next[1] - t, h = HUDS.next[0] + (HUDS.next[1] && toNext > .5 ? `<em>in ${fmtHM(toNext)}</em>` : ''); if (HUDS.nextH !== h) { HUDS.nextH = h; $('lcNext').innerHTML = h; } }
  const orbital = ['SP1O', 'DOCK', 'INSIDE'].includes(b.mode);
  const rows = [
    ['Time for this step', b.mode === 'ARRIVE' || b.mode === 'INSIDE' ? 'included above' : fmtHM(l.min)],
    l.km > 0 ? ['Distance', `${fmtInt(l.km)} km`] : null,
    l.today_short ? ['On scene today', l.today_short] : null,
    ['Energy, this step', orbital ? 'not in the timing model' : b.pax > 0 ? `${fmtKwh(b.pax)} ${J.emergency ? 'for the pod' : 'per passenger'}` : '—'],
  ].filter(Boolean);
  const rowsHtml = rows.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join('');
  if (HUDS.rows !== rowsHtml) { HUDS.rows = rowsHtml; $('lcRows').innerHTML = rowsHtml; }
  const R = scenes.street.rules; if (b.scene === 'street') $('rules').innerHTML = `Hive traffic rules · <b>${R.violations.length}</b> ${R.violations.length === 1 ? 'violation' : 'violations'} · ${fmtInt(R.checks)} checks`;
  $('rules').classList.toggle('bad', R.violations.length > 0); $('rules').style.display = b.scene === 'street' ? 'block' : 'none';
  // ---- speed dial: the scale follows the mode, so the needle is always readable
  const v = Math.max(0, tel.speed || 0), max = tel.max || 60;
  setText($('gSpd'), fmtInt(v)); setText($('gSub'), tel.sub || ''); if (GAUGE.max !== max) { GAUGE.max = max; setText($('gMax'), `dial 0–${fmtInt(max)}`); }
  const arc = Math.round(clamp(v / max, 0, 1) * 1000) / 10; if (arc !== GAUGE.v) { GAUGE.v = arc; $('gArc').setAttribute('stroke-dasharray', `${arc} 100`); }
  // ---- height, with what it means here: the Hive's air layers, the flight's profile, or the ground you are on
  const [an, au] = tel.altText || fmtAlt(Math.max(0, tel.alt || 0)); setText($('gAlt'), an); setText($('gAltU'), au); setText($('gAltSub'), tel.altSub || '');
  const ctx = tel.ctx || 'gnd'; if (HUDS.ctx !== ctx) { HUDS.ctx = ctx; $('ladder').style.display = ctx === 'ladder' ? 'block' : 'none'; $('profile').style.display = ctx === 'profile' ? 'block' : 'none'; $('gnd').style.display = ctx === 'gnd' ? 'flex' : 'none'; }
  if (ctx === 'ladder') $('ladPod').style.bottom = `${ladderY(tel.alt || 0)}%`;
  else if (ctx === 'profile') drawProfile(l, flightS(p, l));
  else { setText($('gndT'), tel.ground ? tel.ground[0] : ''); setText($('gndD'), tel.ground ? tel.ground[1] : ''); }
  // ---- three tiles: this step, the whole trip, the energy
  const prog = tel.prog ?? p;
  if (l.km > 0) { setText($('tLeg'), `${fmtInt(Math.max(0, l.km * (1 - prog)))} km to go`); setText($('tLegSub'), `${fmtInt(l.km)} km in ${fmtHM(l.min)}`); }
  else { setText($('tLeg'), l.min > 0 ? `${fmtHM(Math.max(0, l.min * (1 - p)))} to go` : b.mode === 'INSIDE' ? 'you are there' : scenes.street.self.phase === 'arrive' && scenes.street.self.pullT > 3.2 || b.scene === 'air' ? 'at the door' : 'almost there'); setText($('tLegSub'), l.min > 0 ? `${fmtHM(l.min)} in all` : (b.mode === 'INSIDE' ? 'inside the station' : 'the last metres')); }
  $('tLegFill').style.width = `${(prog * 100).toFixed(1)}%`;
  setText($('tEta'), left > .5 ? fmtHM(left) : 'arrived');
  setText($('tEtaSub'), J.dest.lon !== undefined ? `${localSolar(J.startUTC + J.total * 60e3, J.dest.lon)} at ${J.dest.name}` : `at ${J.dest.name}, in orbit`);
  setText($('tEn'), fmtKwh(b.e0 + b.pax * p)); setText($('tEnSub'), orbital ? 'Earth part only' : `this step ${b.pax > 0 ? fmtKwh(b.pax) : '—'}`);
  // 2026 comparison
  const y = J.J.y2026;
  if (y) {
    let acc = 0, where = '';
    for (const k of state.order26) { if (t < acc + y.parts[k]) { where = state.names26[k]; break; } acc += y.parts[k]; }
    setText($('where26'), J.emergency ? (t >= y.min ? 'in 2026, treatment would have started by now' : `in 2026 the ${y.who} would still be ${where}`) : t >= y.min ? 'a 2026 traveller would have arrived by now' : `a 2026 traveller would still be ${where}`);
    const l26 = y.min - t; setText($('left26'), l26 > 0 ? `${fmtHM(l26)} still to go for them` : '');
  }
}
// ---- the implant's live readings during an emergency. They follow the patient's course minute by minute (keyframes per
// situation, with a little beat-to-beat wobble), the ECG trace shows the rhythm, and every treatment goes into a log.
const ECG = { t: 0, ctx: null, mon: null, mctx: null, course: null, J: null };
const mmss = (m) => `${String(Math.floor(m)).padStart(2, '0')}:${String(Math.floor((m % 1) * 60)).padStart(2, '0')}`;
function course(J) {
  const sc = J.emergency, B = J.beats, det = B[0].leg.min, inT = B[1].t0, care = B[2].t0, out = B[3].t0, hand = B[4].t0, end = J.total, hop = B[3].leg.min;
  const K = (t, hr, sys, dia, spo2, temp, r) => [t, { hr, sys, dia, spo2, temp, r }];
  if (sc.id === 'heart_csorvas') return {
    keys: [K(0, 76, 128, 82, 98, 36.6, 'sinus'), K(.35, 104, 106, 70, 95, 36.6, 'stemi'), K(det, 112, 92, 60, 93, 36.6, 'stemi'), K(care + 1.4, 110, 94, 61, 93, 36.6, 'stemi'),
      K(care + 3, 104, 98, 63, 96, 36.6, 'stemi'), K(out + 3, 96, 104, 66, 97, 36.6, 'stemi'), K(end, 92, 108, 68, 97, 36.6, 'stemi')],
    log: [[0, 'Crushing chest pain in the garden'], [det, 'Implant: ST elevation · heart attack · alarm'], [det + .17, 'Hive: medical pod sent · cath lab team called'], [inT + .5, 'The hospital has her ECG and records'],
      [care + .55, 'Paramedic with her'], [care + 1.4, 'Aspirin 300 mg · oxygen'], [out + .8, 'In the pod: drip in · heparin · pain relief'], [hand, 'Handover · straight to the cath lab']] };
  if (sc.id === 'arrest_london') {
    const shock1 = sc.first_shock_min || 2.3, rosc = out + hop * .5;
    return {
      keys: [K(0, 74, 132, 84, 98, 36.8, 'sinus'), K(.04, 0, 0, 0, 0, 36.8, 'vf'), K(.8, 0, 0, 0, 0, 36.8, 'cpr'), K(shock1, 0, 0, 0, 0, 36.8, 'vf'), K(shock1 + .12, 0, 0, 0, 0, 36.8, 'cpr'),
        K(rosc, 124, 82, 50, 90, 36.7, 'sinus'), K(rosc + 2, 112, 96, 60, 94, 36.7, 'sinus'), K(end, 98, 104, 66, 96, 36.7, 'sinus')],
      log: [[0, 'He collapses while gardening'], [.17, 'Implant: ventricular fibrillation · no pulse · alarm'], [.33, 'Hive: AED drone, medical pod, two first-aiders'], [.8, 'A first-aider starts CPR'],
        [shock1, 'AED drone: shock 1 · still fibrillating'], [care + .55, 'Paramedic: shock 2 · adrenaline'], [care + 2.55, 'Chest-compression machine on · load and go'],
        [rosc - .06, 'In the pod: shock 3'], [rosc, 'His heart restarts · pulse back'], [rosc + .6, 'Ventilated · amiodarone · ECG to the cath lab'], [hand, 'Handover · cath lab']], rosc };
  }
  if (sc.id === 'bleed_silverton') return {
    keys: [K(0, 78, 122, 78, 98, 36.6, 'sinus'), K(.5, 128, 84, 52, 95, 36.4, 'tachy'), K(care + .3, 142, 76, 44, 94, 36.0, 'tachy'), K(care + 1.6, 138, 78, 46, 94, 35.9, 'tachy'),
      K(out + .6, 134, 80, 48, 95, 35.9, 'tachy'), K(out + 4.5, 116, 94, 58, 96, 36.0, 'tachy'), K(end, 106, 102, 64, 97, 36.2, 'sinus')],
    log: [[0, 'A cutting blade slips · heavy bleeding'], [.5, 'Implant: pulse racing, pressure falling · alarm'], [.67, 'Hive: medical pod from Broken Hill, blood aboard'], [care + .55, 'Paramedic with him'],
      [care + 1.3, 'Tourniquet on · the bleeding stops'], [out + .5, 'In the pod: blood transfusion running · tranexamic acid'], [hand, 'Handover · trauma bay']] };
  return {
    keys: [K(0, 140, 86, 50, 96, 39.4, 'tachy'), K(det, 152, 78, 44, 94, 40.1, 'tachy'), K(out + .6, 155, 77, 43, 94, 40.2, 'tachy'), K(end, 156, 76, 42, 93, 40.2, 'tachy')],
    log: [[0, 'Fever, fast breathing, cold hands'], [det, 'Implant: sepsis pattern · alarm'], [det + .17, 'Hive diverts the nearest pod · a children’s doctor on video'], [care + .3, 'Sofía and her mother aboard'],
      [out + .6, 'Doctor on video: keep her flat, legs raised'], [out + 1.4, 'The hospital prepares antibiotics and fluids'], [hand, 'Antibiotics and fluids start']] };
}
function vitalsAt(C, t) {
  const ks = C.keys; let i = 0; while (i < ks.length - 1 && ks[i + 1][0] <= t) i++;
  const [ta, a] = ks[i], [tb, b] = ks[Math.min(i + 1, ks.length - 1)], k = tb > ta ? smooth(clamp((t - ta) / (tb - ta), 0, 1)) : 0;
  const v = {}; for (const f of ['hr', 'sys', 'dia', 'spo2', 'temp']) v[f] = lerp(a[f], b[f], k); v.r = a.r;
  if (v.hr > 0) { v.hr += 2.2 * Math.sin(t * 9.1) + 1.3 * Math.sin(t * 23.7); v.sys += 1.6 * Math.sin(t * 6.3); v.dia += 1.1 * Math.sin(t * 7.9); v.spo2 += .4 * Math.sin(t * 5.1); }
  return v;
}
function wave(r, s, hr) {
  if (r === 'vf') return .35 * Math.sin(s * 31) + .25 * Math.sin(s * 47 + 1.3) + .15 * Math.sin(s * 19 + .4);
  if (r === 'cpr') { const c = (s * 110 / 60) % 1; return .75 * Math.pow(Math.sin(Math.PI * c), 2) - .3 + .08 * Math.sin(s * 37); }   // compressions at 110 a minute, over the fibrillation
  const per = 60 / Math.max(40, hr), n = Math.floor(s / per), ph = (s % per) / per, g = (m, w, a) => a * Math.exp(-((ph - m) * (ph - m)) / (2 * w * w));
  if (r === 'stemi' && n % 7 === 3) return g(.3, .03, 1.1) - g(.38, .04, .5) + g(.6, .06, -.25);     // an extra beat now and then
  return g(.12, .025, .12) - g(.29, .008, .15) + g(.31, .01, 1) - g(.335, .009, .3) + g(.55, .05, .25) + (r === 'stemi' && ph > .34 && ph < .58 ? .22 : 0);
}
function drawTrace(x, W, H, r, hr, lw) {
  x.strokeStyle = '#ff6b6b'; x.lineWidth = lw; x.shadowColor = '#ff6b6b'; x.shadowBlur = 6; x.beginPath();
  for (let i = 0; i <= W; i += 2) { const s = ECG.t - 3 + 3 * i / W, y = H * .62 - wave(r, s, hr) * H * .45; if (i) x.lineTo(i, y); else x.moveTo(i, y); }
  x.stroke(); x.shadowBlur = 0;
}
function vitals(b, p, dt) {
  const J = state.J, sc = J.emergency;
  if (ECG.J !== J) { ECG.J = J; ECG.course = course(J); ECG.t = 0; }
  const C = ECG.course, t = simMinutes(), v = vitalsAt(C, t), dead = v.r === 'vf' || v.r === 'cpr';
  const lastT = C.log.filter(([tt]) => tt <= t), care = lastT.length > (sc.id === 'arrest_london' ? 5 : 4);
  setText($('vHr'), dead ? '—' : `${Math.round(v.hr)}`); setText($('vBp'), dead ? '—' : `${Math.round(v.sys)}/${Math.round(v.dia)}`); setText($('vSp'), dead ? '—' : `${Math.round(v.spo2)}%`); setText($('vTe'), `${v.temp.toFixed(1)}°`);
  const alarm = t >= C.log[1][0];
  setText($('vFlag'), dead ? (v.r === 'cpr' ? 'No pulse · CPR running, compressions 110 a minute' : 'Ventricular fibrillation · no pulse') : !alarm ? 'Readings changing · the implant is checking' : C.rosc && t >= C.rosc ? 'Pulse back · readings streamed to the hospital' : care ? 'Under care · readings streamed to the hospital' : `ALERT · ${sc.vitals.flag}`);
  $('vitals').classList.toggle('alarm', alarm && !care);
  const logH = lastT.slice(-4).reverse().map(([tt, s], i) => `<div${i ? '' : ' class="new"'}><em>${mmss(tt)}</em>${s}</div>`).join('');
  if (ECG.logH !== logH) { ECG.logH = logH; $('vLog').innerHTML = logH; }
  // trace: 3 s across the panel
  const c = $('ecg'); if (!ECG.ctx) ECG.ctx = c.getContext('2d'); const x = ECG.ctx, W = c.width, H = c.height; ECG.t += state.playing ? dt : 0;
  x.clearRect(0, 0, W, H); x.strokeStyle = 'rgba(255,91,91,.12)'; x.lineWidth = 1; for (let gx = 0; gx < W; gx += 32) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, H); x.stroke(); }
  drawTrace(x, W, H, v.r, v.hr, 2.4);
  // the monitor inside the pod: the same trace with the numbers, on a screen the paramedic can see
  if (!ECG.mon) { ECG.mon = document.createElement('canvas'); ECG.mon.width = 512; ECG.mon.height = 256; ECG.mctx = ECG.mon.getContext('2d'); scenes.air.setMonitor(ECG.mon); }
  const m = ECG.mctx; m.fillStyle = '#050a10'; m.fillRect(0, 0, 512, 256); m.save(); m.translate(10, 18); drawTrace(m, 340, 150, v.r, v.hr, 3); m.restore();
  m.fillStyle = '#7fffb0'; m.font = '600 44px Bahnschrift, Segoe UI, sans-serif'; m.fillText(dead ? '—' : `${Math.round(v.hr)}`, 370, 70); m.font = '400 18px Bahnschrift, Segoe UI, sans-serif'; m.fillText('HR', 370, 30);
  m.fillStyle = '#ffd166'; m.font = '600 30px Bahnschrift, Segoe UI, sans-serif'; m.fillText(dead ? '—' : `${Math.round(v.sys)}/${Math.round(v.dia)}`, 370, 140); m.fillStyle = '#7fd4ff'; m.fillText(dead ? '—' : `${Math.round(v.spo2)}%`, 370, 205);
  m.fillStyle = '#93aac0'; m.font = '400 18px Bahnschrift, Segoe UI, sans-serif'; m.fillText(`${sc.person.split(',')[0]} · ${mmss(t)}`, 14, 238);
  scenes.air.monitorDirty = true;
}
function ladderY(a) { const pts = [0, 150, 300, 600, 1500, 3000, 4200]; for (let i = 0; i < pts.length - 1; i++) if (a <= pts[i + 1]) return (i + (a - pts[i]) / (pts[i + 1] - pts[i])) / (pts.length - 1) * 100; return 100; }
// How far along its path the aircraft is at playback fraction p. An HX-5 that has to cross land spends longer on those
// stretches, in the model's own ratio of speeds (Mach 5 cruise against subsonic), so the playback keeps true proportions.
const HX5_KMH = (DATA.hx5 && DATA.hx5.cruise_kmh) || 5382, HX5_SUB_KMH = (DATA.hx5 && DATA.hx5.subsonic_kmh) || 900;
// The SP-1's mean speed on the rocket part of its leg: the model's minutes less the subsonic ferry over land (J117).
function sp1BoostKmh(l) {
  const sub = (l.flight && l.flight.subsonic_km) || 0, boostMin = Math.max(5, l.min - sub / HX5_SUB_KMH * 60);
  return Math.max(3000, (l.km - sub) / boostMin * 60);
}
function flightS(p, l) {
  const u = easeInOut(seg(p, .06, .94));
  if (!l || (l.mode !== 'HX5' && l.mode !== 'SP1') || !l.flight || !l.flight.subsonic) return u;
  if (!l._warp) {                                                    // cumulative time over the path, normalised
    const fast = l.mode === 'HX5' ? HX5_KMH : sp1BoostKmh(l);
    const N = 400, T = [0]; for (let i = 1; i <= N; i++) { const k = hx5Sub(l, (i - .5) / N); T.push(T[i - 1] + 1 / lerp(fast, HX5_SUB_KMH, k)); }
    for (let i = 0; i <= N; i++) T[i] /= T[N]; l._warp = T;
  }
  const T = l._warp, N = T.length - 1; let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] < u) lo = m; else hi = m; }
  return (lo + (u - T[lo]) / Math.max(1e-9, T[hi] - T[lo])) / N;
}
// What the instruments show for the step being played: speed (km/h) with the dial's scale and a line under it,
// height (m) with its context, the words for what is happening, and how far through the step we are.
function telemetry(b, p) {
  const l = b.leg;
  if (b.scene === 'street') {
    const s = scenes.street.telemetry(), S = scenes.street.self;
    const phase = S.port && S.phase === 'arrive' ? `Road mode · ${s.why}` : b.mode === 'DOOR' ? (S.phase === 'park' ? 'At the door · everyone gets in, bags in the cassette' : S.phase === 'pull' ? 'Pulling out of the kerb bay' : `Road mode · ${s.why}`) : S.phase === 'arrive' ? (S.pullT > 3.2 ? 'At the door · you have arrived' : 'Pulling in at the destination door') : `Road mode · ${s.why}`;
    return { speed: s.speed, max: 60, sub: s.speed < 1 ? 'standing' : 'city limit 50 km/h', phase, ground: ['Street level', 'on its wheels · every traffic rule followed'] };
  }
  if (b.scene === 'air' && b.info.em && !['IN', 'OUT'].includes(b.info.em.kind)) {
    const s = scenes.air.telemetry(), sc = b.info.em.sc, k = b.info.em.kind;
    return { speed: s.speed || 0, max: 60, sub: k === 'CARE' ? 'on the drive' : k === 'HAND' ? 'on the hospital pad' : 'the pod is on its way', phase: s.phase,
      ground: k === 'SOS' ? ['Implant alarm', `${sc.condition} · ${sc.responder} dispatched`] : k === 'CARE' ? ['At the house', sc.responder === 'medical pod' ? 'paramedic with the patient' : 'a doctor watches by video'] : [sc.hospital.name, sc.hospital.what] };
  }
  if (b.scene === 'air') {
    const s = scenes.air.telemetry();
    if (s.alt === undefined) return { speed: s.speed, prog: s.prog, max: 60, sub: 'on the drive', phase: s.phase, ground: ['Garden level', 'the landing pad is at the end of the drive'] };
    const sprint = b.info.em ? EMDATA.sprint_kmh || 450 : 0;
    const hop = l.kmh || SPD.air_kmh;
    return { speed: s.speed, alt: s.alt, prog: s.prog, max: sprint ? 500 : hop > 300 ? 400 : 300, sub: sprint ? `emergency sprint ${sprint} km/h` : `cruise ${hop} km/h`, phase: s.phase, ctx: 'ladder', altSub: s.alt > 20 ? s.layer : 'on the pad' };
  }
  if (b.scene === 'corridor') {
    const s = scenes.corridor.telemetry();
    return { speed: s.speed, prog: s.prog, alt: s.maglev && s.speed > 45 ? 9 : 0, max: s.maglev ? (SPD.hs_kmh > 560 ? 700 : 600) : (SPD.trunk_kmh > 260 ? 350 : 300), sub: s.maglev ? (s.lev > .5 ? 'on its own maglev' : 'on its wheels') : 'on its wheels', phase: s.phase, altSub: s.maglev ? 'road deck on pylons' : 'ground level',
      ground: [s.lane, s.maglev ? (s.lev > .5 ? 'magnet skids carry the pod · wheels up' : 'wheels down · lift-off at about 50 km/h') : `dual carriageway · ${SPD.trunk_kmh} km/h`] };
  }
  if (b.scene === 'hub') {
    const s = scenes.hub.telemetry(), ac = s.who === 'aircraft';
    return { speed: s.speed, alt: s.alt, max: ac ? 500 : 60, sub: ac ? (s.speed > 0 ? 'the aircraft' : 'aircraft on the stand') : 'the pod on the apron', phase: s.phase, altSub: s.alt > 1 ? 'climbing out' : 'on the ground', ground: [b.info.hubName || 'Airport', 'hypersonic and spaceplane stands · no terminal hall'] };
  }
  if (b.scene === 'space') {
    const sT = scenes.space.telemetry(), ph = sT.phase;
    if (b.mode === 'DOCK') return { speed: 27400, alt: 500e3, max: 28000, sub: '7.6 km/s · orbital speed', phase: ph, altSub: 'the ring over the equator', ground: ['Closing at walking pace', 'the station and the spaceplane fly side by side'] };
    return { speed: p < .3 ? 18 : 5, max: 60, sub: p < .3 ? 'the lift down the end wall' : 'on foot', phase: ph, altText: ['0.93', 'g'], altSub: 'spin gravity · 1 turn a minute', ground: [`Station time ${sT.clock} · ${sT.night ? 'night' : 'day'}`, sT.night ? 'the sky light on the spine is dimmed to moonlight' : 'sky light on the spine · the land is 830 m from the axis'] };
  }
  if (b.scene === 'globe') {
    const s = flightS(p, l), alt = altitudeProfile(l)(s) * 1000, ramp = Math.min(smooth(s / .08), smooth((1 - s) / .08)), slow = hx5Sub(l, s);
    const ph = { HX5: slow > .5 ? `Over land · subsonic at ${HX5_SUB_ALT} km, ${fmtInt(HX5_SUB_KMH)} km/h · Mach 5 only over sea and the poles` : 'Mach 5 at 26 km, over sea', QSA: 'Mach 1.7 at 17 km', SP1: slow > .5 ? `Over land · subsonic at ${HX5_SUB_ALT} km, ${fmtInt(HX5_SUB_KMH)} km/h · the rockets light over the sea` : 'Runway take-off · suborbital arc · profile illustrative', SP1O: sp1oCruiseShare(l) && s < sp1oCruiseShare(l) ? 'Hypersonic cruise to the equator · about Mach 8 at 32 km, turning on its wings' : sp1oCruiseShare(l) ? 'Over the equator · rocket climb to the ring of stations, 500 km' : 'Runway on the equator · straight up to the ring of stations, 500 km' }[b.mode];
    let speed, sub, max;
    if (b.mode === 'HX5') { speed = lerp(HX5_KMH, HX5_SUB_KMH, slow) * ramp; max = 6000; sub = `Mach ${(speed / lerp(1076, 1060, slow)).toFixed(slow > .5 ? 2 : 1)}${slow > .5 ? ' · subsonic over land' : ''}`; }
    else if (b.mode === 'QSA') { speed = 1807 * ramp; max = 2400; sub = `Mach ${(speed / 1062).toFixed(1)}`; }
    else if (b.mode === 'SP1') {
      const [ba, bb] = sp1Boost(l), th = Math.min(Math.PI, (l.km || 8000) * (bb - ba) / 6371), q = Math.sin(th / 2), arc = Math.sqrt(62.5 * 2 * q / (1 + q)) * 3600;
      const e = clamp(60 / (l.km || 8000), .003, .03), rs = l.flight && l.flight.subsonic ? Math.min(smooth(s / e), smooth((1 - s) / e)) : ramp;   // with a ferry, cruise speed is reached soon after take-off
      speed = lerp(arc, HX5_SUB_KMH, slow) * rs; max = 28000; sub = slow > .5 ? `Mach ${(speed / 1060).toFixed(2)} · subsonic over land` : `${(speed / 3600).toFixed(1)} km/s`;
    }   // lowest-energy arc for the range (illustrative)
    else { const c = sp1oCruiseShare(l); if (s < c) { speed = SP1O_CRUISE_KMH * smooth(s / Math.min(.3 * c, .06)); max = 28000; sub = `Mach ${(speed / 1088).toFixed(1)} · air-breathing`; } else { speed = lerp(c ? SP1O_CRUISE_KMH : 0, 27400, smooth(Math.min(1, (s - c) / (1 - c) * 1.15))); max = 28000; sub = `${(speed / 3600).toFixed(1)} km/s · rocket climb`; } }
    return { speed, alt, max, sub, prog: s, ctx: 'profile', phase: state.cruising ? scenes.cruise.telemetry().phase || ph : ph, altSub: { HX5: 'cruise 26 km', QSA: 'cruise 17 km', SP1: 'space begins at 100 km', SP1O: 'the stations fly at 500 km' }[b.mode] };
  }
  return {};
}
function drawProfile(l, s) {
  const f = altitudeProfile(l), W = 300, H = 92, top = { HX5: 30, QSA: 20, SP1: 240, SP1O: 520 }[l.mode];
  let d = ''; for (let i = 0; i <= 60; i++) { const x = i / 60, y = f(x) / top; d += `${i ? 'L' : 'M'}${(x * W).toFixed(1)},${(H - 10 - y * (H - 22)).toFixed(1)}`; }
  const cx = s * W, cy = H - 10 - f(s) / top * (H - 22);
  const ref = l.mode === 'SP1' ? [[100, 'Kármán line 100 km']] : l.mode === 'SP1O' ? [[500, 'station 500 km'], [100, '100 km']] : [[l.mode === 'HX5' ? 26 : 17, l.mode === 'HX5' ? '26 km' : '17 km'], [3, 'pods never above 3 km']];
  $('profSvg').innerHTML = `${ref.map(([a, t]) => { const y = H - 10 - a / top * (H - 22); return `<line x1="0" x2="${W}" y1="${y}" y2="${y}" class="ref"/><text x="${W - 4}" y="${y - 3}" text-anchor="end">${t}</text>`; }).join('')}
    <path d="${d}" class="arc" style="stroke:${MODE[l.mode].color}"/><circle cx="${cx}" cy="${cy}" r="4.5" style="fill:${MODE[l.mode].color}"/>
    <text x="4" y="${H - 1}">${l.km > 0 ? fmtInt(l.km) + ' km ground track' : 'climb to the station’s orbit'}${l.mode === 'SP1' ? ' · apogee illustrative' : ''}</text>`;
}

// ------------------------------------------------------------------ the globe during a journey
const _v = V3(), _f = V3(), _u = V3();
// Part of every flight is seen from alongside the aircraft itself, at its true height over the Earth.
function cruiseBeat(b, p, dt, utc) {
  const on = !!b.cruise && !!scenes.cruise && p >= b.cruise[0] && p < b.cruise[1];
  const here = v2ll(_v);
  if (on !== !!state.cruising) {
    state.cruising = on; fadeIn(); activeScene = on ? 'cruise' : 'globe';
    if (on) { const ahead = v2ll(_v.clone().normalize().add(_f.clone().multiplyScalar(.02))); scenes.cruise.enter(b.leg, { lat: here[0], lon: here[1], lat2: ahead[0], lon2: ahead[1] }); }
  }
  if (!on) return;
  const f = altitudeProfile(b.leg), s = flightS(p, b.leg), alt = f(s);
  scenes.cruise.update(state.playing ? dt : 0, { alt, slow: hx5Sub(b.leg, s), climb: clamp((f(Math.min(1, s + .03)) - f(Math.max(0, s - .03))) / (Math.max(alt, 12) * .5), -1, 1), day: dayFactor(utc, here[0], here[1]) });
}
function globeBeat(b, p, dt) {
  const J = state.J, l = b.leg;
  const P = globe.legPaths?.[J.legs.indexOf(l)] || globe.legPath(l); if (!P) return;
  const s = flightS(p, l);
  globe.setTime(new Date(J.startUTC + (b.t0 + p * l.min) * 60e3));
  P(s, _v); P(Math.min(1, s + .004), _f); _f.sub(_v).normalize(); _u.copy(_v).normalize();
  globe.vehicle.visible = true; globe.vehicle.position.copy(_v);
  globe.vehicle.userData.glow.scale.setScalar(.03); globe.vehicle.userData.dart.visible = true;
  globe.vehicle.userData.glow.material.color.set(MODE[b.mode].color);
  globe.vehicle.up.copy(_u); globe.vehicle.lookAt(_v.clone().add(_f)); globe.vehicle.rotateX(Math.PI / 2); globe.vehicle.rotateZ(0);
  // camera: wide on the whole arc, then a chase above the vehicle with the Earth's curve below, then wide again
  const ends = [P(0), P(1)], mid = ends[0].clone().add(ends[1]).normalize(); const span = ends[0].angleTo(ends[1]);
  const wide = mid.clone().multiplyScalar(1 + clamp(.8 + span * 1.1, 1.1, 3.2));
  const right = V3().crossVectors(_f, _u).normalize();
  const chase = _v.clone().add(_f.clone().multiplyScalar(-.42)).add(_u.clone().multiplyScalar(.36)).add(right.multiplyScalar(.12));
  const look = _v.clone().add(_f.clone().multiplyScalar(.35));
  const w = p < .14 ? 1 - smooth(seg(p, .02, .14)) : p > .86 ? smooth(seg(p, .86, .98)) : 0;
  globe.setScript(chase.clone().lerp(wide, w), look.clone().lerp(V3(), w));
}

// ------------------------------------------------------------------ main loop
let last = performance.now(), inset = true;
function resize() { applyQuality(); }
window.addEventListener('resize', resize); resize();
const PERF = { n: 0, js: 0, gap: 0, max: 0 }, SAMPLE = { on: false, rows: [] };
function frame(now) {
  const raw = now - last, t0 = performance.now();
  const dt = clamp((now - last) / 1000, 0, .05); last = now;   // the first frame's timestamp can precede the script's clock
  if (raw > 0 && raw < 1000) { PERF.n++; PERF.gap += raw; PERF.max = Math.max(PERF.max, raw); if (ready) autoQuality(raw); }
  const w = window.innerWidth, h = window.innerHeight, aspect = w / h;
  if (state.mode === 'play' && state.J) step(dt);
  else { globe.cam.script = null; if (!dragging) globe.cam.tLon += dt * .6; }
  render(dt, w, h, aspect);
  if (SAMPLE.on && state.mode === 'play' && state.J && SAMPLE.rows.length < 60000) {   // test hook: one row a frame for the smoothness audit
    const b = state.J.beats[state.bi], sc = state.cruising ? scenes.cruise : scenes[activeScene], P = sc && (sc.pod || sc.craft), cam = sc ? sc.camera : globe.camera;
    if (P) P.getWorldPosition(_tp); else if (activeScene === 'globe') _tp.copy(globe.vehicle.position); else _tp.set(0, 0, 0);
    SAMPLE.rows.push([+raw.toFixed(2), b.mode, +clamp(state.bt / beatSecs(b), 0, 1).toFixed(4), state.cruising ? 'cruise' : activeScene, +_tp.x.toFixed(3), +_tp.y.toFixed(3), +_tp.z.toFixed(3), +cam.position.x.toFixed(3), +cam.position.y.toFixed(3), +cam.position.z.toFixed(3), state.speed, state.bi, P ? P.visible : 0]);
  }
  PERF.js += performance.now() - t0;
  requestAnimationFrame(frame);
}
// Checks that run while a journey plays (test hooks): the pod must never jump within a shot, and no pod may pass through another.
const TRACE = { cut: true, last: new THREE.Vector3(), lastC: new THREE.Vector3(), v: 0, vc: 0, n: 0, jumps: [], touch: [], check: false, frames: 0 }, _tp = new THREE.Vector3();
function trace(b, p, dt) {
  const sc = scenes[b.scene], P = sc && sc.pod;
  if (!P || !P.visible || !state.playing || dt <= 0) { TRACE.cut = true; return; }
  P.getWorldPosition(_tp);
  if (!TRACE.cut && TRACE.scene === b.scene) {
    const d = _tp.distanceTo(TRACE.last), v = d / (dt * state.speed);
    if (d > 4 && v > 3 * TRACE.v + 60 && TRACE.jumps.length < 40) TRACE.jumps.push(`${b.mode} (${b.scene}) p=${p.toFixed(3)}: the pod moved ${d.toFixed(1)} m in one frame`);
    TRACE.v = Math.max(v, TRACE.v * .8); TRACE.frames++;
    const dc = sc.camera.position.distanceTo(TRACE.lastC), vc = dc / (dt * state.speed);
    if (TRACE.camCut) { TRACE.camCut = false; TRACE.vc = 0; TRACE.n = 0; }   // a cut of the camera only (inside the pod and out): the pod's own motion is still checked
    else if (++TRACE.n > 3 && dc > 6 && vc > 3 * Math.max(TRACE.vc, TRACE.v) + 90 && TRACE.jumps.length < 40) TRACE.jumps.push(`${b.mode} (${b.scene}) p=${p.toFixed(3)}: the camera moved ${dc.toFixed(1)} m in one frame`);
    TRACE.vc = Math.max(vc, TRACE.vc * .8);
  } else TRACE.v = TRACE.vc = TRACE.n = 0;
  TRACE.cut = false; TRACE.scene = b.scene; TRACE.last.copy(_tp); TRACE.lastC.copy(sc.camera.position);
  if (TRACE.check && sc.touching) for (const s of sc.touching()) if (TRACE.touch.length < 40) TRACE.touch.push(`${b.mode} (${b.scene}) p=${p.toFixed(3)}: ${s}`);
}
function step(dt) {
  const J = state.J; let b = J.beats[state.bi];
  if (state.playing && !state.ended) state.bt += dt;
  if (b.until && state.playing) {
    if (b.until() || state.hold > 60) state.bt = Math.max(state.bt, beatSecs(b));
    else if (state.bt > beatSecs(b) * .97) { state.hold += dt * state.speed; state.bt = beatSecs(b) * .97; }
  }
  let p = clamp(state.bt / beatSecs(b), 0, 1);
  if (state.bt >= beatSecs(b) && state.playing) {
    if (state.bi < J.beats.length - 1) { state.bi++; state.bt = 0; enterBeat(state.bi); b = J.beats[state.bi]; p = 0; }
    else if (!state.ended) { state.ended = true; state.playing = false; document.body.classList.add('ended'); showEnd(); }
  }
  const utc = J.startUTC + simMinutes() * 60e3;
  const loc = b.leg.from || b.leg.to || (J.space ? globe.stationLatLon(J.d) : [J.origin.lat, J.origin.lon]);
  const day = dayFactor(utc, loc[0], loc[1]);
  const sim = state.playing ? dt * 3 * state.speed : 0;          // seconds of street traffic to simulate this frame
  if (b.scene === 'street') { scenes.street.setDaylight(day); scenes.street.update(dt, p, sim); }
  else if (b.scene === 'air' && b.info.em && !['IN', 'OUT'].includes(b.info.em.kind)) { scenes.air.setDaylight(day); scenes.air.updateEm(state.playing ? dt : 0, b.info.em.kind, p); }
  else if (b.scene === 'air' && b.info.em) { scenes.air.setDaylight(day); scenes.air.update(state.playing ? dt : 0, p, 1, false); if (scenes.air.cutReq) { scenes.air.cutReq = false; fadeIn(true); } }
  else if (b.scene === 'air') { scenes.air.setDaylight(day); scenes.air.update(state.playing ? dt : 0, b.mode === 'DOOR' ? 0 : 1 * (b.mode === 'ARRIVE' ? 1 : p), b.mode === 'DOOR' ? p : b.mode === 'ARRIVE' ? .999 - p * .6 : 1, b.mode === 'ARRIVE'); }
  else if (b.scene === 'corridor') { scenes.corridor.setDaylight(day); scenes.corridor.update(state.playing ? dt : 0, p); }
  else if (b.scene === 'hub') { scenes.hub.setDaylight(day); scenes.hub.update(state.playing ? dt : 0, p); }
  else if (b.scene === 'space') { scenes.space.setStationTime(utc); scenes.space.update(state.playing ? dt : 0, p); }
  else if (b.scene === 'globe') { globeBeat(b, p, dt); cruiseBeat(b, p, dt, utc); }
  trace(b, p, dt);
  if (b.scene !== 'globe') { globe.setTime(new Date(utc)); globe.vehicle.visible = true; globe.vehicle.userData.dart.visible = false; globe.vehicle.userData.glow.scale.setScalar(.06); globe.vehicle.userData.glow.material.color.set(MODE[b.mode]?.color || '#FFB347'); globe.vehicle.position.copy(ll2v(loc[0], loc[1], 1.01)); }
  hud(dt);
  $('play').classList.toggle('paused', !state.playing);
}
// ---- look around during a journey. Until you touch it, the camera is the scene's own. The first drag hands it to
// you: from then on it orbits the subject (the pod or the aircraft when they are in view, else the point the scene is
// looking at) at the angle you set, and it stays there, through the scene's own moves and into the next step. The
// distance is the scene's own framing times your zoom. Double-click, C or the reset button gives the camera back.
// The scene's camera is moved only for drawing and put back afterwards, so its own motion and the jump checks are
// untouched.
const LOOK = { free: false, az: 0, el: .3, zoom: 1, drag: false, init: false };
const _lp = V3(), _lf = V3(), _lo = V3(), _le = V3(), _ln = V3(), _lu = V3(), _Y = V3(0, 1, 0);
function lookAround(cam, focusObj, dt, globeUp = null, minY = null) {
  if (!LOOK.free && Math.abs(LOOK.zoom - 1) < 1e-4) return null;
  const saved = [cam.position.clone(), cam.quaternion.clone(), cam.up.clone()];
  cam.getWorldDirection(_lf); let D = 14, haveSubject = false;
  if (focusObj && focusObj.visible) { focusObj.getWorldPosition(_lp); const d = _lp.distanceTo(cam.position); if (d > .3 && d < 2e4) { D = d; haveSubject = true; } }
  if (!haveSubject) _lp.copy(cam.position).addScaledVector(_lf, D);
  // the local frame: up, and a level east/north (world axes in the scenes; on the globe, the vehicle's own horizon)
  _lu.copy(globeUp || _Y); _le.crossVectors(Math.abs(_lu.y) > .98 ? V3(0, 0, 1) : _Y, _lu).normalize(); if (!globeUp) _le.set(1, 0, 0); _ln.crossVectors(_le, _lu).normalize(); if (!globeUp) _ln.set(0, 0, 1);
  if (!LOOK.init) {                                                                  // take over from where the scene's camera is now
    _lo.copy(cam.position).sub(_lp).normalize(); LOOK.az = Math.atan2(_lo.dot(_le), _lo.dot(_ln)); LOOK.el = Math.asin(clamp(_lo.dot(_lu), -1, 1)); LOOK.init = true;
  }
  if (LOOK.free) {
    const el = clamp(LOOK.el, globeUp ? .05 : -.25, 1.45), r = D * LOOK.zoom, c = Math.cos(el);
    _lo.copy(_le).multiplyScalar(c * Math.sin(LOOK.az)).addScaledVector(_ln, c * Math.cos(LOOK.az)).addScaledVector(_lu, Math.sin(el)).multiplyScalar(r);
  } else _lo.copy(cam.position).sub(_lp).multiplyScalar(LOOK.zoom);                 // only zoomed: the scene's own angle
  cam.position.copy(_lp).add(_lo); if (minY !== null && cam.position.y < minY) cam.position.y = minY;   // never below the ground
  cam.up.copy(_lu); cam.lookAt(_lp); cam.updateMatrixWorld();
  return saved;
}
const lookReset = () => { LOOK.free = false; LOOK.init = false; LOOK.zoom = 1; document.body.classList.remove('freeview'); };
const lookTake = () => { if (!LOOK.free) { LOOK.free = true; LOOK.init = false; document.body.classList.add('freeview'); } };
function render(dt, w, h, aspect) {
  renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
  const playing = state.mode === 'play';
  const b = playing ? state.J.beats[state.bi] : null;
  const sc = playing ? (state.cruising ? 'cruise' : b.scene) : 'globe';
  if (HUDS.noInset !== (sc === 'globe')) { HUDS.noInset = sc === 'globe'; document.body.classList.toggle('noinset', HUDS.noInset); }   // no small globe while the big one is on screen
  if (sc === 'globe') {
    // in the planner the globe sits to the right of the card and above the step ribbon
    { const key = !playing && w > 760 ? `${w}x${h}` : ''; if (HUDS.voff !== key) { HUDS.voff = key; if (key) globe.camera.setViewOffset(w, h, -Math.round(w * .115), Math.round(h * .055), w, h); else globe.camera.clearViewOffset(); } }
    globe.update(dt, aspect);
    const sv = playing ? lookAround(globe.camera, globe.vehicle, dt, globe.vehicle.position.clone().normalize()) : null;
    draw(globe.scene, globe.camera); if (sv) { globe.camera.position.copy(sv[0]); globe.camera.quaternion.copy(sv[1]); globe.camera.up.copy(sv[2]); }
    globe.updateLabels(w, h, true);
  } else {
    const S = scenes[sc]; S.camera.aspect = aspect; S.camera.updateProjectionMatrix();
    const sv = lookAround(S.camera, (S.focus && S.focus()) || S.pod || S.craft || null, dt, null, ['street', 'air', 'hub'].includes(sc) ? .7 : sc === 'corridor' && S.pod ? S.pod.position.y + .4 : null);
    draw(S.scene, S.camera); if (sv) { S.camera.position.copy(sv[0]); S.camera.quaternion.copy(sv[1]); S.camera.up.copy(sv[2]); }
    globe.updateLabels(w, h, false);
    // mini globe inset with the traveller's position
    if (inset && w >= 700) {
      const sz = Math.round(Math.min(w, h) * (w < 700 ? .26 : .2)), x = w - sz - 22, y = w < 700 ? h - sz - 150 : 78;
      if (HUDS.gsz !== sz) { HUDS.gsz = sz; document.documentElement.style.setProperty('--gsz', sz + 'px'); }
      const loc = state.cruising ? v2ll(globe.vehicle.position) : b.leg.from || b.leg.to || globe.stationLatLon(state.J.d);
      globe.cam.script = null; globe.cam.tLat = clamp(loc[0], -60, 60); globe.cam.tLon = loc[1]; globe.cam.tDist = 3.1;
      globe.update(dt, 1);
      // draw the small globe straight over the scene (no background, depth cleared) so it floats in its ring
      renderer.setScissorTest(true); renderer.setScissor(x, h - y - sz, sz, sz); renderer.setViewport(x, h - y - sz, sz, sz);
      const bg = globe.scene.background; globe.scene.background = null; globe.stars.visible = false;
      renderer.autoClear = false; renderer.state.buffers.depth.setMask(true); renderer.clearDepth(); renderer.render(globe.scene, globe.camera); renderer.autoClear = true;
      globe.scene.background = bg; globe.stars.visible = true; renderer.setScissorTest(false);
      $('insetRing').style.cssText = `display:block;width:${sz}px;height:${sz}px;left:${x}px;top:${y}px`;
    }
  }
  if (sc === 'globe' || w < 700) $('insetRing').style.display = 'none';
}
// globe interaction (planner)
let dragging = false, lx = 0, ly = 0, pinch = 0;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  if (activeScene === 'globe' && state.mode === 'plan') globe.orbitDrag(e.clientX - lx, e.clientY - ly);
  else if (state.mode === 'play') { LOOK.drag = true; lookTake(); if (LOOK.init) { LOOK.az -= (e.clientX - lx) * .0055; LOOK.el = clamp(LOOK.el + (e.clientY - ly) * .0045, -.25, 1.45); } }
  lx = e.clientX; ly = e.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; LOOK.drag = false; });
// the airport layer: point at any airport to read its name and code
{ const tip = document.createElement('div'); tip.id = 'airTip'; document.body.appendChild(tip); let last = 0;
  canvas.addEventListener('pointermove', (e) => {
    if (state.mode !== 'plan' || dragging || !globe.showAirports) { tip.style.display = 'none'; return; }
    const now = performance.now(); if (now - last < 40) return; last = now;
    const hit = globe.airportAt(e.clientX, e.clientY, innerWidth, innerHeight, AIRPORTS.airports);
    if (!hit) { tip.style.display = 'none'; return; }
    const a = hit.a; tip.textContent = `${a.name}${a.iata ? ` (${a.iata})` : ''}${a.size === 'new' ? ' · new in 2075' : ''}`;
    tip.style.display = 'block'; tip.style.transform = `translate(${Math.min(hit.x + 12, innerWidth - tip.offsetWidth - 8)}px, ${hit.y - 30}px)`;
  }); }
canvas.addEventListener('dblclick', () => { if (state.mode === 'play') lookReset(); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (state.mode === 'plan') globe.zoom(Math.exp(e.deltaY * .001)); else { LOOK.zoom = clamp(LOOK.zoom * Math.exp(e.deltaY * .0012), .3, 3.5); document.body.classList.add('freeview'); } }, { passive: false });
canvas.addEventListener('touchmove', (e) => { if (e.touches.length === 2 && state.mode === 'plan') { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) globe.zoom(pinch / d); pinch = d; } }, { passive: true });
canvas.addEventListener('touchend', () => { pinch = 0; });
window.addEventListener('keydown', (e) => {
  if (state.mode !== 'play') { if (e.key === 'Enter') startJourney(); return; }
  const k = e.key.toLowerCase();
  if (e.key === ' ') { e.preventDefault(); $('play').click(); } else if (e.key === 'ArrowRight') $('next').click(); else if (e.key === 'ArrowLeft') $('prev').click();
  else if (e.key === 'Escape') { if (document.body.classList.contains('help')) toggleHelp(false); else exitJourney(); }
  else if (k === 'h') toggleClean(); else if (k === 'c') lookReset(); else if (e.key === '?' || k === '/') toggleHelp(); else if (['1', '2', '4'].includes(e.key)) setSpeed(+e.key);
});
function showEnd() {
  const J = state.J, y = J.J.y2026, e = energyOf(J);
  if (J.emergency) {
    const sc = J.emergency;
    $('endTitle').textContent = `${cap1(sc.end)} · ${sc.hospital.name}`;
    $('endBody').innerHTML = `<div class="total"><span class="big">${fmtHM(J.total)}</span><span class="lbl">from the first sign to ${sc.end}</span></div>
      <div class="chips">${legChips(J.legs)}</div>
      <div class="cmp"><div><b>${y.estimate ? '≈ ' : ''}${fmtHM(y.min)}</b><span>2026: ${y.route}</span></div><div><b class="cy">${(y.min / J.total).toFixed(1)}×</b><span>faster in 2075</span></div></div>
      ${sc.first_shock_min ? `<div class="kv"><span>First shock from the AED drone</span><b>about ${fmtHM(sc.first_shock_min)} after the collapse</b></div>` : ''}
      <div class="kv"><span>Pod energy, both hops</span><b>${fmtKwh(sc.pod_kwh)}</b></div>
      <div class="kv sub"><span>${y.note}. The pod's hops are the timing model's air-hop rule; the other steps are this game's proposals (concept 2075, simulated).</span></div>`;
    return;
  }
  $('endTitle').textContent = `Arrived · ${J.dest.name}`;
  $('endBody').innerHTML = `<div class="total"><span class="big">${fmtHM(J.total)}</span><span class="lbl">door to door, ${J.origin.name} → ${J.dest.name}</span></div>
    <div class="chips">${legChips(J.legs)}</div>
    ${y ? `<div class="cmp"><div><b>${fmtHM(y.min)}</b><span>the same trip in 2026 (${y.estimate ? 'estimate: ' : ''}${y.route})</span></div><div><b class="cy">${(y.min / J.total).toFixed(1)}×</b><span>faster</span></div></div>` : J.space ? `<div class="cmp"><div><b>${fmtHM(J.total)}</b><span>from the door at home to ${J.dest.name}, in orbit. In 2026 there is no public passenger service to an orbital station.</span></div></div>` : ''}
    <div class="kv"><span>Energy per passenger</span><b>${fmtKwh(e.pax)}</b></div>
    <div class="kv"><span>Traffic rules on the road legs</span><b>${scenes.street.rules.violations.length} violations</b></div>`;
}

// ------------------------------------------------------------------ test hooks (used by the headless test; no effect otherwise)
window.d2d = {
  data: DATA,
  journey: (o, d, c) => { const J = buildJourney(o, d, c); return J && { total: J.total, legs: J.legs.map((l) => ({ mode: l.mode, min: l.min, km: l.km })), beats: J.beats.length }; },
  ready: () => ready, exit: () => exitJourney(), buildTimes: () => buildTimes,
  quality: (q) => { if (q) { QUAL.mode = q; QUAL.scale = 1; QUAL.shadows = true; QUAL.glow = QUAL.glowWanted; applyQuality(); } return { mode: QUAL.mode, scale: +QUAL.scale.toFixed(2), shadows: QUAL.shadows, pixelRatio: +renderer.getPixelRatio().toFixed(2) }; },
  start: (o, d, c = 'fastest') => { document.body.classList.remove('emergency'); state.o = o; state.d = d; state.choice = c; plan(); startJourney(); },
  sample: (on) => { const r = SAMPLE.rows; if (on !== undefined) { SAMPLE.on = on; SAMPLE.rows = []; } return r; },
  emergency: (id) => startEmergency(id), look: (az, el, zoom = 1) => { if (az === null) { lookReset(); return; } lookTake(); Object.assign(LOOK, { az, el, zoom, init: true }); }, emergencies: () => EMS.map((s) => ({ id: s.id, total: s.total_min, y2026: s.y2026.min })),
  plan: (o, d, c = 'fastest') => { state.o = o; state.d = d; state.choice = c; plan(); },
  jumpTo: (mode, p = .5, nth = 0) => { const J = state.J; const idx = J.beats.map((b, i) => [b, i]).filter(([b]) => b.mode === mode)[nth]?.[1]; if (idx === undefined) return false; jump(idx); state.bt = beatSecs(J.beats[idx]) * p; state.playing = false; return true; },
  seams: (reset) => { const r = SEAMS.slice(); if (reset) SEAMS.length = 0; return r; },
  play: (v = true) => { state.playing = v; }, speed: (s) => { state.speed = s; },
  tele: (p) => { const b = state.J.beats[state.bi], r = telemetry(b, p); return { mode: b.mode, speed: r.speed, sub: r.sub, phase: r.phase, alt: r.alt, prog: r.prog }; },
  state: () => ({ mode: state.mode, beat: state.bi, beats: state.J?.beats.length, ended: state.ended, sim: state.J ? simMinutes() : 0, total: state.J?.total, scene: activeScene, clock: $('clk').textContent, totalText: $('tot75').textContent }),
  rules: () => ({ violations: scenes.street.rules.violations.slice(), checks: scenes.street.rules.checks }),
  ruleTest: (s) => scenes.street.runRuleTest(s),
  inset: (v) => { inset = v; },
  trace: (reset, check) => { const r = { jumps: TRACE.jumps.slice(), touch: TRACE.touch.slice(), frames: TRACE.frames }; if (reset) { TRACE.jumps.length = 0; TRACE.touch.length = 0; TRACE.frames = 0; } if (check !== undefined) TRACE.check = !!check; return r; },
  overlaps: (scene, p) => scenes[scene].overlaps(p),
  _scenes: scenes, _globe: globe,
  perf: (reset) => { const r = { frames: PERF.n, fps: PERF.n ? +(1000 * PERF.n / PERF.gap).toFixed(1) : 0, jsMs: PERF.n ? +(PERF.js / PERF.n).toFixed(2) : 0, worstMs: +PERF.max.toFixed(1), pixelRatio: +renderer.getPixelRatio().toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, buffer: [renderer.domElement.width, renderer.domElement.height] }; if (reset) { PERF.n = 0; PERF.js = 0; PERF.gap = 0; PERF.max = 0; } return r; },
};
for (const b of document.querySelectorAll('[data-q]')) b.onclick = () => window.d2d.quality(b.dataset.q);
for (const b of document.querySelectorAll('[data-glow]')) b.onclick = () => { QUAL.glowWanted = QUAL.glow = b.dataset.glow === '1'; if (QUAL.glow && QUAL.mode === 'low') QUAL.mode = 'auto'; applyQuality(); };
plan();
requestAnimationFrame(frame);
buildScenes();
if (Q.get('play')) { const [o, d] = Q.get('play').split('-'); window.d2d.start(o, d, Q.get('choice') || 'fastest'); }
