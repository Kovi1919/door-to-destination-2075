// Headless test of the Globe Journey game (Playwright + Chrome).
//   node game/tests/run_tests.mjs            -> checks, report in game/tests/test-report.json
//   node game/tests/run_tests.mjs --shots    -> also writes the README screenshots to game/screenshots/
// Checks:
//   1. the self-contained build opens from disk with no console errors or warnings and makes no network request;
//   2. every journey's time equals the timing model's (journeys.json, and timing-model/output/results.csv for the 12 pairs);
//      the headline trips (Őrség → Singapore by SP-1 and by HX-5, London → Sydney) show the model's own figures;
//   3. the traffic-rule engine: one hour of simulated street traffic with repeated departures and arrivals, 0 violations;
//   4. Earth journeys and station journeys from Home play end to end, and the clock ends on the model's total;
//   5. index.html (three.js from the pinned CDN with SRI) loads without errors when the network is available.
import { createRequire } from 'node:module';
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), GAME = path.dirname(HERE), REPO = path.dirname(GAME);
const root = [path.join(GAME, 'node_modules'), path.join(REPO, 'twin', 'node_modules')].find((r) => existsSync(path.join(r, 'playwright')));
const { chromium } = createRequire(path.join(root, 'x.js'))('playwright');
const SHOTS = process.argv.includes('--shots');
const shotDir = path.join(GAME, 'screenshots'); if (SHOTS) mkdirSync(shotDir, { recursive: true });
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const report = { date: new Date().toISOString(), checks: [], pass: true };
const check = (name, ok, detail) => { report.checks.push({ name, ok: !!ok, detail }); if (!ok) report.pass = false; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); };

