// The AERO X-75 three-mode pod, modelled on the project's design base (kling/start_images/00_base_reference.png and
// the checked stills in renders/library): a long, low limousine teardrop; a low chisel nose with a blue light bar;
// one continuous dark glass bubble from just behind the nose to the tail, over pale seats; silver front fenders and
// a muscular silver rear haunch with a slim red tail-light bar; a dark sculpted flank scoop with blue accent and
// sill lines; a dark roof blade sweeping back past the tail; hidden wheels. FLIGHT (v3, user's direction of
// 25 Nov 2026, PRODUCTION/ROOF_ROTOR_DESIGN.md): no duct rings. Two thin gloss-black rails run along the roof; in air
// mode four arms rise from them into an X (45 degrees out, 35 degrees up) and each tip carries a coaxial pair of small
// open rotors: 8 rotors of 2.3 m, 3 folding blades each. Stowed, only the rails show. Sizes follow AEROX75_SPEC.md
// (Duo 4.2 x 1.90 x 1.45 m, Five 5.5 x 2.05 x 1.55 m, Lounge 7.2 x 2.10 x 1.60 m).
// The hull is one parametric surface S(u, theta): u runs nose (0) to tail (1), theta round the section.
import * as THREE from 'three';
import { V3, std, basic, clamp, lerp, smooth, smoother, seg, makeCanvas, canvasTex, holo } from './util.js';
const lit = (hex, k) => { const m = basic(hex); m.color.multiplyScalar(k); return m; };   // a light source, brighter than any painted surface

function GB() { return { p: [], n: [], t: [], ix: [] }; }

const TOP_U = [0, .04, .10, .18, .26, .34, .45, .55, .68, .78, .88, 1], TOP_Y = [.24, .30, .42, .58, .73, .86, .96, 1, .96, .89, .80, .72];
function herm(X, Y, x) {
  const n = X.length; if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1]; let i = 0; while (x > X[i + 1]) i++;
  const m = (k) => k <= 0 ? (Y[1] - Y[0]) / (X[1] - X[0]) : k >= n - 1 ? (Y[n - 1] - Y[n - 2]) / (X[n - 1] - X[n - 2]) : (Y[k + 1] - Y[k - 1]) / (X[k + 1] - X[k - 1]);
  const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * m(i + 1);
}
const _sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// ua..ub: the dark flank scoop between the front fender and the rear haunch; tg: bottom edge of the glass
const SH = { nL: 6, ua: .27, ub: .80, tg: .15, sp: .05 };
SH.th1 = Math.PI / 2 - SH.sp;
SH.us = (q) => .085 - .06 * Math.pow(q, .8);     // the glass runs almost to the nose tip (library #20-22)
SH.ue = (q) => .80 + .05 * q;
SH.band = (u) => {
  const k = clamp((u - SH.ua) / (SH.ub - SH.ua), 0, 1), c = .62 - .46 * Math.pow(k, 1.2), h = .26 * Math.pow(Math.sin(Math.PI * k), .7), fs = (f) => -Math.pow(clamp(f, 0, 1), SH.nL / 2);
  return [fs(c + h), Math.min(-.004, fs(Math.max(.03, c - h)))];
};
const asn = (s) => Math.asin(clamp(s, -1, 1));
const _a = V3(), _b = V3(), _c = V3(), _d = V3();

export function podShape(L, W, H) {
  const hl = L / 2, hw = W / 2, zF = -hl;
  const S = { L, W, H, hl, hw, zF, zR: hl, wf: zF + .215 * L, wr: zF + .82 * L };   // the front wheels sit back under the long nose
  const rim = (u) => u > .9 ? Math.pow((u - .9) / .1, 2) : 0;     // the haunch rolls into a rounded tail
  S.w = (u) => { const a = Math.min(u / .4, 1), f = Math.pow(1 - Math.pow(1 - a, 2.4), .75), r = u > .72 ? 1 - .2 * Math.pow((u - .72) / .28, 2) : 1; return Math.max(.02, hw * f * r * (1 - .2 * rim(u))); };
  S.yb = (u) => .13 + .17 * Math.pow(Math.max(0, 1 - u / .10), 2) + .12 * Math.pow(Math.max(0, (u - .84) / .16), 2) + .1 * rim(u);
  S.ym = (u) => .58 - .24 * Math.pow(Math.max(0, 1 - u / .26), 2) + .12 * Math.pow(Math.max(0, (u - .6) / .4), 2);
  S.yt = (u) => Math.max(S.ym(u) + .04, H * herm(TOP_U, TOP_Y, u) - .1 * rim(u));
  S.nU = (u) => 2.5 + .9 * _sm((u - .7) / .3);
  // fender bulges over the hidden wheels
  S.bul = (z) => .05 * (Math.exp(-Math.pow((z - S.wf) / .55, 2)) + 1.2 * Math.exp(-Math.pow((z - S.wr) / .6, 2)));
  S.pt = (u, th, out) => {
    const c = Math.cos(th), s = Math.sin(th), up = s >= 0, n = up ? S.nU(u) : SH.nL, e = 2 / n, z = zF + u * L, ym = S.ym(u), hh = up ? S.yt(u) - ym : ym - S.yb(u);
    const w = S.w(u) + S.bul(z) * (up ? Math.max(0, 1 - s / .3) : 1) * Math.min(1, u * 6);
    return out.set(w * Math.sign(c) * Math.pow(Math.abs(c), e), ym + hh * Math.sign(s) * Math.pow(Math.abs(s), e), z);
  };
  S.nrm = (u, th, out) => {
    const e = 1e-4, uu = clamp(u, 2e-3, 1 - 1e-4); S.pt(uu, th + e, _a); S.pt(uu, th - e, _b); _a.sub(_b); S.pt(uu + e, th, _c); S.pt(uu - e, th, _d); _c.sub(_d);
    out.crossVectors(_a, _c); if (out.lengthSq() < 1e-14) out.set(0, 0, -1); return out.normalize();
  };
  S.thAtY = (u, y) => { const ym = S.ym(u), hh = S.yt(u) - ym; return asn(Math.pow(clamp((y - ym) / hh, 0, 1), S.nU(u) / 2)); };
  return S;
}

