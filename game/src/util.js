import * as THREE from 'three';
import MODELS from '../data/assets.json';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const smoother = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
export const easeInOut = (x) => { x = clamp(x, 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
export const DEG = Math.PI / 180;
export const KMH = (k) => k / 3.6;

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function std(color, rough = .8, metal = 0, extra = {}) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra));
}
export function basic(color, extra = {}) {
  return new THREE.MeshBasicMaterial(Object.assign({ color, toneMapped: false }, extra));
}
export function mesh(geo, mat, x = 0, y = 0, z = 0, parent = null, cast = false, recv = false) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = recv;
  if (parent) parent.add(m); return m;
}
export function box(w, h, d, mat, x, y, z, parent, cast, recv) {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent, cast, recv);
}
export function canvasTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c;
}

export const FONT = "Bahnschrift, 'Segoe UI Variable Display', 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif";

// a crisp text label as a sprite (world-space size); used for airspace layers and scene signs
export function textSprite(lines, opts = {}) {
  const { size = 1, color = '#e8f4ff', sub = '#8fb3cc', bg = 'rgba(8,18,32,0.72)', accent = '#4fd8ff', pad = 22 } = opts; let w = opts.w || 640;
  const L = Array.isArray(lines) ? lines : [lines];
  { // widen the label if a line would be cut off at the right edge
    const m = document.createElement('canvas').getContext('2d'); let need = 0;
    L.forEach((s, i) => { m.font = (i === 0 ? '600 40px ' : '400 32px ') + FONT; need = Math.max(need, m.measureText(s).width + 26 + 30); });
    if (need > w) w = Math.ceil(need / 16) * 16;
  }
  const h = 64 + (L.length - 1) * 44 + pad;
  const c = makeCanvas(w, h, (x) => {
    x.fillStyle = bg; roundRect(x, 0, 0, w, h, 18); x.fill();
    x.fillStyle = accent; x.fillRect(0, 12, 6, h - 24);
    x.textBaseline = 'top';
    L.forEach((s, i) => {
      x.font = (i === 0 ? '600 40px ' : '400 32px ') + FONT;
      x.fillStyle = i === 0 ? color : sub; x.fillText(s, 26, 14 + (i === 0 ? 0 : 6) + i * 44);
    });
  });
  const tex = canvasTex(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  sp.scale.set(size * w / h, size, 1); sp.userData.aspect = w / h; return sp;
}
export function roundRect(x, X, Y, W, H, r) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r);
  x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
}

// a soft studio environment for metal and glass (no image files)
export function studioEnv(renderer, opts = {}) {
  const { top = 0xe4edf5, horizon = 0x6d8fb3, ground = 0x23262a, mid = 0x9a9c9e } = opts;
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), sg = new THREE.SphereGeometry(50, 48, 24), pa = sg.attributes.position, col = [];
  const ca = new THREE.Color(), cb = new THREE.Color();
  for (let i = 0; i < pa.count; i++) {
    const y = pa.getY(i) / 50;
    if (y >= 0) { ca.setHex(top); cb.setHex(horizon); ca.lerp(cb, Math.pow(1 - y, 3)); } else { ca.setHex(mid); cb.setHex(ground); ca.lerp(cb, Math.pow(-y, .45)); }
    col.push(ca.r, ca.g, ca.b);
  }
  sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  es.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lm = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const [x, y, z, w, h] of [[0, 34, 0, 70, 7], [34, 12, -18, 5, 26], [-30, 10, 24, 5, 22], [0, 6, -40, 40, 3]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lm); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m);
  }
  const t = pm.fromScene(es, .03).texture; pm.dispose(); return t;
}

