// Long-haul aircraft, built in code. All face +X (nose at +X), stand on their wheels on y = 0. Units: metres.
//   HX-5      Mach 5 hydrogen airliner, 300 seats, 110 m: a flat waverider body, delta wing, twin fins, combined-cycle
//             engines in a box under the body.
//   QSA-2075  supersonic airliner, 96 seats, 76 m: a slender body, cranked-arrow wing, two engines, one fin.
//   SP-1      aircraft-like runway spaceplane, 200 seats, 78 m (SP-1/O: orbital variant, 100 seats, nose docking port):
//             a blended double-delta with a dark heat-shield underside, twin canted fins and three aft engines.
// Each model is a handful of merged meshes: lofted hull, airfoil-section wings and fins, windows that follow the hull,
// cockpit glazing, livery lines, engines, navigation lights and retractable landing gear (userData.gear).
import * as THREE from 'three';
import { V3, std, basic, clamp, makeCanvas, canvasTex } from './util.js';

// ---- merged-geometry builder
function mergeGeos(gs) {
  let n = 0; const parts = gs.map((g) => { const x = g.index ? g.toNonIndexed() : g; if (!x.attributes.normal) x.computeVertexNormals(); n += x.attributes.position.count; return x; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const x of parts) { pos.set(x.attributes.position.array, o * 3); nor.set(x.attributes.normal.array, o * 3); o += x.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return g;
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
const TM = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V3(1, 1, 1));
class Parts {
  constructor() { this.m = new Map(); }
  add(key, geo, m4) { if (m4) geo.applyMatrix4(m4); if (!this.m.has(key)) this.m.set(key, []); this.m.get(key).push(geo); return this; }
  box(key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(key, new THREE.BoxGeometry(w, h, d), TM(x, y, z, rx, ry, rz)); }
  cyl(key, r0, r1, len, x, y, z, seg = 16, axis = 'x') { const g = new THREE.CylinderGeometry(r0, r1, len, seg); if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); return this.add(key, g, TM(x, y, z)); }
  into(group, mats, shadow) { for (const [k, gs] of this.m) { const m = new THREE.Mesh(mergeGeos(gs), mats[k]); m.castShadow = !!shadow && k !== 'glow'; group.add(m); } return group; }
}

// ---- a lofted hull: stations [x, halfWidth, halfHeight, yCentre, nTop, nBottom], superellipse sections
function hull(st) {
  const X = st.map((s) => s[0]);
  const at = (x) => {
    let i = 0; while (i < X.length - 2 && x > X[i + 1]) i++;
    const a = st[i], b = st[i + 1], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1), k = t * t * (3 - 2 * t), L = (j) => a[j] + (b[j] - a[j]) * k;
    return { hw: L(1), hh: L(2), yc: L(3), nt: L(4), nb: L(5) };
  };
  const pt = (x, a, out = V3(), s = 1) => { const S = at(x), c = Math.cos(a), sn = Math.sin(a), n = sn >= 0 ? S.nt : S.nb, e = 2 / n; return out.set(x, S.yc + S.hh * s * Math.sign(sn) * Math.pow(Math.abs(sn), e), S.hw * s * Math.sign(c) * Math.pow(Math.abs(c), e)); };
  // the part of the surface between angles a0..a1 (0 = +z side, pi/2 = top, 3pi/2 = bottom) and x0..x1
  const patch = (a0, a1, x0 = X[0], x1 = X[X.length - 1], nx = 48, na = 20, scale = 1) => {
    const p = [], ix = [], v = V3();
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= na; j++) { pt(x0 + (x1 - x0) * i / nx, a0 + (a1 - a0) * j / na, v, scale); p.push(v.x, v.y, v.z); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + 1, c = a + na + 1, d = c + 1; ix.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  };
  // half-width of the hull at height y (for windows, doors and wing roots)
  const zAt = (x, y) => { const S = at(x), up = y >= S.yc, f = clamp(Math.abs(y - S.yc) / S.hh, 0, 1), n = up ? S.nt : S.nb; return S.hw * Math.pow(1 - Math.pow(f, n), 1 / n); };
  return { at, pt, patch, zAt, x0: X[0], x1: X[X.length - 1] };
}
// a row of windows that follows the hull, on both sides: rounded panes, each in a thin metal frame, every vertex on the hull
function windows(P, H, x0, x1, y, step = 1.5, w = .75, h = .42) {
  const pane = (cx, s, ww, hh, lift) => {
    const r = Math.min(ww, hh) * .42, pts = [[cx, y]];
    for (const [qx, qy, a0] of [[ww / 2 - r, hh / 2 - r, 0], [-ww / 2 + r, hh / 2 - r, Math.PI / 2], [-ww / 2 + r, -hh / 2 + r, Math.PI], [ww / 2 - r, -hh / 2 + r, Math.PI * 1.5]])
      for (let k = 0; k <= 4; k++) { const a = a0 + k / 4 * Math.PI / 2; pts.push([cx + qx + r * Math.cos(a), y + qy + r * Math.sin(a)]); }
    const pos = pts.flatMap(([px, py]) => [px, py, s * (H.zAt(px, py) + lift)]), ix = [], n = pts.length - 1;
    for (let k = 1; k <= n; k++) { const a = k, b = k % n + 1; if (s > 0) ix.push(0, a, b); else ix.push(0, b, a); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
  };
  for (let x = x0; x < x1; x += step) for (const s of [1, -1]) { P.add('metal', pane(x, s, w + .1, h + .1, .02)); P.add('glass', pane(x, s, w, h, .035)); }
}
// ---- an airfoil-section wing through sections [xLeadingEdge, y, z, chord, thicknessRatio]
const AF = [0, .012, .05, .12, .22, .34, .48, .62, .76, .88, 1];
function wing(secs, mirror = 1) {
  const p = [], ix = [], ring = AF.length * 2 - 2;
  for (const [xle, y, z, c, t] of secs) {
    const up = AF.map((s) => [xle - s * c, y + 5 * t * c * (.2969 * Math.sqrt(s) - .126 * s - .3516 * s * s + .2843 * s ** 3 - .1036 * s ** 4)]);
    const lo = AF.slice(1, -1).reverse().map((s) => [xle - s * c, y - 5 * t * c * .7 * (.2969 * Math.sqrt(s) - .126 * s - .3516 * s * s + .2843 * s ** 3 - .1036 * s ** 4)]);
    for (const [px, py] of [...up, ...lo]) p.push(px, py, z * mirror);
  }
  for (let k = 0; k < secs.length - 1; k++) for (let i = 0; i < ring; i++) { const a = k * ring + i, b = k * ring + (i + 1) % ring, c = a + ring, d = b + ring; if (mirror > 0) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); }
  const last = (secs.length - 1) * ring; for (let i = 1; i < ring - 1; i++) { if (mirror > 0) ix.push(last, last + i, last + i + 1); else ix.push(last, last + i + 1, last + i); }   // tip cap
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// a fin: a wing section stood up and canted outward
function fin(secs, x, y, z, cant) { const g = wing(secs, 1); g.rotateX(-Math.PI / 2 + cant * Math.sign(z || 1)); g.translate(x, y, z); return g; }
function gearLeg(P, x, z, h, wheels, r) {
  P.cyl('dark', .16, .2, h - r, x, r + (h - r) / 2, z, 10, 'y'); P.box('dark', .5, .16, .16, x - .3, h * .6, z, 0, 0, .5);
  P.box('skin', 1.7, h * .5, .06, x + .1, h - h * .25, z + (z >= 0 ? .55 : -.55));                                     // gear door
  const n = wheels / 2; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const wx = x + (i - (n - 1) / 2) * (r * 2.3); P.cyl('tyre', r, r, .38, wx, r, z + s * .42, 16, 'z'); P.cyl('hub', r * .5, r * .5, .4, wx, r, z + s * .42, 10, 'z'); }
  if (n > 1) P.box('dark', (n - 1) * r * 2.3 + .4, .18, .22, x, r, z);
}
function mats(env, accent) {
  const e = { envMap: env, envMapIntensity: 1 };
  return {
    skin: std(0xf2f4f7, .26, .5, e), belly: std(0x14181d, .62, .2, e), dark: std(0x2a3038, .4, .6, e), metal: std(0x8f98a3, .28, .85, e),
    glass: std(0x0a141d, .08, .7, { envMap: env, envMapIntensity: 1.4 }), accent: basic(accent), tyre: std(0x0e1012, .9), hub: std(0x9aa3ad, .4, .7, e),
    glow: basic(0xffa95e), red: basic(0xff3b30), green: basic(0x39e07a), white: basic(0xffffff),
    seam: std(0xaeb6c0, .45, .5, e), tile: std(0x2c333b, .7, .2, e), lamp: (() => { const m = basic(0xfff6e0); m.color.multiplyScalar(2.6); return m; })(), doorL: (() => { const m = basic(0x7fd4ff); m.color.multiplyScalar(1.8); return m; })(),
  };
}
// Detail common to all three aircraft: panel seams round the hull, heat-shield tile lines, cockpit frame bars, lit door
// frames, antennas, a satcom blister, landing and taxi lights, nozzle petals.
function detail(P, G, H, o) {
  const [xa, xb] = o.seams; for (let i = 0; i <= o.nSeams; i++) { const x = xa + (xb - xa) * i / o.nSeams; P.add('seam', H.patch(.02, Math.PI - .02, x, x + .07, 1, 22, 1.002)); if (o.tiles) P.add('tile', H.patch(Math.PI + .14, Math.PI * 2 - .14, x + 2, x + 2.09, 1, 14, 1.003)); }
  if (o.tiles) for (const a of [1.22, 1.38, 1.5, 1.62, 1.78]) P.add('tile', H.patch(Math.PI * a, Math.PI * a + .012, xa, xb, 40, 1, 1.003));   // tile rows along the belly
  const [cx0, cx1] = o.cockpit; for (const a of [.34, .42, .5, .58, .66]) P.add('dark', H.patch(Math.PI * a - .012, Math.PI * a + .012, cx0, cx1, 8, 1, 1.016)); P.add('dark', H.patch(Math.PI * .24, Math.PI * .76, (cx0 + cx1) / 2 - .06, (cx0 + cx1) / 2 + .06, 1, 10, 1.016));
  for (const [x, yc, h] of o.doors) for (const s of [1, -1]) { const z = s * (H.zAt(x, yc) + .05); P.box('doorL', 1.5, .05, .05, x, yc + h / 2 + .06, z); P.box('doorL', .05, h, .05, x - .75, yc, z); P.box('doorL', .05, h, .05, x + .75, yc, z); P.box('seam', .5, .08, .08, x, yc - h / 2 - .1, z); }
  for (const x of o.antennas) { const S = H.at(x); P.box('dark', .7, .55, .05, x, S.yc + S.hh + .25, 0, 0, 0, -.25); P.box('dark', .5, .4, .05, x - 4, S.yc - S.hh - .18, 0, 0, 0, .25); }
  { const x = o.satcom, S = H.at(x); P.add('skin', new THREE.SphereGeometry(1, 14, 8).scale(2.2, .34, .7), TM(x, S.yc + S.hh + .05, 0)); }
  for (const [x, y, z] of o.lamps) for (const s of (z ? [1, -1] : [1])) { P.add('lamp', new THREE.SphereGeometry(.16, 8, 6), TM(x, y, s * z)); P.cyl('dark', .2, .2, .14, x - .1, y, s * z, 8); }
  for (const [x, y, z, r] of o.nozzles) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; P.box('dark', 1.5, .05, r * .5, x, y + Math.sin(a) * r, z + Math.cos(a) * r, a, 0, 0); }
  P.cyl('metal', .03, .05, 1.6, H.x1 + .7, H.at(H.x1 - 1).yc, 0, 6);                                    // air-data probe on the nose
}
// the aircraft's name and registration, painted on both sides of the hull
function lettering(g, H, text, x, y, len, color = '#1b2a44') {
  const tex = canvasTex(makeCanvas(1024, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = color; c.font = '700 84px Bahnschrift, "Segoe UI", system-ui, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText(text, w / 2, h / 2 + 4); }));
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [1, -1]) { const N = 10, p = [], uv = [], ix = [], hgt = len / 8;
    for (let i = 0; i <= N; i++) for (const k of [0, 1]) { const px = x - len / 2 + len * i / N, py = y - hgt / 2 + hgt * k; p.push(px, py, s * (H.zAt(px, py) + .04)); uv.push(s > 0 ? i / N : 1 - i / N, k); /* reads left to right from either side */ }
    for (let i = 0; i < N; i++) { const a = i * 2; if (s > 0) ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, mat)); }
  return g;
}
function finish(g, body, gear, M, extra) {
  body.into(g, M, true); const gg = new THREE.Group(); gear.into(gg, M, true); g.add(gg);
  Object.assign(g.userData, { gear: gg }, extra); addPlumes(g); return g;
}
// Engine plumes: a bright core inside a soft flame at every nozzle. setThrust(0..1, time, vacuum) drives them:
// warm orange in the air (take-off), pale violet and longer above it.
let _plumeTex = null;
function plumeTex() {
  if (_plumeTex) return _plumeTex;
  const mk = (stops) => canvasTex(makeCanvas(8, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); stops.forEach(([o, c]) => g.addColorStop(o, c)); x.fillStyle = g; x.fillRect(0, 0, w, h); }));
  return (_plumeTex = [mk([[0, '#000000'], [.45, '#3a1606'], [.8, '#c9651c'], [1, '#fff2cf']]), mk([[0, '#000000'], [.5, '#22163a'], [.82, '#6f62f0'], [1, '#f2f6ff']])]);
}
function addPlumes(g) {
  const nz = g.userData.nozzles; if (!nz) return;
  const [x, y, zs, r, more = []] = nz, tex = plumeTex(), mat = new THREE.MeshBasicMaterial({ map: tex[0], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const grp = new THREE.Group(); grp.visible = false; g.add(grp);
  const core = new THREE.ConeGeometry(r * .95, 20, 12, 1, true).translate(0, 10, 0), outer = new THREE.ConeGeometry(r * 1.9, 32, 12, 1, true).translate(0, 16, 0);
  for (const [px, py, pz] of [...zs.map((z) => [x, y, z]), ...more]) for (const geo of [core, outer]) { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.z = Math.PI / 2; grp.add(m); }
  g.userData.setThrust = (k, t = 0, vac = false) => { grp.visible = k > .02; mat.opacity = .8 * k; mat.map = tex[vac ? 1 : 0]; const w = .9 + .14 * Math.sin(t * 33), len = (.5 + .6 * k) * (vac ? 1.6 : 1); for (const m of grp.children) m.scale.set(w, len, w); };
}
function navLights(P, span, xTip, yTip, xTail, yTail, yTop, xTop) {
  P.add('red', new THREE.SphereGeometry(.17, 8, 6), TM(xTip, yTip, -span)); P.add('green', new THREE.SphereGeometry(.17, 8, 6), TM(xTip, yTip, span));
  P.add('white', new THREE.SphereGeometry(.16, 8, 6), TM(xTail, yTail, 0)); P.add('red', new THREE.SphereGeometry(.18, 8, 6), TM(xTop, yTop, 0));
}

// ------------------------------------------------------------------ HX-5
export function makeHX5(env) {
  const g = new THREE.Group(), M = mats(env, 0xff6b5b), P = new Parts(), G = new Parts();
  const H = hull([[-55, 3.4, 1.9, 5.6, 2.6, 3], [-44, 5.6, 2.7, 5.3, 2.6, 3.4], [-20, 6.6, 3.1, 5.0, 2.5, 3.6], [8, 6.0, 2.9, 4.8, 2.4, 3.4], [30, 4.2, 2.2, 4.5, 2.3, 3], [46, 2.0, 1.2, 4.2, 2.2, 2.6], [55, .12, .1, 4.0, 2, 2]]);
  P.add('skin', H.patch(0, Math.PI)); P.add('belly', H.patch(Math.PI, Math.PI * 2));
  P.add('accent', H.patch(-.07, -.02, -50, 44, 40, 2, 1.004)); P.add('accent', H.patch(Math.PI + .02, Math.PI + .07, -50, 44, 40, 2, 1.004));   // cheat line on both sides
  P.add('glass', H.patch(Math.PI * .26, Math.PI * .74, 40.5, 46.5, 8, 10, 1.01));                                    // cockpit glazing
  windows(P, H, -34, 36, 6.0, 1.0, .46, .36); windows(P, H, -30, 30, 6.9, 1.0, .42, .32);
  for (const x of [34, 12, -14]) { const z = H.zAt(x, 5.4); for (const s of [1, -1]) P.box('dark', 1.3, 2.3, .06, x, 4.7, s * (z + .02)); }   // doors
  // slender delta wing, blended into the body, with elevons
  const W = [[30, 4.0, 3.2, 74, .028], [4, 3.9, 13, 44, .03], [-20, 3.8, 24, 20, .035], [-30, 3.8, 27, 8, .04]];
  P.add('skin', wing(W, 1)); P.add('skin', wing(W, -1));
  for (const s of [1, -1]) { P.box('dark', 6.5, .12, 9, -43.5, 3.95, s * 8.5); P.box('dark', 5, .12, 8, -40, 3.9, s * 18.5); P.box('accent', 9, .1, .2, -34, 4.25, s * 27.2); }
  for (const s of [1, -1]) P.add('skin', fin([[0, 0, 0, 18, .04], [-7, 0, 6, 11, .04], [-11.5, 0, 10.5, 5.5, .04]], -32, 6.6, s * 4.2, .3));
  // combined-cycle engines in a box under the body: inlet ramps at the front, four nozzles at the back
  P.box('belly', 50, 2.5, 10.6, -21, 2.25, 0); P.box('dark', 7, 2.3, 10.2, 5.2, 2.3, 0, 0, 0, -.22);
  for (const z of [-3.9, -1.3, 1.3, 3.9]) { P.box('metal', .3, 2.1, .22, 4.6, 2.3, z + 1.3, 0, 0, -.22); P.cyl('metal', 1.15, .95, 2.6, -47, 2.3, z, 18); P.add('glow', new THREE.CircleGeometry(.92, 18), TM(-48.32, 2.3, z, 0, -Math.PI / 2, 0)); }
  P.box('metal', .3, 2.1, .22, 4.6, 2.3, -5.2, 0, 0, -.22);
  detail(P, G, H, { seams: [-48, 40], nSeams: 11, cockpit: [40.5, 46.5], doors: [[34, 4.7, 2.3], [12, 4.7, 2.3], [-14, 4.7, 2.3]], antennas: [20, -6, -30], satcom: 2, lamps: [[36, 2.2, 0], [22, 3.7, 4.6], [-8, 3.6, 12]], nozzles: [-3.9, -1.3, 1.3, 3.9].map((z) => [-47.6, 2.3, z, 1.1]) });
  for (const s of [1, -1]) { P.box('tile', 60, .06, .5, 0, 3.86, s * 3.6, 0, s * -.33, 0); P.box('dark', 2.2, .5, .5, -10, 3.5, s * 16); P.box('dark', 2.2, .5, .5, -22, 3.5, s * 22); }   // dark leading-edge strip; elevon actuator fairings
  navLights(P, 27, -33, 4.1, -55.2, 5.6, 8.3, -4);
  gearLeg(G, 34, 0, 2.6, 2, .55); gearLeg(G, -12, -6.2, 2.4, 6, .62); gearLeg(G, -12, 6.2, 2.4, 6, .62);
  return lettering(finish(g, P, G, M, { len: 110, span: 27, door: [34, H.zAt(34, 4.2), 4.2], nozzles: [-48.4, 2.3, [-3.9, -1.3, 1.3, 3.9], .9] }), H, 'HX-5  ·  D2D-2075', -24, 5.0, 26);
}

// ------------------------------------------------------------------ QSA-2075
export function makeQSA(env) {
  const g = new THREE.Group(), M = mats(env, 0x5be3b0), P = new Parts(), G = new Parts();
  const H = hull([[-38, .5, .5, 5.2, 2, 2], [-30, 1.5, 1.6, 4.9, 2, 2], [-10, 2.0, 2.0, 4.6, 2, 2.2], [12, 2.0, 2.0, 4.5, 2, 2.2], [26, 1.6, 1.6, 4.4, 2, 2], [34, .8, .8, 4.2, 2, 2], [38, .08, .08, 4.1, 2, 2]]);
  P.add('skin', H.patch(0, Math.PI)); P.add('skin', H.patch(Math.PI, Math.PI * 2));
  P.add('accent', H.patch(-.1, -.03, -34, 32, 40, 2, 1.006)); P.add('accent', H.patch(Math.PI + .03, Math.PI + .1, -34, 32, 40, 2, 1.006));
  P.add('glass', H.patch(Math.PI * .22, Math.PI * .78, 28.5, 32.5, 8, 10, 1.015));
  windows(P, H, -24, 26, 5.2, .95, .42, .32);
  for (const x of [24, -6]) { const z = H.zAt(x, 4.6); for (const s of [1, -1]) P.box('dark', 1.1, 2.0, .06, x, 4.3, s * (z + .02)); }
  const W = [[16, 3.6, 1.6, 40, .03], [-2, 3.5, 7.5, 22, .032], [-14, 3.45, 14, 9, .04], [-19, 3.45, 16.5, 4, .04]];
  P.add('skin', wing(W, 1)); P.add('skin', wing(W, -1));
  for (const s of [1, -1]) { P.box('dark', 4, .1, 6, -22.5, 3.55, s * 5.5); P.add('skin', wing([[0, 0, 0, 7, .04], [-3, 0, 5.5, 2.6, .04]], 1).rotateX(s > 0 ? 0 : Math.PI).translate(-28, 5.1, s * 1.2));   // tailplanes
    P.cyl('metal', 1.25, 1.05, 11, -15, 2.6, s * 5.2, 20); P.cyl('dark', 1.1, 1.28, 1.2, -9, 2.6, s * 5.2, 20); P.add('glow', new THREE.CircleGeometry(.95, 18), TM(-20.52, 2.6, s * 5.2, 0, -Math.PI / 2, 0)); P.box('skin', 7, 1.1, .3, -15, 3.2, s * 5.2); }
  P.add('skin', fin([[0, 0, 0, 12, .045], [-6, 0, 6.5, 6, .045], [-9, 0, 9.5, 3, .045]], -24, 6.2, 0, 0));
  detail(P, G, H, { seams: [-30, 26], nSeams: 9, cockpit: [28.5, 32.5], doors: [[24, 4.3, 2.0], [-6, 4.3, 2.0]], antennas: [14, -4, -20], satcom: 6, lamps: [[28, 2.2, 0], [12, 3.4, 2.4]], nozzles: [-5.2, 5.2].map((z) => [-20.2, 2.6, z, 1.12]) });
  navLights(P, 16.5, -20, 3.7, -38.2, 5.2, 6.8, 2);
  gearLeg(G, 27, 0, 2.5, 2, .5); gearLeg(G, -8, -3.4, 2.5, 4, .58); gearLeg(G, -8, 3.4, 2.5, 4, .58);
  return lettering(finish(g, P, G, M, { len: 76, span: 16.5, door: [24, H.zAt(24, 4.2), 4.2], nozzles: [-20.6, 2.6, [-5.2, 5.2], .95] }), H, 'QSA-2075', 6, 4.35, 13);
}

// ------------------------------------------------------------------ SP-1 and SP-1/O
export function makeSP1(env, orbital = false) {
  const g = new THREE.Group(), M = mats(env, 0xffc93c), P = new Parts(), G = new Parts();
  const H = hull([[-39, 3.4, 3.3, 5.6, 2.4, 3.2], [-28, 4.3, 4.0, 5.4, 2.4, 3.6], [0, 4.4, 4.1, 5.2, 2.3, 3.6], [18, 3.9, 3.6, 5.0, 2.2, 3.2], [30, 2.6, 2.4, 4.7, 2.1, 2.8], [36, 1.4, 1.3, 4.5, 2, 2.4], [39, .1, .1, 4.4, 2, 2]]);
  P.add('skin', H.patch(-.12, Math.PI + .12)); P.add('belly', H.patch(Math.PI + .12, Math.PI * 2 - .12));           // white upper hull, dark heat shield below
  P.add('accent', H.patch(.02, .07, -34, 30, 40, 2, 1.004)); P.add('accent', H.patch(Math.PI - .07, Math.PI - .02, -34, 30, 40, 2, 1.004));
  P.add('glass', H.patch(Math.PI * .24, Math.PI * .76, 28, 33, 8, 10, 1.012));
  windows(P, H, -22, 24, 6.6, 1.0, .46, .36); if (!orbital) windows(P, H, -22, 24, 7.5, 1.0, .42, .32);
  for (const x of [22, -4]) { const z = H.zAt(x, 5.4); for (const s of [1, -1]) P.box('dark', 1.3, 2.3, .06, x, 5.0, s * (z + .02)); }
  P.box('dark', 16, .08, 4.6, -8, 9.32, 0);                                                                          // payload / radiator doors on the spine
  // double-delta wing: white above, heat shield below, with elevons and wingtip rails
  const W = [[22, 3.3, 3.4, 60, .03], [2, 3.2, 9, 40, .035], [-20, 3.15, 20, 18, .04], [-27, 3.15, 22.5, 9, .045]];
  P.add('skin', wing(W, 1)); P.add('skin', wing(W, -1));
  const B = W.map(([x, y, z, c, t]) => [x - .3, y - .42, z, c - .5, t * .25]); P.add('belly', wing(B, 1)); P.add('belly', wing(B, -1));
  for (const s of [1, -1]) { P.box('dark', 6, .12, 8.5, -35.5, 3.3, s * 8.5); P.box('dark', 5, .12, 7, -34, 3.25, s * 17.5); P.box('accent', 9, .1, .2, -31.5, 3.6, s * 22.6);
    P.add('skin', fin([[0, 0, 0, 13, .045], [-6, 0, 6, 7.5, .045], [-9.5, 0, 9.5, 3.5, .045]], -27, 7.6, s * 3.2, .38)); P.box('accent', .12, 1.2, 3, -34.8, 13.2, s * 6.8, s * .38); }
  P.box('belly', 7, .5, 6.4, -41.5, 2.5, 0, 0, 0, .12);                                                              // body flap
  for (const [y, z] of [[6.9, 0], [4.3, -2.1], [4.3, 2.1]]) { P.cyl('metal', 1.45, 1.05, 3.2, -40.4, y, z, 20); P.cyl('dark', .9, .9, .6, -38.6, y, z, 14); P.add('glow', new THREE.CircleGeometry(1.3, 20), TM(-42.02, y, z, 0, -Math.PI / 2, 0)); }
  for (const s of [1, -1]) { P.cyl('metal', .34, .34, 1.1, 30, 5.6, s * 2.5, 8, 'z'); P.cyl('metal', .34, .34, 1.1, -36, 7.4, s * 3.6, 8, 'z'); }   // attitude thrusters
  if (orbital) { P.cyl('dark', 1.25, 1.25, 2.4, 39.8, 4.4, 0, 24); P.add('accent', new THREE.TorusGeometry(1.25, .16, 8, 24), TM(41, 4.4, 0, 0, Math.PI / 2, 0)); P.box('accent', 26, .12, .08, 2, 8.6, 2.2); P.box('accent', 26, .12, .08, 2, 8.6, -2.2); }
  detail(P, G, H, { seams: [-34, 28], nSeams: 9, tiles: true, cockpit: [28, 33], doors: [[22, 5.0, 2.3], [-4, 5.0, 2.3]], antennas: [12, -16], satcom: 6, lamps: [[26, 2.4, 0], [12, 3.1, 4.4]], nozzles: [[-41.6, 6.9, 0, 1.3], [-41.6, 4.3, -2.1, 1.3], [-41.6, 4.3, 2.1, 1.3]] });
  for (const s of [1, -1]) { for (const dy of [-.5, .5]) for (const dx of [0, 1]) P.cyl('dark', .16, .2, .5, 33 + dx, 5.1 + dy, s * (H.zAt(33 + dx, 5.1 + dy) + .1), 8, 'z'); P.box('tile', 50, .06, .55, -3, 3.2, s * 4.2, 0, s * -.36, 0); }   // nose thruster quads; dark leading edge
  navLights(P, 22.5, -29, 3.4, -39.2, 7.4, 9.5, 4);
  gearLeg(G, 27, 0, 2.5, 2, .55); gearLeg(G, -10, -5.4, 2.5, 4, .62); gearLeg(G, -10, 5.4, 2.5, 4, .62);
  return lettering(finish(g, P, G, M, { len: 78, span: 22.5, orbital, door: [22, H.zAt(22, 4.6), 4.6], nozzles: [-42.1, 4.3, [-2.1, 2.1], 1.25, [[-42.1, 6.9, 0]]] }), H, orbital ? 'SP-1/O  ·  ORBIT' : 'SP-1  ·  D2D-2075', -10, 5.2, 22);
}

// ------------------------------------------------------------------ orbital ferry (station service craft)
export function makeFerry(env) {
  const g = new THREE.Group(), M = mats(env, 0xa6e36a), P = new Parts();
  P.add('skin', new THREE.CapsuleGeometry(4, 18, 6, 20).rotateZ(Math.PI / 2)); P.add('glass', new THREE.SphereGeometry(2.2, 14, 10).scale(1.2, .6, 1), TM(9.5, 1.6, 0));
  for (const s of [-1, 1]) { P.box('belly', 7, .2, 15, -2, 0, s * 11.6); P.box('metal', .4, .4, 4, -2, 0, s * 5.5); }
  P.add('accent', new THREE.TorusGeometry(1.6, .2, 8, 24).rotateY(Math.PI / 2), TM(13.4, 0, 0)); P.cyl('metal', 1.6, 1.1, 2.4, -13.6, 0, 0, 16);
  for (let x = -7; x <= 5; x += 2) for (const s of [-1, 1]) P.add('glass', new THREE.PlaneGeometry(.9, .6), TM(x, 1.2, s * 3.83, 0, s > 0 ? 0 : Math.PI, 0));
  P.into(g, M, false); return g;
}