function gbGeo(g) {
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.t, 2)); geo.setIndex(g.ix); geo.computeBoundingSphere(); return geo;
}
function surfPatch(S, U, nb, fn, B) {
  const nu = U.length, P = [], N = [], T = [];
  for (let j = 0; j <= nb; j++) { const b = j / nb; for (let i = 0; i < nu; i++) { const [u, th] = fn(U[i], b); P.push(S.pt(u, th, V3())); N.push(S.nrm(u, th, V3())); T.push(u, b); } }
  for (const mir of [1, -1]) {
    const base = B.p.length / 3;
    for (let k = 0; k < P.length; k++) { const p = P[k], n = N[k]; B.p.push(p.x * mir, p.y, p.z); B.n.push(n.x * mir, n.y, n.z); B.t.push(T[k * 2], T[k * 2 + 1]); }
    for (let j = 0; j < nb; j++) for (let i = 0; i < nu - 1; i++) {
      const a = base + j * nu + i, b = a + 1, c = a + nu, d = c + 1;
      if (mir > 0) B.ix.push(a, c, b, b, c, d); else B.ix.push(a, b, c, b, d, c);
    }
  }
}
function tubeAlong(pts, r, seg) { const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); return new THREE.TubeGeometry(c, seg || Math.max(8, pts.length * 4), r, 6, false); }

function podSurface(S, nC, R) {
  const us1 = SH.us(1), ue1 = SH.ue(1);
  const set = new Set([0, 1, SH.ua, SH.ub, us1, ue1, SH.us(0), SH.ue(0)]); for (let i = 1; i < nC; i++) set.add(i / nC); for (let i = 1; i < 6; i++) set.add(i / 6 * .12);
  const U = [...set].sort((a, b) => a - b);
  const B = { B: GB(), glass: GB(), glassTop: GB(), dark: GB() };
  const tg = SH.tg, th1 = SH.th1, cl = (x, a, b) => clamp(x, a, b), thR = (b) => tg + b * (th1 - tg);
  surfPatch(S, U, R.glass, (u, b) => [cl(u, SH.us(b), SH.ue(b)), thR(b)], B.glass);
  surfPatch(S, U, R.top, (u, b) => [Math.min(u, SH.us(b)), thR(b)], B.B);
  surfPatch(S, U, R.top, (u, b) => [Math.max(u, SH.ue(b)), thR(b)], B.B);
  surfPatch(S, U, 1, (u, b) => [Math.min(u, us1), th1 + b * SH.sp], B.B);
  surfPatch(S, U, 1, (u, b) => [cl(u, us1, ue1), th1 + b * SH.sp], B.glassTop);                 // the glass bubble is seamless over the roof
  surfPatch(S, U, 1, (u, b) => [Math.max(u, ue1), th1 + b * SH.sp], B.dark);
  surfPatch(S, U, R.side, (u, b) => [u, b * tg], B.B);
  surfPatch(S, U, R.low, (u, b) => [u, -Math.PI / 2 + b * (asn(SH.band(u)[0]) + Math.PI / 2)], B.B);
  surfPatch(S, U, R.band, (u, b) => { const uu = cl(u, SH.ua, SH.ub), bd = SH.band(uu), a = asn(bd[0]); return [uu, a + b * (asn(bd[1]) - a)]; }, B.dark);
  surfPatch(S, U, R.mid, (u, b) => { const a = asn(SH.band(u)[1]); return [u, a + b * (0 - a)]; }, B.B);
  { // tail face: silver, like the haunch it closes
    const g = B.B, n = 40, p = V3(), c0 = g.p.length / 3, yc = (S.yb(1) + S.yt(1)) / 2; g.p.push(0, yc, S.zR); g.n.push(0, 0, 1); g.t.push(1, .5);
    for (let i = 0; i <= n; i++) { S.pt(1, -Math.PI / 2 + i / n * Math.PI * 2, p); g.p.push(p.x, p.y, p.z); g.n.push(0, 0, 1); g.t.push(1, i / n); }
    for (let i = 0; i < n; i++) g.ix.push(c0, c0 + 1 + i, c0 + 2 + i);
  }
  return B;
}
function podLines(S, hi) {
  const p = V3(), nr = V3(), off = (u, th, mir, d = .008) => { S.pt(u, th, p); S.nrm(u, th, nr); return V3((p.x + nr.x * d) * mir, p.y + nr.y * d, p.z + nr.z * d); };
  const L = {}, fth = asn(-.2);
  const front = (u0, u1, mir, n = 14) => { const a = []; for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n; a.push(off(Math.max(u, .004), fth, mir)); } return a; };
  L.nose = [...front(.17, 0, -1), ...front(0, .17, 1).slice(1)];                              // the blue light bar across the nose
  const sillTh = asn(-Math.pow(.92, SH.nL / 2));
  const sill = (mir) => { const a = []; for (let i = 0; i <= 18; i++) a.push(off(.30 + .46 * i / 18, sillTh, mir, .01)); return a; };
  L.sillR = sill(1); L.sillL = sill(-1);
  const acc = (mir) => { const a = []; for (let i = 0; i <= 14; i++) { const u = SH.ua + .015 + .30 * i / 14; a.push(off(u, asn(SH.band(u)[1]) + .02, mir, .01)); } return a; };
  L.accR = acc(1); L.accL = acc(-1);                                                         // blue accent on the top edge of the flank scoop
  const yr = S.yt(1) - .1, tail = (u, mir) => off(u, S.thAtY(u, yr), mir, .012);
  const zr = S.zR + .014, xr = S.pt(1, S.thAtY(1, yr), p).x;
  const back = []; for (let i = 0; i <= 8; i++) back.push(V3(-xr + 2 * xr * i / 8, yr, zr));
  L.tail = [tail(.90, -1), tail(.94, -1), tail(.975, -1), ...back, tail(.975, 1), tail(.94, 1), tail(.90, 1)];   // slim red bar wrapping the haunch
  if (hi) {
    const drl = (mir) => { const a = []; for (let i = 0; i <= 8; i++) a.push(off(.035 + .1 * i / 8, asn(.12), mir, .008)); return a; };
    L.drl = [drl(1), drl(-1)];
    const yr2 = yr - .055, xr2 = S.pt(1, S.thAtY(1, yr2), p).x, b2 = []; for (let i = 0; i <= 6; i++) b2.push(V3(-xr2 * .8 + 1.6 * xr2 * i / 6, yr2, zr));
    L.tail2 = b2;
    const seam = (u, mir) => { const a = []; for (let i = 0; i <= 10; i++) a.push(off(u, -1.0 + (SH.tg + 1.0) * i / 10, mir, .004)); return a; };
    L.seams = [seam(.31, 1), seam(.31, -1), seam(.665, 1), seam(.665, -1)];
    const pil = (u, mir) => { const a = []; for (let i = 0; i <= 10; i++) a.push(off(u, SH.tg + (SH.th1 - SH.tg) * i / 10, mir, .006)); return a; };
    L.pillars = [pil(.5, 1), pil(.5, -1)];
    const edge = (mir) => { const a = []; for (let i = 0; i <= 24; i++) { const u = SH.us(0) + (SH.ue(0) - SH.us(0)) * i / 24; a.push(off(u, SH.tg, mir, .006)); } return a; };
    L.glassEdge = [edge(1), edge(-1)];
  }
  return L;
}
// the roof blade: the dark roof sweeps back past the tail as a thin wing (seen in every reference still)
function podBlade(S) {
  const z = (u) => S.zF + u * S.L, sh = new THREE.Shape(), u0 = .52, u1 = .88, tipZ = S.zR + .09 * S.L, tipY = S.yt(u1) + .15;
  sh.moveTo(z(u0), S.yt(u0) - .03);
  for (let i = 1; i <= 8; i++) { const u = u0 + (u1 - u0) * i / 8; sh.lineTo(z(u), S.yt(u) + .012 + .05 * (i / 8)); }
  sh.quadraticCurveTo(z(.96), S.yt(u1) + .12, tipZ, tipY);
  sh.quadraticCurveTo(z(.97), S.yt(u1) + .04, z(u1), S.yt(u1) - .02);
  sh.lineTo(z(u0), S.yt(u0) - .05);
  const wd = S.W * .36;
  const g = new THREE.ExtrudeGeometry(sh, { depth: wd, bevelEnabled: true, bevelThickness: .03, bevelSize: .012, bevelSegments: 2, curveSegments: 12 });
  g.rotateY(-Math.PI / 2); g.translate(wd / 2, 0, 0); return g;
}
function podFinStrut(S) {
  const z = (u) => S.zF + u * S.L, sh = new THREE.Shape();
  sh.moveTo(z(.86), S.yt(.86) - .03); sh.lineTo(z(.985), S.yt(.985) - .03); sh.lineTo(S.zR + .06 * S.L, S.yt(.88) + .13); sh.lineTo(z(.9), S.yt(.88) + .06); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: .05, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(.025, 0, 0); return g;
}