export function fmtHM(min) {
  const m = Math.round(min); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d} d ${h} h ${String(mm).padStart(2, '0')}`;
  return `${h} h ${String(mm).padStart(2, '0')}`;
}
export function fmtClock(min) {
  const s = Math.floor(min * 60); const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const core = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  return d > 0 ? `${d}d ${core}` : core;
}
export const fmtInt = (n) => Math.round(n).toLocaleString('en-GB');
export function fmtKwh(k) {
  if (k >= 1000) return `${(k / 1000).toLocaleString('en-GB', { maximumFractionDigits: k >= 10000 ? 0 : 1 })} MWh`;
  return `${k.toLocaleString('en-GB', { maximumFractionDigits: k >= 100 ? 0 : 1 })} kWh`;
}

// lat/lon (degrees) to a unit-sphere vector; +Y is north, lon 0 faces +Z
export function ll2v(lat, lon, r = 1, out = new THREE.Vector3()) {
  const la = lat * DEG, lo = lon * DEG;
  return out.set(r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo));
}
export function v2ll(v) {
  const r = v.length(); return [Math.asin(v.y / r) / DEG, Math.atan2(v.x, v.z) / DEG];
}
export function gcKm(a, b) {
  const R = 6371, p1 = a[0] * DEG, p2 = b[0] * DEG, dp = p2 - p1, dl = (b[1] - a[1]) * DEG;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ---- shared scenery: soft clouds, and crowds of simple figures (instanced, so they cost one draw call)
let _cloudTex = null;
export function cloudTexture() {
  if (_cloudTex) return _cloudTex; const r = mulberry32(19);
  return (_cloudTex = canvasTex(makeCanvas(256, 128, (x) => { for (let i = 0; i < 18; i++) { const cx = 40 + r() * 176, cy = 46 + r() * 36, rad = 20 + r() * 32, g = x.createRadialGradient(cx, cy, 2, cx, cy, rad); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); } })));
}
export function addClouds(parent, n, cx, spanX, spanZ, y0, y1, size, seed = 3) {
  const r = mulberry32(seed), out = [], mat = new THREE.SpriteMaterial({ map: cloudTexture(), transparent: true, opacity: .8, depthWrite: false, fog: false });
  for (let i = 0; i < n; i++) { const s = new THREE.Sprite(mat), k = size * (.6 + r() * .9); s.position.set(cx + (r() - .5) * spanX, y0 + r() * (y1 - y0), (r() - .5) * spanZ); s.scale.set(k, k * .45, 1); parent.add(s); out.push(s); }
  return out;
}
// ---- models made in Blender (tools/blender_assets.py): triangles with baked ambient-occlusion colours
const _assets = new Map();
const b64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
export function asset(name) {
  if (_assets.has(name)) return _assets.get(name);
  const a = MODELS.assets[name]; if (!a) throw new Error('no such model: ' + name);
  const pi = new Int16Array(b64(a.p).buffer), pos = new Float32Array(pi.length); for (let i = 0; i < pi.length; i++) pos[i] = pi[i] * a.s;
  const cu = b64(a.c), col = new Float32Array(cu.length); for (let i = 0; i < cu.length; i++) col[i] = Math.pow(cu[i] / 255, 2.2);   // display values to linear light
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b64(a.nm).buffer), 3, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere(); _assets.set(name, g); return g;
}
/** Leaves: a matt material that takes the model's baked shading. The colour is lifted a little, since the shading darkens it. */
export function leafMat(hex, rough = .9) { const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, vertexColors: true }); m.color.multiplyScalar(1.45); return m; }
let _towerM = null;
/** Towers of a 2075 city, drawn as instances of the three Blender models. list: [x, z, height, kind 0..2, turn]. */
export function addTowers(parent, list, env) {
  if (!_towerM) _towerM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, metalness: .35, envMap: env, envMapIntensity: .9 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), out = [];
  for (let k = 0; k < 3; k++) { const L = list.filter((t) => t[3] === k); if (!L.length) continue; const im = new THREE.InstancedMesh(asset('tower' + k), _towerM, L.length);
    L.forEach(([x, z, h, , turn = 0], i) => { m4.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(h, h, h)); im.setMatrixAt(i, m4); }); im.frustumCulled = false; parent.add(im); out.push(im); }
  return out;
}
/** Humanoid helper robots standing at their posts: spots are [x, y, z, turn]. */
export function addRobots(parent, spots) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .25 }), n = spots.length, body = new THREE.InstancedMesh(asset('robot'), mat, n), head = new THREE.InstancedMesh(asset('robothead'), mat, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  spots.forEach(([x, y, z, turn = 0], i) => { q.setFromAxisAngle(up, turn); m4.compose(new THREE.Vector3(x, y + .85, z), q, one); body.setMatrixAt(i, m4); m4.compose(new THREE.Vector3(x, y + 1.68, z), q, one); head.setMatrixAt(i, m4); });
  body.castShadow = true; for (const im of [body, head]) { im.frustumCulled = false; parent.add(im); } return body;
}
/** A hologram: light drawn in the air, with no panel behind it. */
export function holo(lines, { size = 3, color = '#7fe6ff', w = 640 } = {}) {
  const h = 70 + lines.length * 58, c = makeCanvas(w, h, (x) => {
    x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = color; x.shadowBlur = 18; x.fillStyle = color; x.strokeStyle = color;
    lines.forEach((s, i) => { x.font = `${i ? 500 : 700} ${i ? 34 : 50}px Bahnschrift, "Segoe UI", system-ui, sans-serif`; x.fillText(s, w / 2, 48 + i * 58); });
    x.lineWidth = 3; x.globalAlpha = .8; x.beginPath(); x.moveTo(20, 8); x.lineTo(w - 20, 8); x.moveTo(20, h - 8); x.lineTo(w - 20, h - 8); x.stroke();
    for (const [ax, ay] of [[20, 8], [w - 20, 8], [20, h - 8], [w - 20, h - 8]]) { x.beginPath(); x.arc(ax, ay, 5, 0, 7); x.fill(); }
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: .95 }));
  s.scale.set(size * w / h, size, 1); return s;
}
/** A few travellers who can walk. put(i, x, y, z, t) places one, with a small step bob; hide(i) takes one away (aboard, or indoors); commit() uploads. */
export function makeWalkers(parent, n, seed = 7) {
  // Each traveller turns to face the way they walk and steps through a walk cycle (Blender poses: stride, passing,
  // the other stride, passing), paced by the distance walked; standing still, they stand.
  const r = mulberry32(seed), mat = new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true });
  const poses = ['walkA', 'person0', 'walkB'].map((k) => new THREE.InstancedMesh(asset(k), mat, n)), head = new THREE.InstancedMesh(asset('head'), new THREE.MeshStandardMaterial({ color: 0xe6c3a0, roughness: .8, vertexColors: true }), n);
  const bag = new THREE.InstancedMesh(new THREE.BoxGeometry(.3, .42, .2), new THREE.MeshStandardMaterial({ color: 0x39434d, roughness: .6 }), n);
  const all = [...poses, head, bag], m4 = new THREE.Matrix4(), z4 = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const cols = [0x2f4b6e, 0x8c3b3b, 0x3b6e4f, 0x6b5b8c, 0xc08a3e, 0xd9d2c4, 0x1f6f8b], small = [], st = [];
  for (let i = 0; i < n; i++) { c.setHex(cols[Math.floor(r() * cols.length)]).multiplyScalar(1.5); for (const p of poses) p.setColorAt(i, c); small.push(i === n - 1 && n > 2 ? .72 : 1); st.push({ x: NaN, z: NaN, yaw: 0, d: 0, still: 1 }); for (const im of all) im.setMatrixAt(i, z4); }   // the last of three or more is a child
  for (const im of all) { im.castShadow = true; im.frustumCulled = false; parent.add(im); }
  return {
    n,
    put(i, x, y, z, t = 0) {
      const k = small[i], s = st[i], dx = x - s.x, dz = z - s.z, step = Number.isNaN(dx) ? 0 : Math.hypot(dx, dz);
      if (step > .004 && step < 3) { const want = Math.atan2(dx, dz); let dy = want - s.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s.yaw += dy * Math.min(1, .35 + step * 2); s.d += step; s.still = 0; } else s.still = Math.min(1, s.still + .08);
      s.x = x; s.z = z;
      const moving = s.still < .5, ph = moving ? Math.floor(s.d / (.36 * k)) % 4 : 1, pose = ph === 0 ? 0 : ph === 2 ? 2 : 1, bob = moving ? Math.abs(Math.sin(s.d / (.36 * k) * Math.PI)) * .03 : 0;
      q.setFromAxisAngle(up, s.yaw); sc.set(k, k, k);
      poses.forEach((p, j) => { if (j === pose) { m4.compose(v.set(x, y + .85 * k + bob, z), q, sc); p.setMatrixAt(i, m4); } else p.setMatrixAt(i, z4); });
      m4.compose(v.set(x, y + 1.68 * k + bob, z), q, sc); head.setMatrixAt(i, m4);
      if (k < 1) bag.setMatrixAt(i, z4); else { v.set(.34, .5 - .85, 0).applyQuaternion(q); m4.compose(v.set(x + v.x, y + .5 * k + bob, z + v.z), q, sc.set(1, 1, 1)); bag.setMatrixAt(i, m4); }
    },
    hide(i) { for (const im of all) im.setMatrixAt(i, z4); st[i].x = NaN; },
    commit() { for (const im of all) im.instanceMatrix.needsUpdate = true; },
  };
}
export function addPeople(parent, spots, seed = 5) {
  const r = mulberry32(seed), n = spots.length, body = new THREE.InstancedMesh(asset('person0'), new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true }), n), head = new THREE.InstancedMesh(asset('head'), new THREE.MeshStandardMaterial({ color: 0xe6c3a0, roughness: .8, vertexColors: true }), n), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  const m4 = new THREE.Matrix4(), c = new THREE.Color(), cols = [0x2f4b6e, 0x8c3b3b, 0x3b6e4f, 0x6b5b8c, 0xc08a3e, 0x4a4f55, 0xd9d2c4, 0x1f6f8b];
  spots.forEach(([x, y, z], i) => { q.setFromAxisAngle(up, (i * 2.4) % 6.283); m4.compose(new THREE.Vector3(x, y + .85, z), q, one); body.setMatrixAt(i, m4); body.setColorAt(i, c.setHex(cols[Math.floor(r() * cols.length)]).multiplyScalar(1.5)); m4.compose(new THREE.Vector3(x, y + 1.68, z), q, one); head.setMatrixAt(i, m4); });
  body.castShadow = true; parent.add(body, head); return body;
}

/** A critically damped spring towards target (x and v are Vector3s, changed in place): it starts and stops without a
 *  kick, so a camera that changes shot glides instead of jumping into motion. w: stiffness (about 2-4 for cameras). */
export function spring(x, v, target, w, dt) {
  const n = Math.max(1, Math.ceil(dt / .016)), h = dt / n;
  for (let i = 0; i < n; i++) { v.x += (w * w * (target.x - x.x) - 2 * w * v.x) * h; v.y += (w * w * (target.y - x.y) - 2 * w * v.y) * h; v.z += (w * w * (target.z - x.z) - 2 * w * v.z) * h; x.x += v.x * h; x.y += v.y * h; x.z += v.z * h; }
  return x;
}
