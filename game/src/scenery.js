// Shared scenery: the sky, a mixed fleet of traffic pods (instanced), and the pieces that tie one scene to the next:
// a stretch of the high-speed road with its ramp, a city skyline and an airport. Each local scene shows the place the
// pod has just come from or is about to reach, so the ride reads as one trip from door to door.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, mulberry32, makeCanvas, canvasTex, textSprite, asset, leafMat, addTowers } from './util.js';
import { podSwarm, POD_MODELS } from './pod.js';
import { makeHX5, makeSP1 } from './vehicles.js';

// ------------------------------------------------------------------ sky
const SKY_VS = `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const SKY_FS = `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGnd; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vD;
void main(){ vec3 d = normalize(vD); float h = d.y;
  vec3 c = h > 0. ? mix(uHor, uTop, pow(h, .42)) : mix(uHor, uGnd, pow(min(1., -h * 5.), .7));
  float s = max(dot(d, normalize(uSun)), 0.);
  c += uSunCol * (smoothstep(.9993, .9998, s) * 8. + pow(s, 260.) * .8 + pow(s, 9.) * .16);
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** A sky dome that follows the camera: blue gradient with haze by day, a warm horizon at dusk, dark at night. */
export function makeSky(scene, radius, sunDir = V3(-.45, .62, .45)) {
  const u = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGnd: { value: new THREE.Color() }, uSun: { value: sunDir.clone().normalize() }, uSunCol: { value: new THREE.Color() } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), new THREE.ShaderMaterial({ uniforms: u, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false }));
  m.renderOrder = -10; m.frustumCulled = false; scene.add(m);
  return {
    mesh: m,
    set(k) {
      k = clamp(k, 0, 1); const dusk = 4 * k * (1 - k);
      u.uTop.value.setRGB(lerp(.004, .09, k), lerp(.008, .25, k), lerp(.03, .6, k));
      u.uHor.value.setRGB(lerp(.03, .62, k) + dusk * .3, lerp(.05, .77, k) + dusk * .06, lerp(.1, .9, k) - dusk * .12);
      u.uGnd.value.copy(u.uHor.value).multiplyScalar(.6);
      u.uSunCol.value.setRGB(lerp(.12, 1, k), lerp(.14, .9, k), lerp(.22, .74, k));
      if (scene.fog) scene.fog.color.copy(u.uHor.value); if (scene.background && scene.background.isColor) scene.background.copy(u.uHor.value);
    },
    follow(cam) { m.position.copy(cam.position); },
  };
}

