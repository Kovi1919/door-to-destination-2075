// Build the game: game/index.html (three.js r170 from a pinned CDN with SRI) and
// game/dist/door-to-destination-globe.html (everything inlined; opens from disk, no network).
//   node game/tools/build.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME = path.dirname(HERE), REPO = path.dirname(GAME);
// esbuild and three: from game/node_modules if present, else the twin's (same repo, same pinned versions)
const roots = [path.join(GAME, 'node_modules'), path.join(REPO, 'twin', 'node_modules')];
const root = roots.find((r) => existsSync(path.join(r, 'esbuild')) && existsSync(path.join(r, 'three')));
if (!root) { console.error('Need esbuild and three: run `npm install` in game/ (or in twin/).'); process.exit(1); }
const require = createRequire(path.join(root, 'x.js'));
const esbuild = require('esbuild');
const threePkg = JSON.parse(readFileSync(path.join(root, 'three', 'package.json'), 'utf8'));
const threeMin = readFileSync(path.join(root, 'three', 'build', 'three.module.min.js'));
const sri = 'sha384-' + createHash('sha384').update(threeMin).digest('base64');
const cdn = `https://cdn.jsdelivr.net/npm/three@${threePkg.version}/build/three.module.min.js`;

const tpl = readFileSync(path.join(GAME, 'src', 'index.template.html'), 'utf8');
const css = readFileSync(path.join(GAME, 'src', 'style.css'), 'utf8');
async function bundle(external) {
  const r = await esbuild.build({
    entryPoints: [path.join(GAME, 'src', 'main.js')], bundle: true, format: 'esm', minify: true, write: false,
    external: external ? ['three'] : [], nodePaths: [root], alias: { 'three-addons': path.join(root, 'three', 'examples', 'jsm') }, loader: { '.json': 'json' }, target: 'es2020', legalComments: 'none',
  });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\/script');
}
const fill = (js, importmap) => tpl.replace('/*STYLE*/', () => css).replace('<!--IMPORTMAP-->', () => importmap).replace('/*SCRIPT*/', () => js);
const im = `<script type="importmap">${JSON.stringify({ imports: { three: cdn }, integrity: { [cdn]: sri } })}</script>`;
const a = fill(await bundle(true), im);
writeFileSync(path.join(GAME, 'index.html'), a);
const b = fill(await bundle(false), '');
mkdirSync(path.join(GAME, 'dist'), { recursive: true });
writeFileSync(path.join(GAME, 'dist', 'door-to-destination-globe.html'), b);
console.log(`three ${threePkg.version} (${cdn}, ${sri})`);
console.log(`index.html ${(a.length / 1e6).toFixed(2)} MB · dist/door-to-destination-globe.html ${(b.length / 1e6).toFixed(2)} MB`);
