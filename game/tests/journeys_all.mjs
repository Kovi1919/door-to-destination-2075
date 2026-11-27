// Full journey test (concept 2075, simulated): plays one journey for every distinct sequence of steps that the timing
// model's export contains (45 at the time of writing: every Earth trip pattern and every station-trip pattern), end to
// end, and checks the seams between scenes as well as each scene on its own:
//   - a city drive that hands over to the high-speed road, the grid trunk or the airport ends inside the port gate
//     (never in the middle of town);
//   - where the pod carries the travellers on both sides of a cut, its speed is continuous (within 45 km/h: a pod that has just landed on the port pad rolls off at 40);
//   - no jump of the pod or the camera within a shot, no pod through another pod, no traffic-rule violation;
//   - the clock ends on the model's total; no console errors.
//   node game/tests/journeys_all.mjs [--speed 6]
import { createRequire } from 'node:module';
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), GAME = path.dirname(HERE), REPO = path.dirname(GAME);
const root = [path.join(GAME, 'node_modules'), path.join(REPO, 'twin', 'node_modules')].find((r) => existsSync(path.join(r, 'playwright')));
const { chromium } = createRequire(path.join(root, 'x.js'))('playwright');
const SPEED = +(process.argv[process.argv.indexOf('--speed') + 1] || 6) || 6;
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

// one journey per distinct sequence of steps in the export
const D = JSON.parse(readFileSync(path.join(GAME, 'data', 'journeys.json'), 'utf8'));
const seen = new Map();
for (const [k, t] of Object.entries(D.trips)) for (const [c, name] of [['f', 'fastest'], ['d', 'default']]) {
  if (!t[c]) continue; const s = t[c].legs.map((i) => D.legs[i].mode).join(' ');
  if (!seen.has(s)) seen.set(s, [...k.split('>'), name]);
}
for (const [o, s] of Object.entries(D.space)) { const q = 'SPACE ' + s.legs.map((i) => (typeof i === 'number' ? D.legs[i] : i).mode).join(' '); if (!seen.has(q)) seen.set(q, [o, D.stations[0].id, 'fastest']); }
const cases = [...seen.entries()].map(([seq, [o, d, c]]) => ({ o, d, c, seq }));

const browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.goto(pathToFileURL(path.join(GAME, 'dist', 'door-to-destination-globe.html')).href);
await page.waitForFunction(() => window.d2d && window.d2d.ready(), null, { timeout: 90000 });

const POD = new Set(['street', 'corridor', 'air']);
const out = [];
for (const k of cases) {
  const r = await page.evaluate(async ([o, d, c, speed]) => {
    const X = window.d2d; X.seams(true); X.trace(true, true); X.start(o, d, c); X.speed(speed); X.play(true);
    const t0 = performance.now(); while (!X.state().ended && performance.now() - t0 < 240000) await new Promise((r) => setTimeout(r, 100));
    const s = X.state(), tr = X.trace(true, false), rules = X.rules();
    return { ended: s.ended, sim: s.sim, total: s.total, seams: X.seams(true), jumps: tr.jumps, touch: tr.touch, frames: tr.frames, violations: rules.violations.length };
  }, [k.o, k.d, k.c, SPEED]);
  const bad = [];
  if (!r.ended) bad.push('did not finish'); else if (Math.abs(r.sim - r.total) > .01) bad.push(`clock ${r.sim.toFixed(2)} vs total ${r.total.toFixed(2)}`);
  for (const s of r.seams) {
    if (s.inPort === false) bad.push(`${s.from} → ${s.to}: the pod was not inside the port when the city drive ended`);
    const [, fs] = s.from.split('/'), [tm, ts] = s.to.split('/');
    const podBoth = POD.has(fs) && (POD.has(ts) || (ts === 'hub' && tm === 'DEP'));
    if (podBoth && s.vEnd != null && s.vStart != null && Math.abs(s.vEnd - s.vStart) > 45) bad.push(`${s.from} → ${s.to}: speed ${Math.round(s.vEnd)} → ${Math.round(s.vStart)} km/h`);
  }
  if (r.jumps.length) bad.push(...r.jumps.slice(0, 3)); if (r.touch.length) bad.push(...r.touch.slice(0, 3)); if (r.violations) bad.push(`${r.violations} traffic-rule violations`);
  out.push({ ...k, ok: bad.length === 0, bad, seams: r.seams, frames: r.frames });
  console.log(`${bad.length ? 'FAIL' : 'PASS'}  ${k.o} → ${k.d} (${k.c}): ${k.seq}${bad.length ? '  ' + JSON.stringify(bad) : ''}`);
}
if (errors.length) console.log('FAIL  console errors', JSON.stringify(errors.slice(0, 5)));
const okN = out.filter((x) => x.ok).length;
console.log(`${okN}/${out.length} journey patterns pass; ${out.reduce((n, x) => n + x.seams.length, 0)} seams checked`);
writeFileSync(path.join(HERE, 'journeys_all_report.json'), JSON.stringify({ date: new Date().toISOString(), speed: SPEED, cases: out, errors }, null, 1));
await browser.close();
process.exit(okN === out.length && !errors.length ? 0 : 1);