// ------------------------------------------------------------------ traffic
const _bv = new THREE.Vector3();
/** Do two pods overlap? Boxes are [x, y, z, yaw, length]; a pod is 2.05 m wide. Separating-axis test in plan, with 0.1 m of slack. */
export function podsTouch(a, b, W = 2.05) {
  if (Math.abs(a[1] - b[1]) > 1.45) return false;
  const dx = b[0] - a[0], dz = b[2] - a[2]; if (dx * dx + dz * dz > 81) return false;
  const ax = [[Math.sin(a[3]), Math.cos(a[3])], [Math.sin(b[3]), Math.cos(b[3])]];
  for (const [fx, fz] of [ax[0], [ax[0][1], -ax[0][0]], ax[1], [ax[1][1], -ax[1][0]]]) {
    let r = 0; for (const [k, c] of [[0, a], [1, b]]) { const f = ax[k]; r += (c[4] / 2 - .1) * Math.abs(f[0] * fx + f[1] * fz) + (W / 2 - .1) * Math.abs(f[1] * fx - f[0] * fz); }
    if (Math.abs(dx * fx + dz * fz) > r) return false;
  }
  return true;
}
/** Test hook: every overlap between our pod and the fleets' pods, and between the fleets' pods themselves. */
export function touchingPods(pod, fleets, L = 5.5) {
  const out = []; let me = null;
  if (pod && pod.visible) { pod.updateWorldMatrix(true, false); const e = pod.matrixWorld.elements; me = [e[12], e[13], e[14], Math.atan2(e[8], e[10]), L]; }
  const all = []; for (const f of fleets) if (f && f.group.visible && f.group.parent) all.push(...f.boxes());
  for (let i = 0; i < all.length; i++) {
    if (me && podsTouch(me, all[i])) out.push(`our pod and another pod overlap at x=${me[0].toFixed(0)} z=${me[2].toFixed(1)}`);
    for (let j = i + 1; j < all.length; j++) if (podsTouch(all[i], all[j])) out.push(`two pods overlap at x=${all[i][0].toFixed(0)} z=${all[i][2].toFixed(1)}`);
  }
  return out;
}
const PALETTE = [0xffffff, 0xffffff, 0xe9ecef, 0x8b98a6, 0x3a4250, 0xd9c9ad, 0x6f8aa5, 0xffffff, 0xb9c4cc, 0x55606c];
/** A mixed fleet of n pods (Five, Lounge, Duo) drawn as instances. put(i, ...) places pod i; commit() uploads. */
export class Fleet {
  constructor(env, n, opts = {}) {
    const order = opts.air ? ['five', 'duo', 'five', 'five'] : ['five', 'lounge', 'five', 'duo'], cnt = { five: 0, lounge: 0, duo: 0 }; this.map = []; this.n = n;   // the Lounge does not fly
    for (let i = 0; i < n; i++) { const m = order[i % 4]; this.map.push([m, cnt[m]++]); }
    this.group = new THREE.Group(); this.sw = {};
    for (const m of Object.keys(cnt)) if (cnt[m]) { this.sw[m] = podSwarm(m, env, cnt[m], opts); this.group.add(this.sw[m].group); }
    const r = mulberry32(opts.seed || 17);
    for (let i = 0; i < n; i++) { const [m, k] = this.map[i]; this.sw[m].tint(k, PALETTE[Math.floor(r() * PALETTE.length)]); this.sw[m].hide(k); }
    this.len = this.map.map(([m]) => POD_MODELS[m].L); this.pos = this.map.map(() => [0, 0, 0, 0, 0]); this.commit();
  }
  put(i, x, y, z, yaw = -Math.PI / 2, pitch) { const [m, k] = this.map[i]; this.sw[m].put(k, x, y, z, yaw, pitch); const q = this.pos[i]; q[0] = x; q[1] = y; q[2] = z; q[3] = yaw; q[4] = 1; }
  hide(i) { const [m, k] = this.map[i]; this.sw[m].hide(k); this.pos[i][4] = 0; }
  /** Test hook: the pods of this fleet as world-space boxes [x, y, z, yaw, length]. */
  boxes() {
    this.group.updateWorldMatrix(true, false); const e = this.group.matrixWorld.elements, gy = Math.atan2(e[8], e[10]), out = [];
    for (let i = 0; i < this.n; i++) { const q = this.pos[i]; if (!q[4]) continue; _bv.set(q[0], q[1], q[2]).applyMatrix4(this.group.matrixWorld); out.push([_bv.x, _bv.y, _bv.z, q[3] + gy, this.len[i]]); }
    return out;
  }
  commit() { for (const s of Object.values(this.sw)) s.commit(); }
}

// ------------------------------------------------------------------ the high-speed road (shared dimensions)
export const HWY = { DECK: 9, ZF: 1.9, ZS: 5.3, ZR: 8.9, RAMP0: -140, RAMP1: -40, MERGE: 70, ZPAD: 34 };
/**
 * A fixed stretch of the high-speed road for the scenes around it: deck on pylons, four maglev lanes, a ramp, and pods
 * streaming both ways. Local frame as in the highway scene: the road runs along x, the ramp is on the +z side.
 * ramp: 'on' (rises towards +x, top near x = -40), 'off' (comes down towards +x, foot near x = +140) or null.
 */
