// Frame-rate probe: node game/tests/perf.mjs [width height deviceScaleFactor]
// Plays each kind of scene for 3 s in real Chrome (GPU on) and prints frames per second and JS time per frame.
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { existsSync } from 'node:fs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), GAME = path.dirname(HERE), REPO = path.dirname(GAME);
const root = [path.join(GAME, 'node_modules'), path.join(REPO, 'twin', 'node_modules')].find((r) => existsSync(path.join(r, 'playwright')));
const { chromium } = createRequire(path.join(root, 'x.js'))('playwright');
const [W, H, DSF] = [+(process.argv[2] || 1600), +(process.argv[3] || 1000), +(process.argv[4] || 2)];
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(existsSync);
const b = await chromium.launch({ executablePath: chrome, headless: false, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', `--window-size=${W},${H}`] });
const page = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
const t0 = Date.now();
await page.goto(pathToFileURL(path.join(GAME, 'dist', 'door-to-destination-globe.html')).href + (process.env.D2D_QUERY ? '?' + process.env.D2D_QUERY : '')); await page.waitForFunction(() => !!window.d2d); const tGlobe = Date.now() - t0; await page.waitForFunction(() => window.d2d.ready(), null, { timeout: 60000 });
console.log(`viewport ${W}x${H} @${DSF}x · globe up in ${tGlobe} ms, all scenes ready in ${Date.now() - t0} ms`);
const probe = async (name) => { await page.evaluate(() => window.d2d.perf(true)); await page.waitForTimeout(3000); const r = await page.evaluate(() => window.d2d.perf(true)); console.log(name.padEnd(22), `${String(r.fps).padStart(6)} fps  js ${String(r.jsMs).padStart(5)} ms  worst ${String(r.worstMs).padStart(6)} ms  calls ${String(r.calls).padStart(4)}  tris ${String(r.tris).padStart(8)}  buffer ${r.buffer.join('x')} (pr ${r.pixelRatio})`); return r; };
await page.waitForTimeout(1500); await probe('planner globe');
for (const [o, d, mode, p, name] of [['csorvas', 'sydney', 'DOOR', .3, 'door'], ['csorvas', 'sydney', 'STREETS', .3, 'city street'], ['csorvas', 'singapore', 'A', .5, 'air cruise'], ['csorvas', 'singapore', 'H', .1, 'on-ramp'], ['csorvas', 'singapore', 'H', .55, 'highway'], ['csorvas', 'singapore', 'T', .5, 'grid trunk'], ['csorvas', 'singapore', 'DEP', .4, 'gate'], ['csorvas', 'singapore', 'SP1', .3, 'in flight'], ['csorvas', 'singapore', 'SP1', .7, 'globe flight'], ['csorvas', 'daedalus', 'DOCK', .2, 'station outside'], ['csorvas', 'daedalus', 'INSIDE', .5, 'station inside']]) {
  await page.evaluate(([o, d, m, p]) => { window.d2d.start(o, d); window.d2d.jumpTo(m, p); window.d2d.play(true); window.d2d.speed(.25); }, [o, d, mode, p]);
  await page.waitForTimeout(600); await probe(name);
}
await b.close();