async function open(file, viewport = { width: 1600, height: 900 }) {
  const page = await browser.newPage({ viewport });
  const log = { errors: [], warnings: [], requests: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); if (m.type() === 'warning') log.warnings.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) log.requests.push(r.url()); });
  await page.goto(pathToFileURL(path.join(GAME, file)).href + (SHOTS ? '?shots=1' : ''));
  await page.waitForFunction(() => !!window.d2d && window.d2d.ready(), null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  return { page, log };
}
const hm = (m) => { m = Math.round(m); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------------ 1 + 2: timings
const { page, log } = await open('dist/door-to-destination-globe.html');
const data = JSON.parse(readFileSync(path.join(GAME, 'data', 'journeys.json'), 'utf8'));
const csv = readFileSync(path.join(REPO, 'timing-model', 'output', 'results.csv'), 'utf8').trim().split(/\r?\n/);
const head = csv[0].split(','); const col = (n) => head.indexOf(n);
const rows = csv.slice(1).map((l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; });
const pairIds = {}; for (const [k, t] of Object.entries(data.trips)) if (t.k === 'm') pairIds[t.pair] = k;
let worst = 0;
for (const r of rows) {
  const k = pairIds[r[col('id')]]; const t = data.trips[k];
  const fast = +r[col('t2075_fastest_min')], def = +r[col('default_min')];
  const jf = await page.evaluate(([o, d]) => window.d2d.journey(o, d, 'fastest').total, k.split('>'));
  const jd = await page.evaluate(([o, d]) => window.d2d.journey(o, d, 'default').total, k.split('>'));
  worst = Math.max(worst, Math.abs(jf - fast), Math.abs(jd - def));
}
check('12 model pairs: game times equal timing-model/output/results.csv (fastest and Hive default)', worst < 0.06, `largest difference ${worst.toFixed(3)} min (the CSV rounds to 0.1 min)`);
let mism = 0; const keys = Object.keys(data.trips);
const sums = await page.evaluate((keys) => keys.map((k) => { const [o, d] = k.split('>'); return window.d2d.journey(o, d, 'fastest').total; }), keys);
keys.forEach((k, i) => { if (Math.abs(sums[i] - data.trips[k].f.min) > 0.01) mism++; });
check(`all ${keys.length} Earth trips between ${data.places.length} places: leg sum equals the chain time the model gave`, mism === 0, `${mism} mismatches; ${data.no_chain.length} pairs have no chain in the model`);
{ const est = Object.values(data.trips).filter((t) => t.y.estimate).length, src = Object.values(data.trips).filter((t) => !t.y.estimate).length;
  const reach = data.places.map((p) => keys.filter((k) => k.startsWith(p.id + '>')).length), least = Math.min(...reach);
  check('any start, any destination: every place reaches at least 30 others; 2026 is sourced for the model pairs and an estimate elsewhere', least >= 30 && src === 24 && est === keys.length - 24, { fewest: least, sourced: src, estimates: est }); }
const sk = Object.keys(data.space); let smism = 0;
const ssum = await page.evaluate((keys) => keys.map((o) => window.d2d.journey(o, 'daedalus').total), sk);
sk.forEach((k, i) => { if (Math.abs(ssum[i] - data.space[k].min) > 0.01) smism++; });
check(`all ${sk.length} space trips: leg sum equals the exported total`, smism === 0);
{ // every airport serves spaceplanes: a station trip is one flight from the airport the traveller starts at
  const bad = sk.filter((k) => { const m = data.space[k].legs.map((i) => data.legs[i].mode); return m.filter((x) => x === 'DEP').length !== 1 || m.filter((x) => x === 'SP1O').length !== 1 || m.some((x) => ['SP1', 'HX5', 'QSA', 'ARR'].includes(x)); });
  check('station trips: every one of the places has one, and each is ONE spaceplane flight with no change of aircraft', bad.length === 0 && sk.length === data.places.length, { places: data.places.length, stationTrips: sk.length, withAConnection: bad.slice(0, 5) });
}
const shown = async (o, d, c) => { await page.evaluate(([o, d, c]) => window.d2d.plan(o, d, c), [o, d, c]); return page.evaluate(() => document.querySelector('#summary .big').textContent); };
const a = await shown('orseg', 'singapore', 'fastest'), b = await shown('orseg', 'singapore', 'default'), c = await shown('london', 'sydney', 'fastest');
const row = (id) => rows.find((r) => r[col('id')] === id), want = { a: row('1')[col('t2075_fastest_hm')], b: row('1')[col('default_hm')], c: row('2')[col('t2075_fastest_hm')] };
check(`headline times match the model's results file: Őrség → Singapore ${want.a} (SP-1) and ${want.b} (HX-5); London → Sydney ${want.c}`, a === want.a && b === want.b && c === want.c, { orseg_fastest: a, orseg_default: b, london_sydney: c });
if (SHOTS) { await page.evaluate(() => window.d2d.plan('paris', 'tokyo', 'fastest')); await page.waitForTimeout(3000); await page.screenshot({ path: path.join(shotDir, '01_globe_planner.png') }); }

// ------------------------------------------------------------------ 3: traffic rules
const rt = await page.evaluate(() => window.d2d.ruleTest(3600));
check('traffic rules: 1 h of simulated street traffic, 0 violations', rt.violations.length === 0 && rt.arrivals > 10, { checks: rt.checks, violations: rt.violations.length, departures: rt.departures, arrivals: rt.arrivals, podMinAccel: rt.podMinAcc, harshLimit: -3.2 });
report.ruleTest = rt;

// ------------------------------------------------------------------ 4: journeys end to end
async function playThrough(o, d, choice = 'fastest') {
  await page.evaluate(([o, d, c]) => { window.d2d.start(o, d, c); window.d2d.speed(8); }, [o, d, choice]);
  const scenes = new Set(); const t0 = Date.now();
  for (;;) {
    const s = await page.evaluate(() => window.d2d.state()); scenes.add(s.scene);
    if (s.ended || Date.now() - t0 > 240000) { return { ...s, scenes: [...scenes], seconds: (Date.now() - t0) / 1000 }; }
    await page.waitForTimeout(250);
  }
}
await page.evaluate(() => window.d2d.trace(true, true));      // from here on every frame is checked for pod jumps, camera snaps and overlapping pods
for (const [o, d, c] of [['orseg', 'singapore', 'fastest'], ['london', 'sydney', 'fastest'], ['zermatt', 'ollantaytambo', 'fastest'], ['orseg', 'singapore', 'default'], ['paris', 'tokyo', 'fastest'], ['new_york', 'daedalus', 'fastest'], ['nairobi', 'apollo', 'fastest']]) {
  const r = await playThrough(o, d, c);
  const expect = data.stations.some((s) => s.id === d) ? data.space[o].min : (c === 'default' && data.trips[`${o}>${d}`].d ? data.trips[`${o}>${d}`].d.min : data.trips[`${o}>${d}`].f.min);
  check(`plays end to end: ${o} → ${d} (${c})`, r.ended && Math.abs(r.sim - expect) < 0.01 && r.scenes.length >= 4 && r.scenes.includes('cruise'), { clock: r.clock, total: r.totalText, scenes: r.scenes.join(' '), seconds: r.seconds });
}
const tr = await page.evaluate(() => window.d2d.trace(true, false));
check('no jumps: in every shot of the played journeys the pod and the camera move continuously', tr.jumps.length === 0 && tr.frames > 2000, { frames: tr.frames, jumps: tr.jumps.slice(0, 8) });
check('no pod passes through another pod, or through the aircraft, during the played journeys', tr.touch.length === 0, { frames: tr.frames, overlaps: tr.touch.slice(0, 8) });
// the same overlap check, swept finely over the whole highway ride, the grid trunk and both Gate scenes
{
  const sweep = async (o, d, mode, scene) => page.evaluate(([o, d, mode, scene]) => { window.d2d.start(o, d, 'fastest'); if (!window.d2d.jumpTo(mode, 0)) return ['no such leg: ' + mode]; const out = []; for (let i = 0; i <= 1000; i++) for (const s of window.d2d.overlaps(scene, i / 1000)) if (out.length < 8) out.push(`${mode} p=${(i / 1000).toFixed(3)}: ${s}`); return out; }, [o, d, mode, scene]);
  const bad = [...await sweep('orseg', 'singapore', 'H', 'corridor'), ...await sweep('orseg', 'singapore', 'T', 'corridor'), ...await sweep('orseg', 'singapore', 'DEP', 'hub'), ...await sweep('orseg', 'singapore', 'ARR', 'hub'), ...await sweep('london', 'sydney', 'H', 'corridor')];
  const ex = await page.evaluate(() => ({ joiningOrLeaving: window.d2d._scenes.corridor.extras.length, podsOnTheHighway: window.d2d._scenes.corridor.fleet.n }));
  check('highway, grid trunk and Gate swept in 1,000 steps each: no two pods overlap, the pod keeps clear of the aircraft', bad.length === 0 && ex.joiningOrLeaving >= 6, { ...ex, overlaps: bad });
  await page.evaluate(() => window.d2d.exit());
}
// the interface: the speed dial must show a live speed in every mode, and the trip tiles must be filled
{
  const read = async (o, d, c, mode, p) => { await page.evaluate(([o, d, c, mode, p]) => { window.d2d.start(o, d, c); window.d2d.speed(1); window.d2d.jumpTo(mode, p); window.d2d.play(true); }, [o, d, c, mode, p]); await page.waitForTimeout(700);
    return page.evaluate(() => { const g = (id) => document.getElementById(id).textContent.trim(); window.d2d.play(false); return { speed: +g('gSpd').replace(/[^0-9.]/g, ''), height: g('gAlt') + ' ' + g('gAltU'), step: g('tLeg'), arrives: g('tEta'), energy: g('tEn'), now: g('lcPhase'), next: g('lcNext') }; }); };
  const want = [['orseg', 'singapore', 'fastest', 'A', .5, 200, 300], ['orseg', 'singapore', 'fastest', 'H', .55, 500, 600], ['orseg', 'singapore', 'fastest', 'T', .5, 200, 300], ['orseg', 'singapore', 'default', 'HX5', .5, 5000, 6000], ['orseg', 'singapore', 'fastest', 'SP1', .5, 15000, 28000], ['orseg', 'daedalus', 'fastest', 'SP1O', .9, 20000, 28000], ['orseg', 'daedalus', 'fastest', 'DOCK', .5, 27000, 28000]];
  const got = [], bad = [];
  for (const [o, d, c, mode, p, lo, hi] of want) { const r = await read(o, d, c, mode, p); got.push(`${mode} ${r.speed} km/h, ${r.height}`); if (!(r.speed >= lo && r.speed <= hi) || !r.step || !r.arrives || !r.energy || !r.now || !r.next) bad.push({ mode, ...r }); }
  check('interface: the speed dial shows a live speed in air, highway, trunk, hypersonic, spaceplane and orbit; height, step, arrival, energy and next step are filled', bad.length === 0, { readings: got, wrong: bad });
  await page.evaluate(() => window.d2d.exit());
}
// the pod's flight mechanism and the station's night
{
  const r = await page.evaluate(async () => {
    const d = window.d2d, wait = (ms) => new Promise((f) => setTimeout(f, ms)), pod = d._scenes.air.pod, fans = pod.userData.fans;
    d.start('orseg', 'singapore'); d.speed(1); d.jumpTo('A', .5); d.play(true); await wait(500);
    const out = fans.filter((f) => f.arm.visible).length, rotors = fans.reduce((n, f) => n + f.rotors.length, 0), blades = fans.reduce((n, f) => n + f.rotors.reduce((m, r) => m + r.blades.length, 0), 0), span = Math.max(...fans.map((f) => Math.abs(f.head.position.x))) * 2;
    const wheelsInAir = pod.userData.wheels.visible;
    const rings = []; pod.traverse((o) => { if (o.geometry && (o.geometry.type === 'TorusGeometry' || o.geometry.type === 'LatheGeometry')) rings.push(o.geometry.type); });
    d.jumpTo('H', .5); d.play(true); await wait(500); const hp = d._scenes.corridor.pod, stowed = hp.userData.fans.every((f) => !f.arm.visible && !f.head.visible), wheelsOnMaglev = hp.userData.wheels.visible;
    d.start('tokyo', 'daedalus'); d.speed(1); d.jumpTo('INSIDE', .5); d.play(true); await wait(500); const night = d._scenes.space.dayK, nClock = d._scenes.space.clock;
    d.start('orseg', 'daedalus'); d.speed(1); d.jumpTo('INSIDE', .5); d.play(true); await wait(500); const day = d._scenes.space.dayK, dClock = d._scenes.space.clock; d.play(false);
    return { armsOut: out, rotors, blades, spanM: +span.toFixed(2), ductRings: rings.length, stowedOnTheHighway: stowed, wheelsInAir, wheelsOnMaglev, stationNight: [nClock, +night.toFixed(2)], stationDay: [dClock, +day.toFixed(2)] };
  });
  check('pod: in air mode 4 arms are out with 8 open rotors of 3 blades and no duct rings; on the highway everything is stowed; no wheels show in the air or on the maglev', r.armsOut === 4 && r.rotors === 8 && r.blades === 24 && r.ductRings === 0 && r.stowedOnTheHighway && r.spanM > 2.6 && r.spanM < 3.2 && !r.wheelsInAir && !r.wheelsOnMaglev, r);
  check('station: the sky light is full by day and dims to moonlight at night (station time is Universal Time)', r.stationNight[1] < .1 && r.stationDay[1] > .9, { night: r.stationNight, day: r.stationDay });
  await page.evaluate(() => window.d2d.exit());
}
const rules2 = await page.evaluate(() => window.d2d.rules());
check('traffic rules during the played journeys: 0 violations', rules2.violations.length === 0, { checks: rules2.checks, violations: rules2.violations });

// ------------------------------------------------------------------ screenshots for the README
if (SHOTS) {
  const shot = async (o, d, mode, p, name, nth = 0, play = 1600, choice = 'fastest') => {
    await page.evaluate(([o, d, c]) => { window.d2d.start(o, d, c); window.d2d.speed(1); }, [o, d, choice]);
    await page.evaluate(([m, p, n]) => window.d2d.jumpTo(m, p, n), [mode, p, nth]);
    await page.evaluate(() => window.d2d.play(true)); await page.waitForTimeout(play); await page.evaluate(() => window.d2d.play(false));
    await page.waitForTimeout(300); await page.screenshot({ path: path.join(shotDir, name) });
  };
  await shot('orseg', 'sydney', 'DOOR', .2, '02_home_at_the_door.png', 0, 1200);
  await shot('orseg', 'sydney', 'DOOR', .75, '03_home_drive_to_the_pad.png', 0, 1000);
  await shot('orseg', 'sydney', 'A', .1, '04_air_mode_takeoff.png', 0, 1400);
  await shot('orseg', 'sydney', 'A', .55, '05_air_mode_cruise.png', 0, 1400);
  await shot('orseg', 'sydney', 'A', .9, '06_landing_beside_the_highway.png', 0, 900);
  await shot('orseg', 'sydney', 'H', .0, '07_pad_to_the_on_ramp.png', 0, 1300);
  await shot('orseg', 'sydney', 'H', .12, '08_on_ramp_queue.png', 0, 1300);
  await shot('orseg', 'sydney', 'H', .3, '09_speed_up_lane.png', 0, 1500);
  await shot('orseg', 'sydney', 'H', .55, '10_full_speed_lane_traffic.png', 0, 1800);
  await shot('orseg', 'sydney', 'H', .9, '11_off_ramp_to_the_gate.png', 0, 1500);
  await shot('orseg', 'sydney', 'DEP', .08, '12_gate_pod_arrives_at_the_stand.png', 0, 1300);
  await shot('orseg', 'sydney', 'DEP', .45, '13_gate_boarding.png', 0, 1500);
  await shot('orseg', 'sydney', 'DEP', .9, '14_gate_runway_takeoff.png', 0, 700);
  await shot('orseg', 'sydney', 'SP1', .0, '15_spaceplane_arc.png', 0, 700);
  await shot('orseg', 'sydney', 'SP1', .3, '15a_sp1_above_the_air.png', 0, 1500);
  await shot('orseg', 'singapore', 'HX5', .26, '16a_hx5_in_flight.png', 0, 1500, 'default');
  await shot('orseg', 'singapore', 'HX5', .5, '16_hx5_hypersonic.png', 0, 1500, 'default');
  await shot('orseg', 'singapore', 'T', .5, '17_grid_trunk.png', 0, 1500);
  await shot('orseg', 'new_york', 'ARRIVE', .12, '18_city_drive_by_day.png', 0, 3000);
  await page.evaluate(() => { window.d2d.start('orseg', 'new_york'); window.d2d.jumpTo('ARRIVE', .3); window.d2d.speed(2); window.d2d.play(true); });
  await page.waitForFunction(() => window.d2d._scenes.street.self.phase === 'arrive' && window.d2d._scenes.street.self.pullT > 5.2, null, { timeout: 90000 }).catch(() => {});
  await page.evaluate(() => window.d2d.play(false)); await page.waitForTimeout(300); await page.screenshot({ path: path.join(shotDir, '19_destination_door.png') });
  await shot('zermatt', 'ollantaytambo', 'A', .9, '20a_inbound_hop_lands_in_the_village.png', 1, 900);
  await shot('zermatt', 'ollantaytambo', 'ARRIVE', .95, '20b_village_door.png', 0, 1500);
  await shot('orseg', 'daedalus', 'SP1O', .08, '20c_one_flight_to_the_ring.png', 0, 1500);
  await shot('orseg', 'daedalus', 'SP1O', .5, '20_straight_up_to_the_station.png', 0, 1500);
  await shot('orseg', 'daedalus', 'DOCK', .12, '21_station_exterior.png', 0, 1800);
  await shot('orseg', 'daedalus', 'DOCK', .62, '22_station_docking.png', 0, 1800);
  await shot('orseg', 'daedalus', 'INSIDE', .45, '23_station_harbour_town.png', 0, 1500);
  await shot('orseg', 'daedalus', 'INSIDE', .84, '24_station_inside.png', 0, 1500);
  await shot('tokyo', 'daedalus', 'INSIDE', .7, '24a_station_at_night.png', 0, 1500);
  await shot('orseg', 'sydney', 'A', .12, '04a_roof_rotors_deploy.png', 0, 600);
  await page.evaluate(() => { window.d2d.exit(); window.d2d.plan('nairobi', 'apollo'); }); await page.waitForTimeout(3000); await page.screenshot({ path: path.join(shotDir, '25_six_stations_planner.png') });
}
{
  await page.evaluate(() => window.d2d.quality('auto'));
  const slow = [];
  for (const [o, d, mode, pp] of [['orseg', 'sydney', 'DOOR', .3], ['orseg', 'sydney', 'STREETS', .3], ['orseg', 'singapore', 'A', .5], ['orseg', 'singapore', 'H', .1], ['orseg', 'singapore', 'H', .55], ['orseg', 'singapore', 'T', .5], ['orseg', 'singapore', 'DEP', .4], ['orseg', 'singapore', 'SP1', .3], ['orseg', 'daedalus', 'SP1O', .45], ['orseg', 'daedalus', 'DOCK', .2], ['orseg', 'daedalus', 'INSIDE', .5]]) {
    await page.evaluate(([o, d, m, p]) => { window.d2d.start(o, d); window.d2d.jumpTo(m, p); window.d2d.play(true); window.d2d.speed(.25); window.d2d.perf(true); }, [o, d, mode, pp]);
    await page.waitForTimeout(1500); let r = await page.evaluate(() => window.d2d.perf(true));
    // other programs on the machine can steal a second: a slow sample is measured once more before it counts
    if (r.fps < 30 || r.worstMs > 250) { await page.waitForTimeout(2500); r = await page.evaluate(() => window.d2d.perf(true)); }
    if (r.fps < 30 || r.worstMs > 250) slow.push(`${mode} ${r.fps} fps, worst frame ${r.worstMs} ms`);
  }
  check('frame rate: every scene holds 30 frames a second or more, with no stall over 0.25 s', slow.length === 0, slow);
}
check('no console errors or warnings (self-contained build)', log.errors.length === 0 && log.warnings.length === 0, { errors: log.errors.slice(0, 5), warnings: log.warnings.slice(0, 5) });
check('no network requests (self-contained build, from disk)', log.requests.length === 0, log.requests.slice(0, 5));
await page.close();

// ------------------------------------------------------------------ phone layout
{
  const { page: m, log: ml } = await open('dist/door-to-destination-globe.html', { width: 390, height: 844 });
  await m.evaluate(() => window.d2d.plan('orseg', 'daedalus')); await m.waitForTimeout(1500);
  if (SHOTS) await m.screenshot({ path: path.join(shotDir, '26_phone_planner.png') });
  await m.evaluate(() => { window.d2d.start('orseg', 'singapore'); window.d2d.jumpTo('H', .6); window.d2d.play(true); }); await m.waitForTimeout(1500);
  if (SHOTS) await m.screenshot({ path: path.join(shotDir, '27_phone_playing.png') });
  const over = await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('phone layout (390 × 844): no horizontal overflow, no errors', over && ml.errors.length === 0, { errors: ml.errors.slice(0, 3) });
  await m.close();
}
// ------------------------------------------------------------------ 5: CDN build
{
  const { page: p2, log: l2 } = await open('index.html').catch((e) => ({ page: null, log: { errors: ['could not open: ' + e.message], requests: [] } }));
  if (p2) {
    const ok = await p2.evaluate(() => !!window.d2d && document.querySelectorAll('.glabel').length > 10);
    const cdnOnly = l2.requests.every((u) => u.startsWith('https://cdn.jsdelivr.net/npm/three@0.170.0/'));
    check('index.html: three.js from the pinned CDN (SRI), no other requests, no errors', ok && cdnOnly && l2.errors.length === 0, { requests: l2.requests, errors: l2.errors.slice(0, 3) });
    await p2.close();
  } else check('index.html loads', false, l2.errors);
}
await browser.close();
writeFileSync(path.join(HERE, 'test-report.json'), JSON.stringify(report, null, 2));
console.log(report.pass ? '\nALL CHECKS PASS' : '\nSOME CHECKS FAILED'); process.exit(report.pass ? 0 : 1);