export function highwayStub(env, { x0 = -1500, x1 = 2500, ramp = 'on', pods = 28, pad = false, footRoad = true } = {}) {
  const { DECK, ZF, ZS, ZR, RAMP0, RAMP1, MERGE, ZPAD } = HWY, g = new THREE.Group(), len = x1 - x0, cx = (x0 + x1) / 2;
  const conc = std(0xc8c6c0, .8, .05), concD = std(0x9c9a94, .85), laneM = std(0x23282f, .55, .5), white = basic(0xe9eef2), blue = basic(0x6fc6ff), amber = basic(0xffc15a);
  box(len, 1.4, 15.6, conc, cx, DECK - .7, 0, g, true, true);
  for (const z of [ZF, ZS, -ZF, -ZS]) box(len, .05, 2.5, laneM, cx, DECK + .025, z, g);
  for (const z of [ZF + .62, ZF - .62, -ZF + .62, -ZF - .62]) box(len, .012, .07, blue, cx, DECK + .056, z, g);
  for (const z of [ZS + .62, ZS - .62, -ZS + .62, -ZS - .62]) box(len, .012, .07, amber, cx, DECK + .056, z, g);
  for (const z of [7.15, -7.15, .55, -.55, (ZF + ZS) / 2, -(ZF + ZS) / 2]) box(len, .012, .14, white, cx, DECK + .03, z, g);
  box(len, .8, .4, conc, cx, DECK + .4, 0, g); box(len, .5, .3, conc, cx, DECK + .25, -7.6, g);
  const n = Math.floor(len / 32), pyl = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 1.5, DECK - 1.4, 10), concD, n), head = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 1, 12.5), concD, n), m4 = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { m4.makeTranslation(x0 + i * 32 + 16, (DECK - 1.4) / 2, 0); pyl.setMatrixAt(i, m4); m4.makeTranslation(x0 + i * 32 + 16, DECK - 1.9, 0); head.setMatrixAt(i, m4); }
  pyl.castShadow = true; g.add(pyl, head);
  if (ramp) {
    const dir = ramp === 'on' ? 1 : -1, L = RAMP1 - RAMP0, ang = Math.atan2(DECK, L), hyp = Math.hypot(DECK, L), mid = dir * (RAMP0 + RAMP1) / 2;
    const r = box(hyp, .5, 3.6, conc, mid, DECK / 2 - .25, ZR, g, true, true); r.rotation.z = dir * ang;
    for (const z of [ZR - 1.7, ZR + 1.7]) { const w = box(hyp, .5, .25, conc, mid, DECK / 2 + .2, z, g); w.rotation.z = dir * ang; const l = box(hyp, .04, .05, amber, mid, DECK / 2 + .47, z, g); l.rotation.z = dir * ang; }
    for (let i = 1; i < 4; i++) box(1.2, DECK * (1 - i / 4), 2.8, concD, dir * (RAMP1 + (RAMP0 - RAMP1) * i / 4), DECK * (1 - i / 4) / 2 - .3, ZR, g, true);
    const bayL = MERGE - RAMP1 + 20; box(bayL, 1.4, 3.8, conc, dir * (RAMP1 + bayL / 2), DECK - .7, ZR + .1, g, true, true); box(bayL, .05, 2.5, laneM, dir * (RAMP1 + bayL / 2), DECK + .025, ZR, g);
    if (footRoad) box(260, .05, 6.5, std(0x30353b, .9), dir * (RAMP0 - 130), .03, ZR, g, false, true);
    // parapet on the ramp side, left open where the ramp joins
    const a = dir > 0 ? RAMP1 - 20 : -MERGE - 30, b = dir > 0 ? MERGE + 30 : -RAMP1 + 20;
    if (a > x0) box(a - x0, .5, .3, conc, (x0 + a) / 2, DECK + .25, 7.6, g); if (x1 > b) box(x1 - b, .5, .3, conc, (b + x1) / 2, DECK + .25, 7.6, g);
    if (pad) addPad(g, dir * (RAMP0 - 70), ZPAD, env, dir);
  } else box(len, .5, .3, conc, cx, DECK + .25, 7.6, g);
  const fleet = new Fleet(env, pods, { seed: 5 }); g.add(fleet.group);
  const r = mulberry32(9), cars = [], per = Math.ceil(pods / 4); for (let i = 0; i < pods; i++) cars.push({ lane: i % 4, off: (Math.floor(i / 4) + .2 + r() * .5) * (len / per), v: i % 4 === 0 || i % 4 === 2 ? 150 : 80 });   // even spacing, one speed per lane: no pod catches another
  g.userData.update = (dt, t) => {
    g.userData.fleet = fleet;
    for (let i = 0; i < pods; i++) { const c = cars[i], same = c.lane < 2, z = [ZF, ZS, -ZF, -ZS][c.lane], d = (c.off + t * c.v) % len; fleet.put(i, same ? x0 + d : x1 - d, DECK + .06, z, same ? -Math.PI / 2 : Math.PI / 2); }
    fleet.commit();
  };
  g.userData.update(0, 0);
  return g;
}
/** A 30 m landing pad beside the high-speed road, with its access road to the foot of the ramp. */
export function addPad(g, x, z, env, dir = 1) {
  const { ZR, RAMP0 } = HWY;
  const tex = canvasTex(makeCanvas(512, 512, (c) => {
    c.fillStyle = '#5d6670'; c.beginPath(); c.arc(256, 256, 250, 0, 7); c.fill();
    c.strokeStyle = '#f4f4ee'; c.lineWidth = 14; c.beginPath(); c.arc(256, 256, 228, 0, 7); c.stroke();
    c.strokeStyle = '#38d6ff'; c.lineWidth = 8; c.setLineDash([30, 20]); c.beginPath(); c.arc(256, 256, 200, 0, 7); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#f4f4ee'; c.font = '600 120px Bahnschrift, Segoe UI, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('X', 256, 262);
  }));
  const p = mesh(new THREE.CircleGeometry(15, 64), std(0xffffff, .8, 0, { map: tex }), x, .06, z, g, false, true); p.rotation.x = -Math.PI / 2;
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.22, 8, 6), basic(0x7fd4ff), 24), m4 = new THREE.Matrix4();
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; m4.makeTranslation(x + Math.cos(a) * 14.4, .2, z + Math.sin(a) * 14.4); lights.setMatrixAt(i, m4); } g.add(lights);
  // access road from the pad to the road at the foot of the ramp
  const jx = dir * (RAMP0 - 30), dx = jx - x, dz = ZR - z, L = Math.hypot(dx, dz), road = box(L, .05, 5, std(0x30353b, .9), x + dx / 2, .035, z + dz / 2, g, false, true); road.rotation.y = -Math.atan2(dz, dx);
  box(.12, 5, .12, std(0x3a4046, .5), x - dir * 17, 2.5, z + 9, g); box(1.6, .5, .05, basic(0xff7a3a), x - dir * 16.2, 4.7, z + 9, g);
  const s = textSprite(['Road port pad', 'land · fans stow · drive to the ramp'], { size: 2.2, accent: '#38d6ff', w: 760 }); s.position.set(x, 7.5, z + 17); g.add(s);
}