let MATS = null;
export function podMaterials(env) {
  if (MATS) return MATS;
  const e = (m, k = 1) => { if (env) { m.envMap = env; m.envMapIntensity = k; } return m; };
  const glow = canvasTex(makeCanvas(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 6, 64, 64, 64); g.addColorStop(0, 'rgba(70,170,255,.75)'); g.addColorStop(.6, 'rgba(50,140,255,.22)'); g.addColorStop(1, 'rgba(40,120,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }));
  MATS = {
    silver: e(std(0xd3d7dc, .16, .92), 1.15), dark: e(std(0x07090c, .18, .7), 1.0),
    // smoked glass: nearly clear at the sides so the pale seats read, dark over the roof (alpha comes from the vertices)
    glass: e(new THREE.MeshStandardMaterial({ color: 0x030609, roughness: .05, metalness: 0, vertexColors: true, transparent: true, depthWrite: false }), .55),
    seat: std(0xf4eee1, .7, 0, { emissive: 0xb9b2a4, emissiveIntensity: .55 }), seatDark: std(0xd9d1c0, .75, 0, { emissive: 0x8d8678, emissiveIntensity: .45 }),
    cabin: std(0x232830, .7, .1), glow: basic(0x8fdcff), tyre: std(0x101214, .9, 0),
    blue: lit(0x55c3ff, 2.6), red: lit(0xff4132, 2.4), green: lit(0x3dff8a, 2.2), white: lit(0xf2f8ff, 1.8), amber: lit(0xffb65c, 2), seam: std(0x3a4047, .4, .6),
    rail: e(std(0x050608, .06, .5, { side: THREE.DoubleSide }), 1.5), blade: e(std(0x15191e, .3, .5, { side: THREE.DoubleSide }), .8), arm: e(std(0x1a1e24, .28, .6), 1.0), motor: e(std(0xc4c9cf, .2, .9), 1.1),
    skid: e(std(0x2a3038, .35, .8)), skidGlow: basic(0x9be4ff),
    disc: new THREE.MeshBasicMaterial({ color: 0xcfe2f2, transparent: true, opacity: .12, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    under: new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: .8 }),
  };
  return MATS;
}

// ---- geometry merging: every pod is a handful of meshes (one per material), so a street full of pods stays cheap
function mergeGeos(geos) {
  let n = 0; const parts = geos.map((g) => { const x = g.index ? g.toNonIndexed() : g; n += x.attributes.position.count; return x; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const x of parts) {
    pos.set(x.attributes.position.array, o * 3); if (x.attributes.normal) nor.set(x.attributes.normal.array, o * 3); if (x.attributes.uv) uv.set(x.attributes.uv.array, o * 2);
    o += x.attributes.position.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeBoundingSphere(); return g;
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
const TM = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V3(1, 1, 1));
class Parts {
  constructor() { this.m = new Map(); }
  add(key, geo, m4) { if (m4) geo.applyMatrix4(m4); if (!this.m.has(key)) this.m.set(key, []); this.m.get(key).push(geo); return this; }
  box(key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { return this.add(key, new THREE.BoxGeometry(w, h, d), TM(x, y, z, rx, ry, rz)); }
  build() { const out = {}; for (const [k, gs] of this.m) out[k] = mergeGeos(gs); return out; }
}
function glassGeo(side, top) {
  // one mesh; alpha rises from the belt line (clear) to the roof (dark), and the roof strip is dark
  const g = GB(), col = [];
  for (const [src, fn] of [[side, (b) => .2 + .66 * smooth(b * 1.15)], [top, () => .88]]) {
    const base = g.p.length / 3; g.p.push(...src.p); g.n.push(...src.n); g.t.push(...src.t); for (const i of src.ix) g.ix.push(i + base);
    for (let i = 0; i < src.t.length; i += 2) col.push(1, 1, 1, fn(src.t[i + 1]));
  }
  const geo = gbGeo(g); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); return geo;
}

function seatParts(P, x, z, w, hi) {
  const y = .36;
  P.box('seat', w, .16, .52, x, y + .08, z);
  P.box('seat', w, .66, .15, x, y + .44, z + .3, .22);
  P.box('seat', w * .62, .22, .12, x, y + .86, z + .4, .12);
  if (hi) {
    for (const sx of [-1, 1]) { P.box('seatDark', .07, .5, .2, x + sx * (w / 2 - .02), y + .42, z + .27, .22); P.box('seatDark', .06, .1, .4, x + sx * (w / 2 + .03), y + .26, z + .02); }
    for (let i = -1; i <= 1; i++) P.box('seatDark', w * .86, .012, .012, x, y + .3 + i * .16, z + .215 + (i + 1) * .037, .22);   // quilting lines
    P.box('glow', w * .5, .035, .02, x, y + .9, z + .335);
    P.box('glow', .02, .03, .34, x + w / 2 + .012, y + .12, z);
  }
}

const KIT = new Map();
function podKit(spec, hi) {
  const key = spec.name + (hi ? 'H' : 'L'); if (KIT.has(key)) return KIT.get(key);
  const { L, W, H } = spec, S = podShape(L, W, H), P = new Parts();
  const s = podSurface(S, hi ? 96 : 26, hi ? { glass: 12, top: 5, side: 3, low: 7, band: 5, mid: 4 } : { glass: 4, top: 2, side: 1, low: 3, band: 2, mid: 2 });
  const LN = podLines(S, hi), r = hi ? 1 : 1.5, zOf = (u) => S.zF + u * L;
  P.add('silver', gbGeo(s.B)); P.add('dark', gbGeo(s.dark)); P.add('dark', podBlade(S)); P.add('dark', podFinStrut(S));
  for (const [pts, rad] of [[LN.nose, .017], [LN.sillR, .012], [LN.sillL, .012], [LN.accR, .008], [LN.accL, .008]]) P.add('blue', tubeAlong(pts, rad * r));
  P.add('red', tubeAlong(LN.tail, .02 * r));
  // tail panel and a sensor ring on the nose (not a badge)
  const tw = S.w(1) * 1.5, th = S.yt(1) - S.yb(1);
  P.box('dark', tw * .8, th * .2, .04, 0, S.yb(1) + th * .16, S.zR + .005);
  P.add('white', new THREE.TorusGeometry(.045, .01, 6, 20), TM(0, S.ym(0) + .03, S.zF - .012));
  // cabin: dark tub, pale seats
  P.box('cabin', W * .8, .1, L * .56, 0, .33, zOf(.5));
  for (const [u, n] of spec.rows) {
    const z = zOf(u), span = W * .66, w = n === 3 ? span / 3 - .03 : .54;
    for (let i = 0; i < n; i++) seatParts(P, n === 3 ? -span / 2 + (i + .5) * span / 3 : (i ? 1 : -1) * .43 * (W / 2.05), z, w, hi);
  }
  if (hi) {
    for (const p of LN.seams) P.add('seam', tubeAlong(p, .005)); for (const p of LN.glassEdge) P.add('seam', tubeAlong(p, .012));
    // slim daylight-running lamps above the nose bar, and a second fine red line under the tail bar
    for (const pts of LN.drl) P.add('white', tubeAlong(pts, .009));
    P.add('red', tubeAlong(LN.tail2, .007));
    // flush door handles, charge port, roof sensor pod, fin camera, rear diffuser strakes
    for (const sx of [-1, 1]) for (const u of [.36, .6]) { const p = S.pt(u, .06, V3()); P.box('seam', .012, .022, .2, p.x * sx + sx * .004, p.y, p.z); }
    { const p = S.pt(.78, -.25, V3()); P.add('seam', new THREE.TorusGeometry(.06, .008, 6, 20), TM(p.x + .006, p.y, p.z, 0, Math.PI / 2, 0)); }
    P.add('dark', new THREE.SphereGeometry(.09, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), TM(0, S.yt(.14) - .02, zOf(.14), -.5));
    for (let i = -2; i <= 2; i++) P.box('seam', .018, th * .16, .09, i * tw * .13, S.yb(1) + th * .15, S.zR + .04);
    // cabin details: console with a light line, a forward screen shelf, floor light strips, the luggage cassette in the tail
    P.box('cabin', .2, .22, L * .26, 0, .47, zOf(.38)); P.box('glow', .03, .02, L * .24, 0, .59, zOf(.38));
    P.box('cabin', W * .6, .06, .3, 0, .7, zOf(.24), -.3); P.box('glow', W * .5, .015, .02, 0, .745, zOf(.25) + .14);
    P.box('glow', W * .34, .12, .012, 0, .82, zOf(.235), -.5);                                      // the forward screen
    for (const sx of [-1, 1]) P.box('glow', .015, .015, L * .46, sx * W * .37, .39, zOf(.5));
    P.box('cabin', 1.3 * (W / 2.05), .5, .75, 0, .63, zOf(.79)); P.box('amber', 1.2 * (W / 2.05), .03, .02, 0, .8, zOf(.79) - .38);   // cassette
  }
  const g = P.build(); g.glass = glassGeo(s.glass, s.glassTop);
  // hidden wheels: only the bottom of each tyre shows; they retract into the fairings in maglev mode
  const W2 = new Parts(), WR = .3, wx = S.hw - .36;
  for (const sx of [-1, 1]) for (const wz of [S.wf, S.wr]) {
    { // the fairing: a silver spat closing the wheel opening down to 6 cm above the road, with a blue hairline along its foot
      const u = (wz - S.zF) / L, x = S.w(u) + S.bul(wz) - .035, len = 1.2, sh = new THREE.Shape(), y0 = .06, y1 = .44, r = .1;
      sh.moveTo(-len / 2 + r, y0); sh.lineTo(len / 2 - r, y0); sh.quadraticCurveTo(len / 2, y0, len / 2, y0 + r); sh.lineTo(len / 2 - .12, y1); sh.lineTo(-len / 2 + .12, y1); sh.lineTo(-len / 2, y0 + r); sh.quadraticCurveTo(-len / 2, y0, -len / 2 + r, y0);
      const spat = new THREE.ExtrudeGeometry(sh, { depth: .05, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 2, curveSegments: 4 }).rotateY(Math.PI / 2).translate(sx * x - (sx > 0 ? .02 : -.03), 0, wz);
      P.add('silver', spat); P.box('blue', .012, .012, len - .25, sx * (x + .045 * sx / Math.abs(sx)), y0 + .02, wz);
    }
    const wxi = Math.min(wx, S.w((wz - S.zF) / L) + S.bul(wz) - .3);                 // inboard of the body side, also under the narrow nose
    W2.add('tyre', new THREE.CylinderGeometry(WR, WR, .24, hi ? 24 : 12).rotateZ(Math.PI / 2), TM(sx * wxi, WR, wz));
    if (hi) W2.add('seam', new THREE.CylinderGeometry(.2, .2, .245, 10).rotateZ(Math.PI / 2), TM(sx * wxi, WR, wz));
  }
  // built-in maglev: an underfloor magnet skid under each sill, with landing pads; it glows when levitating
  const K2 = new Parts();
  for (const sx of [-1, 1]) {
    K2.box('skid', .2, .09, L * .64, sx * (S.hw - .3), .085, zOf(.5));
    K2.box('skidGlow', .14, .02, L * .6, sx * (S.hw - .3), .035, zOf(.5));
    for (const u of [.24, .5, .76]) K2.box('skid', .26, .05, .3, sx * (S.hw - .3), .06, zOf(u));
  }
  const kit = { S, geo: g, wheels: W2.build(), skids: K2.build() };
  KIT.set(key, kit); return kit;
}

// ---- the roof rotors. All sizes are the design note's for the Five (5.5 m), scaled by length for the Duo.
const D35 = 35 * Math.PI / 180, ARM = 1.5, RAIL_X = .62, RAIL_W = .26, PIV = [2.5, 3.3], RAIL_S = [.85, 4.95], COAX = .3, LIFT = .12;
// the roof surface at a given distance from the centreline: [y, theta]
function roofAt(S, u, x) { const w = S.w(u), th = Math.acos(Math.pow(clamp(x / w, 0, 1), S.nU(u) / 2)); return S.pt(u, th, new THREE.Vector3()); }
const ROTORS = new Map();
function rotorKit(spec, S) {
  if (ROTORS.has(spec.name)) return ROTORS.get(spec.name);
  const k = spec.L / 5.5, xr = RAIL_X * spec.W / 2.05, armL = ARM * k, R = spec.rotor / 2, yAt = (s) => roofAt(S, clamp(s / 5.5, .02, .98), xr).y;
  // the two rails: gloss-black strips sunk flush into the roof shoulders, following the roofline
  const pos = [], ix = [], N = 28;
  for (const sx of [-1, 1]) { const o = pos.length / 3; for (let i = 0; i <= N; i++) { const u = lerp(RAIL_S[0], RAIL_S[1], i / N) / 5.5; for (const dx of [-RAIL_W / 2, RAIL_W / 2]) { const p = roofAt(S, u, xr + dx * k); pos.push(sx * p.x, p.y + .012, p.z); } }
    for (let i = 0; i < N; i++) { const a = o + i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const rail = new THREE.BufferGeometry(); rail.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rail.setIndex(ix); rail.computeVertexNormals();
  const hairPts = (sx) => { const q = []; for (let i = 0; i <= N; i++) { const p = roofAt(S, lerp(RAIL_S[0] + .05, RAIL_S[1] - .05, i / N) / 5.5, xr); q.push(new THREE.Vector3(sx * p.x, p.y + .03, p.z)); } return q; };
  const hairG = [], seamG = [];
  for (const sx of [-1, 1]) {
    hairG.push(tubeAlong(hairPts(sx), .011, 40));
    // gullwing halves: each side glass panel has a frame seam across it at the B-pillar line and closes on the rail
    for (const s of [2.25, 3.55]) { const u = s / 5.5, w = S.w(u), q = []; for (let i = 0; i <= 8; i++) { const x = lerp(xr + RAIL_W * k / 2 + .02, w * .985, i / 8), p = roofAt(S, u, x); q.push(new THREE.Vector3(sx * p.x * 1.006, p.y + .008, p.z)); } seamG.push(tubeAlong(q, .012, 10)); }
  }
  const hair = mergeGeos(hairG), seams = mergeGeos(seamG);
  // four arms: pivot on the rail near the roof crest; stowed they lie along the rail (front arms forward, rear arms back)
  const arms = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const s0 = PIV[sz < 0 ? 0 : 1], piv = V3(sx * xr, yAt(s0) + .03, S.zF + s0 * k), d0 = V3(0, (yAt(s0 + sz * ARM) - yAt(s0)), sz * armL).normalize();
    const d1 = V3(sx * Math.cos(D35) * Math.SQRT1_2, Math.sin(D35), sz * Math.cos(D35) * Math.SQRT1_2);
    arms.push({ sx, sz, piv, d0, d1, tip: piv.clone().addScaledVector(d1, armL) });
  }
  const P = new Parts(), chord = .245 * k;
  P.add('arm', new THREE.BoxGeometry(.11 * k, .15 * k, armL).translate(0, 0, armL / 2));                                    // carbon box beam, along local +z
  P.add('arm', new THREE.BoxGeometry(.2 * k, .1 * k, .34 * k).translate(0, -.02, .12));                                    // root shoe
  P.add('motor', new THREE.CylinderGeometry(.13 * k, .16 * k, COAX + .26, 14).translate(0, LIFT + COAX / 2 - .03, 0));      // the motor pod between the two rotors
  P.add('motor', new THREE.SphereGeometry(.13 * k, 12, 8).scale(1, .6, 1).translate(0, LIFT + COAX + .11, 0));
  { const b = new THREE.BoxGeometry(R - .1, .02, chord); const p = b.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), f = (x + (R - .1) / 2) / (R - .1); p.setZ(i, p.getZ(i) * (1 - .45 * f)); p.setY(i, p.getY(i) + p.getZ(i) * (.28 - .2 * f)); } b.translate((R - .1) / 2 + .1, 0, 0); b.computeVertexNormals(); P.add('blade', b); }   // tapered, twisted blade from the fold pin outward
  const g = P.build();
  // a static, deployed set for the pods in the fleets: arms, motor pods and the blur of the eight rotors
  const solid = [], discs = [], m4 = new THREE.Matrix4(), up = V3(0, 1, 0);
  for (const a of arms) { m4.lookAt(a.tip, a.piv, up).setPosition(a.piv); solid.push(g.arm.clone().applyMatrix4(m4)); m4.makeTranslation(a.tip.x, a.tip.y, a.tip.z); solid.push(g.motor.clone().applyMatrix4(m4));
    for (const h of [LIFT, LIFT + COAX]) discs.push(new THREE.CircleGeometry(R, 20).rotateX(-Math.PI / 2).translate(a.tip.x, a.tip.y + h, a.tip.z)); }
  const kit = { k, R, armL, arms, rail, hair, seams, arm: g.arm, motor: g.motor, blade: g.blade, disc: new THREE.CircleGeometry(R, 40).rotateX(-Math.PI / 2), band: new THREE.CylinderGeometry(.165 * k, .165 * k, .035, 18, 1, true).translate(0, LIFT + COAX / 2 - .03, 0), navLight: new THREE.SphereGeometry(.045, 10, 8).translate(0, LIFT + COAX + .2, 0), door: new THREE.BoxGeometry(RAIL_W * k, .014, armL * 1.08).translate(-RAIL_W * k / 2, 0, armL * .54), solid: mergeGeos([...solid, rail.clone().toNonIndexed()]), discs: mergeGeos(discs) };
  ROTORS.set(spec.name, kit); return kit;
}

export const POD_MODELS = {
  five: { L: 5.5, W: 2.05, H: 1.55, rotor: 2.3, seats: 5, name: 'X-75 Five Air', rows: [[.40, 2], [.615, 3]] },
  duo: { L: 4.2, W: 1.9, H: 1.45, rotor: 1.76, seats: 2, name: 'X-75 Duo Air', rows: [[.5, 2]] },
  lounge: { L: 7.2, W: 2.1, H: 1.6, rotor: 0, seats: 8, name: 'X-75 Lounge', rows: [[.30, 2], [.43, 2], [.56, 2], [.69, 2]] },
};
/**
 * makePod({model, detail, fans, env, bodyMat, shadow}) -> THREE.Group, nose at -Z, wheels on y = 0. userData:
 *   setFans(k)    the roof rotors: 0 = stowed in the rails (road mode) .. 1 = out and running. In between it plays the
 *                 deploy sequence: rail doors open, arms swing out and up, doors close, blades swing out as the rotors spin up
 *   setTilt(t)    0 = hover, 1 = rotors tilted 11 degrees forward for the cruise
 *   setMaglev(k)  0 = on its wheels, 1 = levitating on its own underfloor magnet skids (wheels retracted)
 *   spin(dt, rate) turns the rotors
 */
export function makePod(opts = {}) {
  const spec = POD_MODELS[opts.model || 'five'], hi = (opts.detail || 'high') === 'high';
  const M = podMaterials(opts.env), K = podKit(spec, hi), S = K.S;
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const matOf = (k) => k === 'silver' ? (opts.bodyMat || M.silver) : M[k], silverMeshes = [];
  for (const k of Object.keys(K.geo)) {
    if (k === 'glass') continue;
    const m = new THREE.Mesh(K.geo[k], matOf(k)); m.castShadow = !!opts.shadow && (k === 'silver' || k === 'dark'); body.add(m); if (k === 'silver') silverMeshes.push(m);
  }
  const wheels = new THREE.Group(); body.add(wheels);
  for (const k of Object.keys(K.wheels)) wheels.add(new THREE.Mesh(K.wheels[k], M[k]));
  const skids = new THREE.Group(); skids.visible = false; body.add(skids);
  for (const k of Object.keys(K.skids)) skids.add(new THREE.Mesh(K.skids[k], M[k]));
  const glass = new THREE.Mesh(K.geo.glass, M.glass); glass.renderOrder = 5; body.add(glass);
  const ug = new THREE.Mesh(new THREE.PlaneGeometry(S.W * 1.7, S.L * 1.25), M.under); ug.rotation.x = -Math.PI / 2; ug.position.y = .03; ug.renderOrder = 2; g.add(ug);
  // the roof rails (always there) and the four rotor arms that rise out of them
  const fans = []; let discMat = null, RK = null, spinUp = 0;
  if (spec.rotor > 0) { RK = rotorKit(spec, S); body.add(new THREE.Mesh(RK.rail, M.rail), new THREE.Mesh(RK.hair, M.blue), new THREE.Mesh(RK.seams, M.rail)); }
  if (RK && opts.fans !== false) {
    discMat = M.disc.clone(); const up = V3(0, 1, 0), mm = new THREE.Matrix4();
    for (const a of RK.arms) {
      const q0 = new THREE.Quaternion().setFromRotationMatrix(mm.lookAt(a.piv.clone().add(a.d0), a.piv, up)), q1 = new THREE.Quaternion().setFromRotationMatrix(mm.lookAt(a.tip, a.piv, up));
      const arm = new THREE.Mesh(RK.arm, M.arm); arm.position.copy(a.piv); arm.castShadow = !!opts.shadow; g.add(arm);
      const doorG = new THREE.Group(); doorG.position.set(a.piv.x + a.sx * RAIL_W * RK.k / 2 * 0, a.piv.y + .02, a.piv.z); doorG.quaternion.copy(q0); g.add(doorG);
      const hinge = new THREE.Group(); hinge.position.x = RAIL_W * RK.k / 2 * (a.sz * a.sx > 0 ? -1 : 1) * -1; doorG.add(hinge); const door = new THREE.Mesh(RK.door, M.rail); if (hinge.position.x < 0) door.scale.x = -1; hinge.add(door);
      const head = new THREE.Group(); head.rotation.order = 'YXZ'; g.add(head); const motor = new THREE.Mesh(RK.motor, M.motor); motor.castShadow = !!opts.shadow; head.add(motor);
      // a blue band on each motor pod lights when the arm's down-lock engages; position lights on the tips: red to port, green to starboard, white strobes at the rear
      const band = new THREE.Mesh(RK.band, M.blue); band.visible = false; head.add(band);
      const nav = new THREE.Mesh(RK.navLight, a.sz < 0 ? (a.sx < 0 ? M.red : M.green) : M.white); head.add(nav);
      const rotors = [];
      for (const [h, dir] of [[LIFT, 1], [LIFT + COAX, -1]]) {
        const rg = new THREE.Group(); rg.position.y = h; head.add(rg); const blades = [];
        for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(RK.blade, M.blade); if (dir < 0) b.scale.z = -1; rg.add(b); blades.push(b); }
        const disc = new THREE.Mesh(RK.disc, discMat); disc.position.y = .012; rg.add(disc);
        rotors.push({ rg, blades, dir: dir * (a.sx * a.sz > 0 ? 1 : -1), ang: 0 });
      }
      fans.push({ a, q0, q1, arm, doorG, hinge, head, rotors, band, nav, dir: new THREE.Vector3() });
    }
  }
  Object.assign(g.userData, { spec, shape: S, body, fans, wheels, fanK: -1, fanMode: 0, tilt: 0, underglow: ug, maglev: 0, gear: 1 });
  // The two sequences follow the design note (ROOF_ROTOR_DESIGN.md 3.2 and 3.3); they are not mirror images.
  //  DEPLOY, k 0..1 over about 9 s: rail doors open 110 deg (0-1.5 s) · arms swing 45 deg out and 35 deg up (1.5-6.5 s) ·
  //    down-locks engage and the blue lock bands light (6.5-7 s) · doors close flush (7-8.5 s) · rotors spin to idle and
  //    the blades swing out on their pins, locking by centrifugal force at about 15 % speed (7-9 s), lower rotor first.
  //  STOW, k 1..0 over about 10 s (s = 1 - k): the motors brake the rotors and index each hub at a fold position, turning
  //    only forwards (0-1.4 s) · fold springs swing the three blades back along the arm like closing a fan (1.3-2.2 s) ·
  //    doors open (2-3.5 s) · arms swing down into the troughs (3.5-8.5 s) · doors close and latch (8.5-10 s).
  const TAU3 = Math.PI * 2 / 3, wrapA = (x) => { x = (x + Math.PI) % (Math.PI * 2); return (x < 0 ? x + Math.PI * 2 : x) - Math.PI; };
  function pose(k, stow, j) {
    if (!stow) return { door: smooth(seg(k, 0, .167)) * (1 - smooth(seg(k, .778, .944))), out: smoother(seg(k, .167, .722)), lock: k >= .75,
      spin: smooth(seg(k, .778, 1)), unf: smooth(seg(k, .8 + .02 * j, .88 + .02 * j)), idx: 0 };
    const s = 1 - k;
    return { door: smooth(seg(s, .2, .35)) * (1 - smooth(seg(s, .85, 1))), out: 1 - smoother(seg(s, .35, .85)), lock: s < .36,
      spin: 1 - smooth(seg(s, 0, .1)), unf: 1 - smooth(seg(s, .13 + .015 * j, .21 + .015 * j)), idx: smooth(seg(s, .1, .14)) };
  }
  g.userData.setFans = (k, stow = false) => {
    k = clamp(k, 0, 1); const ud = g.userData, mode = stow ? 1 : 0, prevS = ud.fanMode ? 1 - ud.fanK : -1;
    if (k === ud.fanK && mode === ud.fanMode) return; ud.fanK = k; ud.fanMode = mode;
    const P0 = pose(k, stow, 0); spinUp = P0.spin; ud.rotorSpeed = spinUp;
    for (const f of fans) {
      const on = k > .001, { door, out } = P0; f.arm.visible = f.head.visible = on && out > .002; f.doorG.visible = on && door > .01;
      f.arm.quaternion.slerpQuaternions(f.q0, f.q1, out); f.dir.set(0, 0, 1).applyQuaternion(f.arm.quaternion);
      f.head.position.copy(f.a.piv).addScaledVector(f.dir, RK.armL);
      // the mast telescopes: out of the trough the coaxial pair stands at full spacing; going in, the upper rotor slides
      // down on to the lower one and the motor pod shortens, so the stowed package is about 0.22 m deep (design note 3.3)
      const mast = smooth(seg(out, .04, .45)); f.head.scale.y = lerp(.4, 1, mast); f.head.position.y -= .16 * (1 - smooth(seg(out, 0, .12)));
      f.hinge.rotation.z = (f.hinge.position.x < 0 ? -1 : 1) * 1.92 * door;                 // the rail door swings 110 degrees inward
      f.band.visible = P0.lock && out > .99;
      const fold = Math.atan2(f.dir.z, -f.dir.x), slope = Math.asin(clamp(f.dir.y, -1, 1));   // folded, the blades lie back along the arm, at its slope, clipped to it
      f.rotors.forEach((r, j) => {
        const P = pose(k, stow, j);
        // stowing: once the motors have braked, the hub turns on (never backwards) to the next fold position
        if (stow && 1 - k >= .1) { if (r.to === undefined || prevS < .1) { r.from = r.ang; r.to = Math.ceil(r.ang / TAU3 - 1e-6) * TAU3; } r.ang = lerp(r.from, r.to, P.idx); }
        else r.to = undefined;
        r.rg.rotation.y = r.ang * r.dir;
        const base = r.rg.rotation.y;
        r.blades.forEach((b, i) => {
          const t = i * TAU3, f0 = fold - base + (i - 1) * .1;                             // fanned slightly apart when folded
          b.rotation.y = t + wrapA(f0 - t) * (1 - P.unf);
          b.position.y = (i - 1) * .024 * (1 - P.unf);                                     // folded blades stack; they never cut through each other
          b.rotation.z = -Math.atan(Math.tan(slope) / f.head.scale.y) * (1 - P.unf);           // undo the mast's squash so the bundle keeps the arm's slope
        });
      });
    }
  };
  // the wheels: down on the ground, folded up into their fairings once the pod is a few metres up
  g.userData.setGear = (k) => { k = clamp(k, 0, 1); g.userData.gear = k; if (g.userData.maglev > .02) return; const w = smooth(1 - k); wheels.position.y = .26 * w; wheels.visible = w < .97; };
  g.userData.setTilt = (t) => { g.userData.tilt = t; for (const f of fans) f.head.rotation.x = -clamp(t, 0, 1) * .19; };
  g.userData.setMaglev = (k) => {
    k = clamp(k, 0, 1); if (k === g.userData.maglev) return; g.userData.maglev = k;
    wheels.position.y = .2 * smooth(k); wheels.visible = k < .97; skids.visible = k > .02; ug.scale.setScalar(1 + .25 * k);
  };
  let strobeT = 0;
  g.userData.spin = (dt, rate = 30) => {
    const w = rate * spinUp; if (discMat) discMat.opacity = .13 * smooth(seg(w, 8, 30));
    strobeT += dt; const flash = strobeT % 1.2 < .08;                                         // the white tip lights strobe once every 1.2 s
    for (const f of fans) { if (f.a.sz > 0) f.nav.visible = flash; for (const r of f.rotors) { r.ang = (r.ang + dt * w) % (Math.PI * 2); if (r.to === undefined) r.rg.rotation.y = r.ang * r.dir; } }
  };
  // Liveries for emergencies: 'medical' (white, blue beacons, MEDICAL sign) and 'priority' (a passenger pod the Hive has
  // diverted to carry a patient: its own silver, amber beacons). Beacons sit at both ends of each roof rail.
  if (RK) {
    const bG = new THREE.BoxGeometry(.07, .05, .22), beacons = new THREE.Group(); beacons.visible = false; body.add(beacons);
    const bm = [M.blue.clone(), M.red.clone()], am = M.amber;
    for (const sx of [-1, 1]) for (const s of [RAIL_S[0] + .12, RAIL_S[1] - .12]) { const p = roofAt(S, s / 5.5, RAIL_X * spec.W / 2.05); const b = new THREE.Mesh(bG, bm[0]); b.position.set(sx * p.x, p.y + .045, p.z); b.userData.side = sx * (s < 3 ? 1 : -1); beacons.add(b); }
    const signs = {}; let livery = 'normal', bt = 0;
    const whiteMat = M.silver.clone(); whiteMat.color.set(0xf6f7f9); whiteMat.metalness = .35; whiteMat.roughness = .22;
    g.userData.setLivery = (kind = 'normal') => {
      livery = kind; for (const m of silverMeshes) m.material = kind === 'medical' ? whiteMat : (opts.bodyMat || M.silver);
      beacons.visible = kind !== 'normal'; for (const k of Object.keys(signs)) signs[k].visible = false;
      if (kind !== 'normal') { if (!signs[kind]) { const sp = holo(kind === 'medical' ? ['✚ MEDICAL', 'Hive priority'] : ['PRIORITY', 'patient aboard'], { size: .9, color: kind === 'medical' ? '#ff6b6b' : '#ffc46b', w: 520 }); sp.position.set(0, S.H + 1.15, S.zF + spec.L * .45); body.add(sp); signs[kind] = sp; } signs[kind].visible = true; }
    };
    g.userData.tick = (dt) => {                                                            // beacons flash in turn, about 2.5 times a second
      if (livery === 'normal') return; bt += dt; const ph = Math.floor(bt * 5) % 2;
      for (const b of beacons.children) { const on = (b.userData.side > 0) === (ph === 0); b.material = livery === 'medical' ? (on ? bm[0] : bm[1]) : am; b.visible = livery === 'medical' || on; }
    };
  } else { g.userData.setLivery = () => {}; g.userData.tick = () => {}; }
  g.userData.setFans(0); g.userData.setGear(1);
  return g;
}

// ---- traffic swarms: many pods of one model drawn with three instanced meshes (body; lights and seats; glass),
// so a highway full of pods costs a handful of draw calls
function colored(list) {
  let n = 0; const parts = list.map(([g, c]) => { const x = g.index ? g.toNonIndexed() : g; n += x.attributes.position.count; return [x, c]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const [x, c] of parts) {
    const k = x.attributes.position.count; pos.set(x.attributes.position.array, o * 3); if (x.attributes.normal) nor.set(x.attributes.normal.array, o * 3);
    for (let i = 0; i < k; i++) col.set(c, (o + i) * 3); o += k;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
const SWARM = new Map(); let SWM = null;
const _m4 = new THREE.Matrix4(), _p3 = new THREE.Vector3(), _s3 = new THREE.Vector3(1, 1, 1), _z3 = new THREE.Vector3(0, 0, 0), _eu = new THREE.Euler(0, 0, 0, 'YXZ'), _qq = new THREE.Quaternion(), _col = new THREE.Color();
/** podSwarm(model, env, count, {wheels}) -> { group, put(i, x, y, z, yaw, pitch), hide(i), tint(i, hex), commit() } */
export function podSwarm(model, env, count, opts = {}) {
  const spec = POD_MODELS[model], K = podKit(spec, false), air = !!opts.air && spec.rotor > 0, key = model + (opts.wheels ? 'W' : 'M') + (air ? 'A' : ''), M = podMaterials(env), RK = spec.rotor > 0 ? rotorKit(spec, K.S) : null;
  let G = SWARM.get(key);
  if (!G) {
    const C = { silver: [.83, .84, .86], dark: [.03, .04, .05], cabin: [.14, .16, .19], seam: [.2, .22, .25], tyre: [.06, .07, .08], skid: [.16, .19, .22] };
    const L = { blue: [.33, .76, 1], red: [1, .25, .2], white: [.95, .97, 1], amber: [1, .7, .35], seat: [.96, .93, .88], seatDark: [.85, .82, .75], glow: [.56, .86, 1], skidGlow: [.6, .9, 1] };
    const body = [], lights = [], all = { ...K.geo, ...(opts.wheels ? K.wheels : K.skids) };
    for (const [k, g] of Object.entries(all)) { if (k === 'glass') continue; if (C[k]) body.push([g, C[k]]); else if (L[k]) lights.push([g, L[k]]); }
    if (RK) { body.push([air ? RK.solid : RK.rail, [.02, .025, .03]], [RK.seams, [.02, .025, .03]]); lights.push([RK.hair, L.blue]); }                          // the roof rails; in the air, the arms and motor pods too
    G = { body: colored(body), lights: colored(lights), glass: K.geo.glass }; SWARM.set(key, G);
  }
  if (!SWM) SWM = { body: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .85, roughness: .2, envMap: env, envMapIntensity: 1.1 }), lights: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) };
  const body = new THREE.InstancedMesh(G.body, SWM.body, count), lights = new THREE.InstancedMesh(G.lights, SWM.lights, count), glass = new THREE.InstancedMesh(G.glass, M.glass, count);
  const discs = air ? new THREE.InstancedMesh(RK.discs, M.disc, count) : null; if (discs) discs.renderOrder = 6;
  glass.renderOrder = 5; const group = new THREE.Group(); for (const m of [body, lights, glass, discs]) if (m) { m.frustumCulled = false; group.add(m); }
  body.castShadow = !!opts.shadow;
  const setM = (i) => { body.setMatrixAt(i, _m4); lights.setMatrixAt(i, _m4); glass.setMatrixAt(i, _m4); if (discs) discs.setMatrixAt(i, _m4); };
  return {
    group, count, L: spec.L,
    put(i, x, y, z, yaw = -Math.PI / 2, pitch = 0) { _m4.compose(_p3.set(x, y, z), _qq.setFromEuler(_eu.set(pitch, yaw, 0)), _s3); setM(i); },
    hide(i) { _m4.compose(_p3.set(0, -50, 0), _qq.identity(), _z3); setM(i); },
    tint(i, hex) { body.setColorAt(i, _col.setHex(hex)); },
    commit() { body.instanceMatrix.needsUpdate = lights.instanceMatrix.needsUpdate = glass.instanceMatrix.needsUpdate = true; if (discs) discs.instanceMatrix.needsUpdate = true; if (body.instanceColor) body.instanceColor.needsUpdate = true; },
  };
}