// ------------------------------------------------------------------ a city on the horizon
export function cityBackdrop(seed = 7, env = null) {
  const g = new THREE.Group(), r = mulberry32(seed), N = 170;
  const tex = canvasTex(makeCanvas(128, 256, (x, w, h) => { x.fillStyle = '#c9ced4'; x.fillRect(0, 0, w, h); for (let yy = 4; yy < h; yy += 10) for (let xx = 4; xx < w; xx += 10) { x.fillStyle = r() < .18 ? '#f3dfa6' : '#4a5a6b'; x.fillRect(xx, yy, 6, 7); } }));
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, .6, .15, { map: tex }), N), m4 = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion();
  for (let i = 0; i < N; i++) {
    const x = 80 + r() * 1000, zz = (r() - .5) * 1100, z = Math.abs(zz) < 26 ? Math.sign(zz || 1) * (26 + r() * 30) : zz, core = Math.exp(-(Math.pow((x - 560) / 330, 2) + Math.pow(z / 330, 2)));
    const w = 22 + r() * 34, d = 22 + r() * 34, h = 24 + r() * 50 + core * (80 + r() * 230);
    m4.compose(V3(x, h / 2, z), q, V3(w, h, d)); im.setMatrixAt(i, m4); im.setColorAt(i, c.setHSL(.58 + r() * .06, .08 + r() * .1, .62 + r() * .3));
  }
  im.frustumCulled = false; g.add(im);
  { const rt = mulberry32(seed + 3), tw = []; for (let i = 0; i < 16; i++) { const a = rt() * 6.283, d = 60 + rt() * 300, z = Math.sin(a) * d; tw.push([560 + Math.cos(a) * d * 1.3, Math.abs(z) < 60 ? Math.sign(z || 1) * (60 + rt() * 40) : z, 190 + rt() * 230, i % 3, rt() * 6.283]); } addTowers(g, tw, env); }   // the towers of the centre
  box(1200, .05, 8, std(0x30353b, .9), 560, .03, 0, g, false, true);
  for (const [x, z, h] of [[520, 60, 330], [640, -90, 290]]) { mesh(new THREE.CylinderGeometry(2, 9, h, 12), std(0xdfe5ea, .3, .5), x, h / 2, z, g); mesh(new THREE.SphereGeometry(1.4, 8, 6), basic(0xff5a4a), x, h + 1, z, g); }
  const trees = new THREE.InstancedMesh(asset('crown1'), leafMat(0x4c7040), 120);
  for (let i = 0; i < 120; i++) { const s = 3 + r() * 3; m4.compose(V3(i * 9 + r() * 4, s * 1.3, (i % 2 ? 1 : -1) * (8 + r() * 3)), q, V3(s, s * 1.3, s)); trees.setMatrixAt(i, m4); } g.add(trees);
  return g;
}

// ------------------------------------------------------------------ an airport / Gate seen from the road
export function airportBackdrop(env) {
  const g = new THREE.Group(), white = std(0xe8eef5, .45, .3, { envMap: env }), glass = std(0x6f9cc0, .1, .7, { envMap: env }), dark = std(0x2c3440, .5, .4);
  box(700, .05, 8, std(0x30353b, .9), 330, .03, 0, g, false, true);
  mesh(new THREE.PlaneGeometry(1500, 900), std(0xb4b6b8, .9), 900, .02, 0, g).rotation.x = -Math.PI / 2;      // apron
  box(260, 16, 46, glass, 420, 8, -120, g, true); box(270, 1.6, 54, white, 420, 16.8, -120, g, true);              // terminal-less concourse (pods drive through)
  for (let i = 0; i < 9; i++) box(1.2, 16, 1.2, white, 300 + i * 30, 8, -96, g);
  box(9, 62, 9, white, 330, 31, 110, g, true); mesh(new THREE.CylinderGeometry(13, 9, 9, 16), glass, 330, 66, 110, g); mesh(new THREE.CylinderGeometry(14, 14, 1.4, 16), white, 330, 71, 110, g); mesh(new THREE.SphereGeometry(1, 8, 6), basic(0xff5a4a), 330, 80, 110, g);
  for (let i = 0; i < 3; i++) { box(150, 34, 90, white, 620 + i * 190, 17, 220, g, true); box(110, 28, 1, dark, 620 + i * 190, 14, 174.4, g); }
  const a = makeSP1(env, false); a.position.set(560, 0, 60); a.rotation.y = .5; g.add(a);
  const b = makeHX5(env); b.position.set(760, 0, -20); b.rotation.y = -.3; g.add(b);
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.6, 6, 5), basic(0xfff1c4), 120), m4 = new THREE.Matrix4();
  for (let i = 0; i < 120; i++) { m4.makeTranslation(300 + i * 18, .6, i % 2 ? -260 : -322); lights.setMatrixAt(i, m4); } g.add(lights);
  box(2400, .04, 60, std(0x3a3e44, .85), 1300, .04, -291, g);                                                    // runway
  let sign = null;
  g.userData.setName = (name, sub) => { if (sign) { g.remove(sign); sign.material.map.dispose(); } sign = textSprite([name, sub], { size: 9, accent: '#ffc93c', w: 1000 }); sign.position.set(250, 34, 0); g.add(sign); };
  return g;
}
