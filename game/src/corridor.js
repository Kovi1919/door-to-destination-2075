// HIGH-SPEED MODE: a multi-lane maglev highway (user's directions, 2026-11-24). Pods ride it on their OWN built-in
// maglev, one by one: they are not coupled into trains and there are no carrier sleds. Each direction has two lanes,
// like a motorway: an outer SPEED-UP lane (also the slow-down lane) and an inner FULL-SPEED lane at 550 km/h.
//
// The ride is one unbroken path, so nothing jumps: from the landing pad (or the road from the Gate or the city) the
// pod drives to the foot of the on-ramp and up it on its wheels, joining the queue of pods already on the ramp; the
// track's linear motor accelerates it at 0.12 g along the speed-up (merge) lane, and above about 50 km/h its passive
// magnet skids lift it and the wheels retract; the Hive holds a gap and it moves over into the full-speed lane;
// near the far port it moves back out, brakes, lowers its wheels and takes the off-ramp towards the Gate or the city.
// Every other pod on the ramps follows the same path a little earlier or later, and takes a gap of its own.
// SPACING (bible 14, 26 Nov 2026): the full-speed lane runs at a 2-second headway, one pod about every 306 m at
// 550 km/h (1,800 pods an hour per lane), with block braking. Close-gap platooning is only a later upgrade, if trials
// prove it, and is not shown here.
// Variant 'trunk': the powered grid trunk, a dual carriageway where pods run on wheels at 250 km/h.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, smooth, seg, mulberry32, makeCanvas, canvasTex, textSprite, addClouds, asset, leafMat, holo, spring } from './util.js';
import DATA from '../data/journeys.json';
import { makePod } from './pod.js';
import { makeSky, Fleet, HWY, addPad, cityBackdrop, airportBackdrop, touchingPods } from './scenery.js';

const { DECK, ZF, ZS, ZR, RAMP0, RAMP1, MERGE, ZPAD } = HWY;
const HS_KMH = (DATA.speeds && DATA.speeds.hs_kmh) || 550, TRUNK_KMH = (DATA.speeds && DATA.speeds.trunk_kmh) || 250;   // the timing model's speeds
const PYL = 32, NSEG = 120, SLOT = HS_KMH / 3.6 * 2, NSLOT = 96, WIN = SLOT * NSLOT;   // SLOT: one 2 s headway at 550 km/h, about 306 m
const T = { LEV: .27, ACC1: .45, MRG1: .5, OUT0: .65, DEC0: .7, DEC1: .84 }, SECS = 32;
const JX = RAMP0 - 30, PADX = JX - 40, DIAG = Math.hypot(40, ZPAD - ZR), LA = DIAG + (6 - JX);   // entry path: pad -> road -> ramp -> bay at x = 6
// The Hive's slot plan. The full-speed lane is a stream of slots one 2 s headway long (about 306 m). Near a port the
// slots next to ours are kept for the pods coming up the ramp: ours is slot 0, and the pods queuing on our ramp take
// slots -4 to 4, in order; the stream and the pods joining from other ports use the rest.
const OTHERS = [-4, -3, -2, -1, 1, 2, 3, 4];
const NEXTRA = 14, NOPP_IN = 42, NOPP_OUT = 20;
const wrapW = (d) => ((d % WIN) + WIN * 1.5) % WIN - WIN / 2;

export class CorridorScene {
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 1, .3, 30000);
    this._build();
  }
  _build() {
    const S = this.scene, r = mulberry32(31), env = this.ctx.env;
    S.background = new THREE.Color(0x9ec3e6); S.fog = new THREE.Fog(0xb9d3ea, 900, 9000);
    this.sky = makeSky(S, 20000, V3(-.5, .55, .6));
    this.hemi = new THREE.HemisphereLight(0xe2f0ff, 0x56603e, 1.1); S.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xfff1dc, 2.4); this.sunL.castShadow = true;
    Object.assign(this.sunL.shadow.camera, { left: -46, right: 46, top: 26, bottom: -26, near: 10, far: 500 }); this.sunL.shadow.mapSize.set(1024, 1024);
    S.add(this.sunL); S.add(this.sunL.target);
    const fields = canvasTex(makeCanvas(1024, 1024, (x, w, h) => {
      const cols = ['#7f9a5a', '#9aa865', '#b8b071', '#6f8c4f', '#a7b67a', '#c4b77d', '#88a560'];
      x.fillStyle = '#8aa15c'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { x.fillStyle = cols[Math.floor(r() * cols.length)]; x.fillRect(r() * w, r() * h, 40 + r() * 140, 30 + r() * 100); }
      x.strokeStyle = 'rgba(70,60,45,.3)'; x.lineWidth = 2; for (let i = 0; i < 26; i++) { x.beginPath(); x.moveTo(r() * w, 0); x.lineTo(r() * w, h); x.stroke(); x.beginPath(); x.moveTo(0, r() * h); x.lineTo(w, r() * h); x.stroke(); }
      x.strokeStyle = '#5f9fc4'; x.lineWidth = 12; x.beginPath(); x.moveTo(0, h * .3); x.bezierCurveTo(w * .3, h * .2, w * .6, h * .55, w, h * .4); x.stroke();
      for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(46,82,40,.85)'; x.beginPath(); x.arc(r() * w, r() * h, 8 + r() * 30, 0, 7); x.fill(); }
    }));
    fields.wrapS = fields.wrapT = THREE.RepeatWrapping; fields.repeat.set(40, 40); this.fields = fields;
    this.ground0 = mesh(new THREE.PlaneGeometry(40000, 40000), std(0xffffff, 1, 0, { map: fields }), 0, 0, 0, S, false, true); this.ground0.rotation.x = -Math.PI / 2;
    this.clouds = addClouds(S, 16, 0, 9000, 7000, 500, 1000, 700, 21);
    // ---- the highway deck: four maglev lanes (two each way). Built once as instances; the group steps along with the pod.
    const conc = std(0xc8c6c0, .8, .05), concD = std(0x9c9a94, .85), steel = std(0x4a525c, .3, .85, { envMap: env }), laneM = std(0x23282f, .55, .5), white = basic(0xe9eef2), blue = basic(0x6fc6ff), amber = basic(0xffc15a);
    const G = new THREE.Group(); S.add(G); this.guide = G;
    const inst = (geo, mat, list, shadow) => { const im = new THREE.InstancedMesh(geo, mat, NSEG * list.length); const m4 = new THREE.Matrix4(); let k = 0; for (let i = 0; i < NSEG; i++) for (const [y, z, dx = 0] of list) { m4.makeTranslation(i * PYL + PYL / 2 + dx, y, z); im.setMatrixAt(k++, m4); } im.frustumCulled = false; im.castShadow = !!shadow; im.receiveShadow = true; G.add(im); return im; };
    inst(new THREE.BoxGeometry(PYL, 1.4, 15.6), conc, [[DECK - .7, 0]], true);                                                 // deck slab
    inst(new THREE.BoxGeometry(PYL, .05, 2.5), laneM, [[DECK + .025, ZF], [DECK + .025, ZS], [DECK + .025, -ZF], [DECK + .025, -ZS]]);   // the four lanes: stator and guidance flush in the deck
    inst(new THREE.BoxGeometry(PYL * .5, .012, .07), blue, [[DECK + .056, ZF + .62], [DECK + .056, ZF - .62], [DECK + .056, -ZF + .62], [DECK + .056, -ZF - .62]]);   // full-speed lanes: blue guide lines
    inst(new THREE.BoxGeometry(PYL * .5, .012, .07), amber, [[DECK + .056, ZS + .62], [DECK + .056, ZS - .62], [DECK + .056, -ZS + .62], [DECK + .056, -ZS - .62]]); // speed-up / slow-down lanes: amber
    inst(new THREE.BoxGeometry(6, .012, .16), white, [[DECK + .03, (ZF + ZS) / 2, -8], [DECK + .03, (ZF + ZS) / 2, 8], [DECK + .03, -(ZF + ZS) / 2, -8], [DECK + .03, -(ZF + ZS) / 2, 8]]);   // dashed lane lines
    inst(new THREE.BoxGeometry(PYL, .012, .14), white, [[DECK + .03, 7.15], [DECK + .03, -7.15], [DECK + .03, .55], [DECK + .03, -.55]]);
    inst(new THREE.BoxGeometry(.55, .014, 2.1), std(0x7d8a98, .3, .85, { envMap: env }), [[DECK + .053, ZF, 0], [DECK + .053, ZS, 0], [DECK + .053, -ZF, 0], [DECK + .053, -ZS, 0], [DECK + .053, ZF, 16], [DECK + .053, ZS, 16], [DECK + .053, -ZF, 16], [DECK + .053, -ZS, 16]]);   // stator segments: slim metal coil plates across each lane, every 16 m; they make the speed readable
    inst(new THREE.BoxGeometry(PYL, .8, .4), conc, [[DECK + .4, 0]]);                                                          // central barrier
    inst(new THREE.BoxGeometry(PYL, .08, .1), steel, [[DECK + .84, 0]]);
    inst(new THREE.BoxGeometry(PYL, 1.3, .05), std(0x9fc4dd, .1, .5, { transparent: true, opacity: .3 }), [[DECK + 1.5, 0]]); inst(new THREE.BoxGeometry(PYL, .06, .08), steel, [[DECK + 2.17, 0]]);   // glass screen between the two directions
    inst(new THREE.BoxGeometry(.12, .9, .12), steel, [[DECK + 1.25, 0, 0], [DECK + 1.25, 0, 16]]); inst(new THREE.SphereGeometry(.12, 6, 5), basic(0xfff1c9), [[DECK + 1.75, 0, 0], [DECK + 1.75, 0, 16]]);   // marker lights on the barrier
    inst(new THREE.BoxGeometry(PYL, .5, .3), conc, [[DECK + .25, -7.6]]);                                                      // far parapet
    inst(new THREE.BoxGeometry(PYL, 1.5, .06), std(0x9fc4dd, .1, .5, { transparent: true, opacity: .22 }), [[DECK + 1.25, -7.6]]);   // glass wind screen on the far side
    this.wallOut = inst(new THREE.BoxGeometry(PYL, .5, .3), conc, [[DECK + .25, 7.6]]);                                        // near parapet (opened at the ramps)
    inst(new THREE.CylinderGeometry(1.1, 1.5, DECK - 1.4, 12), concD, [[(DECK - 1.4) / 2, 0, -PYL / 2]], true);                // pylons
    inst(new THREE.BoxGeometry(2.6, 1, 12.5), concD, [[DECK - 1.9, 0, -PYL / 2]]);
    inst(new THREE.BoxGeometry(PYL, .28, .4), std(0x2f353c, .6, .4), [[DECK - 1.56, 7.45], [DECK - 1.56, -7.45]]);                  // cable trays under both edges
    inst(new THREE.BoxGeometry(1.5, .8, .55), std(0xdfe4ea, .4, .5, { envMap: env }), [[DECK + .9, -7.15, -PYL / 2]]);              // linear-motor power cabinets, one a span
    inst(new THREE.BoxGeometry(.3, .1, .04), basic(0x6be39a), [[DECK + 1.1, -6.86, -PYL / 2]]);
    inst(new THREE.BoxGeometry(.22, .02, .1), basic(0xfff6d8), [[DECK + .04, 7.15, -12], [DECK + .04, 7.15, -4], [DECK + .04, 7.15, 4], [DECK + .04, 7.15, 12], [DECK + .04, .55, -12], [DECK + .04, .55, -4], [DECK + .04, .55, 4], [DECK + .04, .55, 12]]);   // road studs
    inst(new THREE.BoxGeometry(PYL, .05, .05), steel, [[DECK + 2.02, -7.6]]);                                                  // top rail of the wind screen
    const gan = new THREE.Group(); G.add(gan); const gm = std(0x3a4048, .4, .7);                                               // gantries with lane signals every fourth span
    for (let i = 2; i < NSEG; i += 4) { const x = i * PYL; box(.35, .45, 16.4, gm, x, DECK + 6.3, 0, gan); box(.35, 6.4, .35, gm, x, DECK + 3.2, 8, gan); box(.35, 6.4, .35, gm, x, DECK + 3.2, -8, gan); for (const [z, c] of [[ZF, blue], [-ZF, blue], [ZS, amber], [-ZS, amber]]) box(.2, .5, 1.6, c, x - .2, DECK + 5.8, z, gan); }
    // ---- grid trunk: a powered dual carriageway at ground level
    this.trunkG = new THREE.Group(); S.add(this.trunkG);
    const tr = canvasTex(makeCanvas(256, 256, (x, w, h) => { x.fillStyle = '#30353b'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4f4ee'; x.fillRect(0, 0, w, 3); x.fillRect(0, h - 3, w, 3); x.fillRect(0, h / 2 - 2, w * .5, 4); }));
    tr.wrapS = THREE.RepeatWrapping; tr.repeat.set(400, 1);
    for (const zc of [0, -14]) {
      const tm = mesh(new THREE.PlaneGeometry(20000, 9), std(0xffffff, .9, 0, { map: tr }), 0, .05, zc, this.trunkG, false, true); tm.rotation.x = -Math.PI / 2;
      for (const z of [-2.2, 2.2]) { const s = mesh(new THREE.PlaneGeometry(20000, .25), basic(0xffd166, { transparent: true, opacity: .8 }), 0, .07, zc + z, this.trunkG); s.rotation.x = -Math.PI / 2; }   // power strips
    }
    for (const z of [5.2, -19.2]) box(20000, .9, .35, std(0xb8b6b0, .7), 0, .45, z, this.trunkG);
    box(20000, .5, 3.6, std(0x5f7f4c, 1), 0, .25, -7, this.trunkG);                                                            // planted median
    {
      const gN = 100, g2 = new THREE.InstancedMesh(new THREE.BoxGeometry(.4, .5, 25.6), gm, gN), leg = new THREE.InstancedMesh(new THREE.BoxGeometry(.4, 6.5, .4), gm, gN * 2), lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(.2, .12, 22), blue, gN), m4 = new THREE.Matrix4();
      for (let i = 0; i < gN; i++) { const x = (i - gN / 2) * 200; m4.makeTranslation(x, 6.6, -7); g2.setMatrixAt(i, m4); m4.makeTranslation(x, 6.3, -7); lamp.setMatrixAt(i, m4); m4.makeTranslation(x, 3.25, -19.8); leg.setMatrixAt(i * 2, m4); m4.makeTranslation(x, 3.25, 5.8); leg.setMatrixAt(i * 2 + 1, m4); }
      for (const im of [g2, leg, lamp]) { im.frustumCulled = false; this.trunkG.add(im); }
    }
    // ---- ports: an on-ramp (dir +1) or off-ramp (dir -1) beside the deck, joining the outer lane over a merge taper
    const mkPort = (dir) => {
      const g = new THREE.Group(); S.add(g); const len = RAMP1 - RAMP0, ang = Math.atan2(DECK, len), hyp = Math.hypot(DECK, len), mid = dir * (RAMP0 + RAMP1) / 2;
      const ramp = box(hyp, .5, 3.6, conc, mid, DECK / 2 - .25, ZR, g, true, true); ramp.rotation.z = dir * ang;
      for (const z of [ZR - 1.7, ZR + 1.7]) { const w = box(hyp, .5, .25, conc, mid, DECK / 2 + .2, z, g); w.rotation.z = dir * ang; const l = box(hyp, .04, .05, amber, mid, DECK / 2 + .47, z, g); l.rotation.z = dir * ang; }
      for (let i = 1; i < 4; i++) box(1.2, DECK * (1 - i / 4), 2.8, concD, dir * (RAMP1 + (RAMP0 - RAMP1) * i / 4), DECK * (1 - i / 4) / 2 - .3, ZR, g, true);
      const bayL = MERGE - RAMP1 + 20;                                                                                        // the bay at the top of the ramp, and the taper into the outer lane
      box(bayL, 1.4, 3.8, conc, dir * (RAMP1 + bayL / 2), DECK - .7, ZR + .1, g, true, true);
      box(bayL, .05, 2.5, laneM, dir * (RAMP1 + bayL / 2), DECK + .025, ZR, g); box(bayL, .5, .3, conc, dir * (RAMP1 + bayL / 2), DECK + .25, ZR + 1.85, g);
      for (let i = 0; i < 9; i++) box(4, .012, .3, amber, dir * (4 + i * 8), DECK + .03, lerp(ZR - 1.5, ZS + 1.4, i / 8), g);          // chevrons along the taper
      box(520, .05, 6.5, std(0x30353b, .9), dir * (RAMP0 - 260), .03, ZR, g, false, true);                                    // the road at the foot of the ramp
      for (let i = 0; i < 26; i++) box(5, .012, .14, white, dir * (RAMP0 - 12 - i * 20), .06, ZR, g);
      box(7, 5.5, 5, std(0xe8eef5, .45, .3, { envMap: env }), dir * (RAMP0 - 8), 2.75, ZR + 8, g, true); box(7.4, .3, 5.4, gm, dir * (RAMP0 - 8), 5.65, ZR + 8, g); box(5, 1.6, .1, basic(0x9fd8f5), dir * (RAMP0 - 8), 3.4, ZR + 5.45, g);   // port control cabin
      const sign = textSprite(dir > 0 ? ['High-speed road · on-ramp', 'speed-up lane · lift-off at 50 km/h · wheels up'] : ['Off-ramp', 'slow-down lane · wheels down · road mode'], { size: 2.6, accent: '#9b8cff', w: 900 });
      sign.position.set(dir * -40, DECK + 6.5, ZR + 4); g.add(sign);
      { const hs = holo(dir > 0 ? [String(HS_KMH), 'full-speed lane ahead'] : ['50', 'wheels down · road mode'], { size: 3.4, color: dir > 0 ? '#b9a8ff' : '#ffd27a', w: 520 }); hs.position.set(dir * 30, DECK + 6.2, ZR); g.add(hs); }
      return g;
    };
    this.port = mkPort(1); this.port2 = mkPort(-1);
    this.padG = new THREE.Group(); S.add(this.padG); addPad(this.padG, PADX, ZPAD, env, 1);
    this.city = cityBackdrop(7, env); S.add(this.city); this.airport = airportBackdrop(env); S.add(this.airport);
    // ---- pods: ours in full detail; everything else is instanced
    this.pod = makePod({ model: 'five', env, detail: 'high', shadow: true }); S.add(this.pod);
    // Pods that join from another port (kind +1) or leave for one (kind -1) while we watch. Each runs the same speed
    // profile as ours and has a slot of its own; a candidate is kept only if it never comes near any other pod.
    this.vmax = HS_KMH; this._path();
    const rr = mulberry32(3), free = []; for (let k = -NSLOT / 2; k < NSLOT / 2; k++) if (Math.abs(k) > 4) free.push(k);   // slots -4 to 4 belong to our ramp queue (OTHERS)
    this.extras = [];
    for (let n = 0; n < 400 && this.extras.length < NEXTRA; n++) {
      const kind = this.extras.length % 2 ? -1 : 1, k = kind > 0 ? 5 + Math.floor(rr() * 20) : -5 - Math.floor(rr() * 20), p0 = +(.5 + rr() * .13).toFixed(3), e = [kind, k, p0];
      if (this.extras.some((x) => x[1] === k) || !this._fits(e)) continue; this.extras.push(e);
    }
    const taken = new Set(this.extras.map((e) => e[1])); this.plain = free.filter((k) => !taken.has(k));
    this.oppIn = []; for (let i = 0; i < NOPP_IN; i++) this.oppIn.push((i + .15 + rr() * .4) * (WIN / NOPP_IN)); this.oppOut = []; for (let i = 0; i < NOPP_OUT; i++) this.oppOut.push((i + .15 + rr() * .5) * (WIN / NOPP_OUT));
    this.fleet = new Fleet(env, this.plain.length + this.extras.length + OTHERS.length + NOPP_IN + NOPP_OUT, { seed: 11 }); S.add(this.fleet.group);
    // the Hive's moving blocks: a short light on both guide lines at every slot boundary of the full-speed lane, travelling
    // with the stream at 550 km/h, so the 2 s headway (about 306 m) that keeps the pods apart can be seen
    { const m = basic(0x9fe2ff); m.color.multiplyScalar(1.7); this.blockM = new THREE.InstancedMesh(new THREE.BoxGeometry(5, .03, .1), m, NSLOT * 2); this.blockM.frustumCulled = false; this.blockM.visible = false; S.add(this.blockM); this._bm4 = new THREE.Matrix4(); }
    this.tFleet = new Fleet(env, 46, { wheels: true, seed: 23 }); S.add(this.tFleet.group);
    this.tCars = []; for (let i = 0; i < 46; i++) { const lane = i < 12 ? 0 : i < 22 ? 1 : i < 34 ? 2 : 3, j = i - [0, 12, 22, 34][lane], n = [12, 10, 12, 12][lane]; this.tCars.push({ lane, off: lane === 1 ? (j + .5) * 90 : (j + .15 + rr() * .45) * (900 / n) }); }   // evenly spaced in each lane: no pod catches another
    // ---- scenery streaming past: trees and farmsteads in a repeating tile, hills, wind turbines
    const TILE = 4000; this.TILE = TILE;
    const mkTile = () => {
      const g = new THREE.Group(), N = 420, tr2 = new THREE.InstancedMesh(asset('crown0'), leafMat(0x4c7040), N), tk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.25, .35, 1, 6), std(0x5a4636, .9), N);
      const hN = 60, hw = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xece4d4, .85), hN), hr = new THREE.InstancedMesh(new THREE.ConeGeometry(.75, .6, 4).rotateY(Math.PI / 4), std(0x9a4f3c, .8), hN);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), r2 = mulberry32(5);
      for (let i = 0; i < N; i++) { const x = r2() * TILE, z = (r2() < .5 ? -1 : 1) * (60 + Math.pow(r2(), 2) * 900), s = 3 + r2() * 5; m4.compose(V3(x, s * 1.6, z), q, V3(s, s * 1.3, s)); tr2.setMatrixAt(i, m4); m4.compose(V3(x, s * .5, z), q, V3(1, s, 1)); tk.setMatrixAt(i, m4); }
      for (let i = 0; i < hN; i++) { const x = r2() * TILE, z = (r2() < .5 ? -1 : 1) * (90 + r2() * 700), w = 9 + r2() * 6, d = 10 + r2() * 6, h = 5 + r2() * 3; m4.compose(V3(x, h / 2, z), q, V3(w, h, d)); hw.setMatrixAt(i, m4); m4.compose(V3(x, h + 1.6, z), q, V3(w, 5.4, d)); hr.setMatrixAt(i, m4); }
      for (const im of [tr2, tk, hw, hr]) { im.frustumCulled = false; g.add(im); }
      // two country-road bridges over the highway in every 4 km, with their embankments and a pod or two crossing
      const conc2 = std(0xbdbab2, .85), road2 = std(0x30353b, .9), grass = std(0x6f8c4f, 1);
      for (const bx of [1250, 3150]) {
        box(9, 1.1, 52, conc2, bx, DECK + 8.2, -2, g, true); box(9.6, .9, .3, conc2, bx, DECK + 9.1, 24, g); for (const s of [-1, 1]) box(.25, .9, 52, std(0x8e98a4, .4, .7), bx + s * 4.4, DECK + 9.2, -2, g);
        for (const z of [22, -26]) box(2.2, DECK + 7.6, 1.4, conc2, bx, (DECK + 7.6) / 2, z, g, true);
        for (const s of [-1, 1]) { const zc = s > 0 ? 24 + 70 : -28 - 70; { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(142, 0); sh.lineTo(0, 17); sh.closePath(); const wg = new THREE.ExtrudeGeometry(sh, { depth: 26, bevelEnabled: false }).rotateY(-s * Math.PI / 2).translate(s * 13, 0, 0); mesh(wg, grass, bx, 0, s > 0 ? 24 : -28, g); }   // a solid earth ramp up to the bridge
        const rd = box(7, .12, 143, road2, bx, 8.62, zc, g); rd.rotation.x = s * .1192; box(7, .08, 900, road2, bx, .04, s > 0 ? 24 + 140 + 450 : -28 - 140 - 450, g); }
      }
      // a power line marching across the fields, and a solar farm
      { const lat = std(0x7d8794, .5, .6), wire = basic(0x2a3038); for (let i = 0; i < 8; i++) { const px = i * 500 + 120; box(1.2, 44, 1.2, lat, px, 22, -230, g, true); box(1, 1, 22, lat, px, 40, -230, g); box(1, 1, 14, lat, px, 33, -230, g); } for (const [y, z] of [[39.4, -240], [39.4, -220], [32.4, -236], [32.4, -224]]) box(TILE, .12, .12, wire, TILE / 2, y, z, g); }
      { const pN = 14 * 9, pan = new THREE.InstancedMesh(new THREE.BoxGeometry(9, .2, 4.4), std(0x1c3a6e, .25, .7, { envMap: env }), pN), qq = new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), .45); let k = 0;
        for (let i = 0; i < 14; i++) for (let j = 0; j < 9; j++) { m4.compose(V3(2050 + i * 11, 2.2, 150 + j * 7.5), qq, V3(1, 1, 1)); pan.setMatrixAt(k++, m4); } pan.frustumCulled = false; g.add(pan); }
      // a river under the viaduct
      { const rv = mesh(new THREE.PlaneGeometry(46, 2400), std(0x4f8fb5, .2, .3, { envMap: env }), 2700, .06, 0, g); rv.rotation.x = -Math.PI / 2; rv.rotation.z = .16; for (const s of [-1, 1]) { const bk = mesh(new THREE.PlaneGeometry(10, 2400), std(0xbfb48a, 1), 2700 + s * 27, .05, 0, g); bk.rotation.x = -Math.PI / 2; bk.rotation.z = .16; } }
      S.add(g); return g;
    };
    this.tiles = [mkTile(), mkTile()];
    this.hills = [];
    for (let i = 0; i < 22; i++) { const h = mesh(new THREE.SphereGeometry(1, 16, 10), std(0x6d8a5a, 1), 0, 0, 0, S); h.scale.set(500 + r() * 900, 120 + r() * 200, 300 + r() * 500); h.userData = { x: r() * 16000 - 8000, z: (r() < .5 ? -1 : 1) * (1400 + r() * 2500) }; this.hills.push(h); }
    this.turbines = [];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group(); box(1.4, 90, 1.4, std(0xf0f2f4, .5), 0, 45, 0, g); const rot = new THREE.Group(); rot.position.set(0, 90, 1.2); g.add(rot);
      for (let b = 0; b < 3; b++) { const bl = box(1.2, 44, .4, std(0xf0f2f4, .5), 0, 22, 0); const pv = new THREE.Group(); pv.rotation.z = b * 2.094; pv.add(bl); rot.add(pv); }
      g.userData = { x: r() * 16000 - 8000, z: (r() < .5 ? -1 : 1) * (420 + r() * 900), rot }; S.add(g); this.turbines.push(g);
    }
  }
  enter(leg, info = {}) {
    this.leg = leg; this.variant = leg.mode === 'T' ? 'trunk' : 'maglev'; this.t = 0; this.camInit = false; this.gx = null; this.info = info;
    const mag = this.variant === 'maglev';
    this.guide.visible = this.port.visible = this.port2.visible = this.fleet.group.visible = mag; this.trunkG.visible = this.tFleet.group.visible = !mag;
    this.vmax = mag ? HS_KMH : TRUNK_KMH;
    this._path();
    this.endX = 4000;                                                  // trunk variant: length of road shown
    this.port.position.x = 0; this.port2.position.x = this.E;
    // what lies behind the start and beyond the end, so the scene joins the ones before and after it
    const sk = info.startKind || 'pad', ek = info.endKind || 'gate'; this.sk = sk;
    const xs = mag ? RAMP0 - 330 : -260, xe = mag ? this.E - RAMP0 + 290 : this.endX + 240, zr = mag ? ZR : 2.2;
    this.padG.visible = mag && sk === 'pad'; this.padStart = this.padG.visible;
    this.city.visible = sk === 'city' || ek === 'city'; this.airport.visible = sk === 'gate' || ek === 'gate';
    if (sk === 'city') { this.city.position.set(xs, 0, zr); this.city.rotation.y = Math.PI; } else { this.city.position.set(xe, 0, zr); this.city.rotation.y = 0; }
    if (sk === 'gate') { this.airport.position.set(xs, 0, zr); this.airport.rotation.y = Math.PI; } else { this.airport.position.set(xe, 0, zr); this.airport.rotation.y = 0; }
    this.airport.userData.setName(info.gateName || 'Gate', sk === 'gate' ? 'pods leave the stand for the road' : 'pods drive straight to the stand');
    this.pod.userData.setMaglev(0); this.pod.userData.setFans(0);
    if (this.variant === 'maglev') { this.x0 = this.state(0, this.padStart).x; this.x1 = this.state(1, this.padStart).x; }   // for the distance still to go
  }
  // the path, in metres per unit of leg progress: crawl in, cruise, crawl out, with speed continuous throughout
  _path() {
    const Ta = T.ACC1 - T.LEV, Tc = T.DEC0 - T.ACC1, Td = T.DEC1 - T.DEC0, Sc = 250 * SECS, vIn = (LA + MERGE) / T.LEV, outLen = MERGE + 46 + (RAMP1 - RAMP0) + 34, vOut = outLen / (1 - T.DEC1);
    const x0 = 6 + MERGE, A2 = (Sc - vIn) * Ta / 2, xA1 = x0 + vIn * Ta + A2, xD0 = xA1 + Sc * Tc, A3 = (Sc - vOut) * Td / 2, xD1 = xD0 + Sc * Td - A3;
    this.K = { Ta, Tc, Td, Sc, vIn, vOut, x0, A2, xA1, xD0, A3, xD1 }; this.E = xD1 + 6 + MERGE;
  }
  // a pod joining from another port (kind +1) or leaving for one (kind -1): [x, z] for leg progress p, or null while it is out of sight
  _extra(e, p) {
    const [kind, k, p0] = e, K = this.K, slotX = K.xA1 + K.Sc * (p - T.ACC1) + k * SLOT;
    if (kind > 0) { const q = p - p0 + T.ACC1; if (q < T.LEV) return null; if (q >= T.MRG1) return [slotX, ZF]; const s = this.raw(q); return [s.x + k * SLOT + K.Sc * (p0 - T.ACC1), s.z]; }
    const q = p - p0 + T.OUT0; if (q > T.DEC1) return null; if (q <= T.OUT0) return [slotX, ZF]; const s = this.raw(q); return [s.x + k * SLOT + K.Sc * (p0 - T.OUT0), s.z];
  }
  // does this joining or leaving pod keep clear of our pod, of the queue on our ramp and of the pods already chosen?
  _fits(e) {
    const dq = SLOT / this.K.Sc, near = (a, b) => Math.abs(a[0] - b[0]) < 11 && Math.abs(a[1] - b[1]) < 2.4;
    for (let p = .15; p < .98; p += .001) {
      const s = this._extra(e, p); if (!s) continue;
      const me = this.raw(p, false); if (near(s, [me.x, me.z])) return false;
      for (const m of OTHERS) { const o = this.raw(p + m * dq, false); if (near(s, [o.x, o.z])) return false; }
      for (const x of this.extras) { const o = this._extra(x, p); if (o && near(s, o)) return false; }
    }
    return true;
  }
  // test hook: pods that overlap right now
  touching() { return touchingPods(this.pod, [this.variant === 'maglev' ? this.fleet : this.tFleet]); }
  overlaps(p) { this.update(0, p); return this.touching(); }
  setDaylight(day) { const k = clamp(day, 0, 1); this.sky.set(k); this.hemi.intensity = lerp(.6, 1.1, k); this.sunL.intensity = lerp(.35, 2.4, k); }
  // road height and slope at x (the two ramps)
  groundAt(x) {
    const e = this.E, len = RAMP1 - RAMP0;
    if (x < RAMP0) return [0, 0]; if (x < RAMP1) return [DECK * (x - RAMP0) / len, Math.atan2(DECK, len)];
    if (x <= e - RAMP1) return [DECK, 0]; if (x < e - RAMP0) return [DECK * (1 - (x - (e - RAMP1)) / len), -Math.atan2(DECK, len)];
    return [0, 0];
  }
  // where a pod is on the path for progress q (q may run below 0 or above 1 for the pods ahead of and behind us)
  raw(q, pad) {
    const K = this.K; let x, z = ZS, lev = 1, v = this.vmax, st;
    if (q < T.LEV) {
      const s = q * K.vIn - LA;                                       // metres past the bay at the top of the ramp
      if (s < 0) {
        x = 6 + s; z = ZR; lev = 0; st = 0;
        if (pad && x < JX) { const u = clamp((s + LA) / DIAG, 0, 1); x = lerp(PADX, JX, u); z = lerp(ZPAD, ZR, smooth(u)); }
      } else { x = 6 + s; z = lerp(ZR, ZS, smooth(s / MERGE)); lev = 0; st = 1; }
      v = 40;
    } else if (q < T.ACC1) { const a = (q - T.LEV) / K.Ta; x = K.x0 + K.vIn * K.Ta * a + K.A2 * a * a; v = lerp(40, this.vmax, a * a * (3 - 2 * a)); lev = smooth(seg(a, .06, .22)); st = lev < .98 ? 9 : 2; }
    else if (q < T.DEC0) { x = K.xA1 + K.Sc * (q - T.ACC1); z = q < T.OUT0 ? lerp(ZS, ZF, smooth(seg(q, T.ACC1, T.MRG1))) : lerp(ZF, ZS, smooth(seg(q, T.OUT0, T.DEC0))); st = q < T.MRG1 ? 3 : q < T.OUT0 ? 4 : 5; }
    else if (q < T.DEC1) { const d = (q - T.DEC0) / K.Td; x = K.xD0 + K.Sc * K.Td * d - K.A3 * d * d; v = lerp(this.vmax, 40, d * d * (3 - 2 * d)); lev = 1 - smooth(seg(d, .8, .95)); st = lev > .02 ? 6 : 7; }
    else { const s = (q - T.DEC1) * K.vOut; x = K.xD1 + s; z = lerp(ZS, ZR, smooth(s / MERGE)); lev = 0; v = 40; st = 8; }
    return { x, z, lev, v, st };
  }
  state(q, pad) {
    const s = this.raw(q, pad), n = this.raw(q + .0012, pad), [y, pitch] = this.groundAt(s.x);
    s.y = y; s.pitch = pitch; s.yaw = -Math.PI / 2 - Math.atan2(n.z - s.z, Math.max(.001, n.x - s.x));
    s.phase = ['Road mode to the port and up the on-ramp · the Hive checks the slot', 'Into the speed-up lane, still on its wheels', 'Speed-up lane · the track’s linear motor accelerates the pod at 0.12 g', 'The Hive holds a gap · moving over to the full-speed lane',
      `Full-speed lane · ${HS_KMH} km/h on its own maglev`, 'Moving over to the slow-down lane', 'Slow-down lane · braking for the off-ramp', 'Touch-down at about 50 km/h · wheels down', 'Road mode · down the off-ramp', 'About 50 km/h: the magnet skids lift the pod · wheels retract'][s.st];
    return s;
  }
  update(dt, p) {
    this.t += dt;
    const mag = this.variant === 'maglev', F = this.fleet;
    let x;
    if (mag) {
      const st = this.state(p, this.padStart); this.st = st; x = st.x; st.prog = clamp((x - this.x0) / ((this.x1 - this.x0) || 1), 0, 1);
      this.pod.position.set(st.x, st.y + .06 * st.lev, st.z); this.pod.rotation.set(0, st.yaw, 0); if (st.pitch) this.pod.rotateX(st.pitch); this.pod.userData.setMaglev(st.lev);
      const K = this.K, xf = K.xA1 + K.Sc * (p - T.ACC1), dqSlot = SLOT / K.Sc, Y = DECK + .06; let i = 0;
      // the full-speed lane: a steady stream at the 2 s headway (about 306 m), one pod to a slot, with the slots the Hive holds for the pods about to join
      for (const k of this.plain) F.put(i++, x + wrapW(xf + k * SLOT - x), Y, ZF);
      for (const e of this.extras) { const s = this._extra(e, p); if (!s || Math.abs(s[0] - x) > WIN / 2) F.hide(i++); else F.put(i++, s[0], Y, s[1]); }   // pods joining from, or leaving for, another port
      for (const m of OTHERS) { const s = this.state(p + m * dqSlot, false); if (Math.abs(s.x - x) > 2000) F.hide(i++); else F.put(i++, s.x, s.y + .06 * s.lev, s.z, s.yaw, s.pitch); }   // the queue on our ramps
      const xo = K.xA1 + K.Sc * (p - T.ACC1);                         // the other carriageway runs the other way at full speed
      for (const c of this.oppIn) F.put(i++, x + wrapW(c - xo - x), Y, -ZF, Math.PI / 2);
      for (const c of this.oppOut) F.put(i++, x + wrapW(c - xo - x), Y, -ZS, Math.PI / 2);
      F.commit();
      { const B = this.blockM, m4 = this._bm4; let n = 0; B.visible = true;
        for (let k = -NSLOT / 2; k < NSLOT / 2; k++) { const bx = x + wrapW(xf + (k + .5) * SLOT - x); for (const dz of [.62, -.62]) { m4.makeTranslation(bx, DECK + .066, ZF + dz); B.setMatrixAt(n++, m4); } }
        B.instanceMatrix.needsUpdate = true; }
      const gx = Math.floor((x - 1500) / PYL) * PYL;
      if (gx !== this.gx) {                                            // step the deck along; open the near parapet where the ramps join
        this.gx = gx; this.guide.position.x = gx; const m4 = new THREE.Matrix4(), E = this.E;
        for (let j = 0; j < NSEG; j++) { const wx = gx + j * PYL + PYL / 2, open = (wx > RAMP1 - 20 && wx < MERGE + 30) || (wx > E - MERGE - 30 && wx < E - RAMP1 + 20); if (open) m4.makeScale(0, 0, 0); else m4.makeTranslation(j * PYL + PYL / 2, DECK + .25, 7.6); this.wallOut.setMatrixAt(j, m4); }
        this.wallOut.instanceMatrix.needsUpdate = true;
      }
    } else {
      this.blockM.visible = false;
      const acc = seg(p, 0, .25), dec = seg(p, .82, 1), vk = p < .25 ? smooth(acc) : p < .82 ? 1 : 1 - smooth(seg(p, .82, .95));
      x = this.endX * (p < .25 ? .1 * acc * acc : p < .82 ? .1 + .8 * seg(p, .25, .82) : .9 + .1 * (1 - Math.pow(1 - dec, 2)));
      this.st = { prog: clamp(x / (this.endX || 1), 0, 1), v: 40 + (this.vmax - 40) * vk, phase: p < .25 ? (this.sk === 'gate' ? 'Leaving the Gate · joining the grid trunk' : 'Through the trunk entrance · joining the grid trunk') : p < .82 ? `Grid trunk · ${TRUNK_KMH} km/h on wheels, powered from the road` : 'Slowing for the city' };
      this.pod.position.set(x, 0, 2.2); this.pod.rotation.set(0, -Math.PI / 2, 0);
      const W2 = 900, w2 = (d) => ((d % W2) + W2 * 1.5) % W2 - W2 / 2, TF = this.tFleet;
      this.tCars.forEach((c, i) => {
        const [z, rel, yaw] = [[2.2, 0, -1], [-2.2, 0, -1], [-11.8, -1.6, 1], [-16.2, -1.6, 1]][c.lane]; let d = w2(c.off + rel * x);
        if (c.lane === 0) d = (i - 6 + (i >= 6 ? 1 : 0)) * 15;        // our lane: a Hive-spaced platoon, 15 m apart, with our slot in the middle
        TF.put(i, x + d, 0, z, yaw * Math.PI / 2);
      });
      TF.commit(); this.trunkG.position.x = Math.floor(x / 200) * 200;
    }
    // scenery
    const T0 = Math.floor(x / this.TILE) * this.TILE; this.tiles[0].position.x = T0 - this.TILE * .5; this.tiles[1].position.x = T0 + this.TILE * .5;
    for (const h of this.hills) { let hx = h.userData.x - x * .02; hx = ((hx % 16000) + 16000) % 16000 - 8000; h.position.set(x + hx, 0, h.userData.z); }
    for (const g of this.turbines) { let tx = g.userData.x - x * .25; tx = ((tx % 16000) + 16000) % 16000 - 8000; g.position.set(x + tx, 0, g.userData.z); g.userData.rot.rotation.z += dt * 1.2; }
    for (const c of this.clouds) c.position.x += (x - (this.lastX ?? x)) * .97; this.lastX = x;
    // camera: beside and above the pod on the outer side; lower and closer on the ramps
    const a = this.t * .12, pp = this.pod.position, slow = mag && (p < T.LEV || p > T.DEC1);
    const want = slow ? V3(-9.5, 3.6, 9.5) : mag ? V3(11 * Math.sin(this.t * .2 - 1.0), 8.2 + .4 * Math.sin(a * 1.3), 19 + (ZS - pp.z) * .35) : V3(8.5 * Math.sin(this.t * .2 - 1.0), 3.4, 8.2);
    const look = slow ? V3(1.5, .6, 0) : V3(.8, .7, 0);
    if (!this.camInit) { this.camOff = want.clone(); this.lookOff = look.clone(); this.camV = V3(); this.lookV = V3(); this.camInit = true; }
    spring(this.camOff, this.camV, want, 2.9, dt); spring(this.lookOff, this.lookV, look, 3.8, dt);
    this.camera.position.copy(pp).add(this.camOff); this.camera.lookAt(V3().copy(pp).add(this.lookOff)); this.sky.follow(this.camera);
    this.ground0.position.x = x; this.fields.offset.x = x / 1000;
    this.sunL.position.set(x - 120, 200, 140); this.sunL.target.position.set(x, 0, 0);
  }
  telemetry() {
    const s = this.st || {}, mag = this.variant === 'maglev';
    const lane = mag ? ['On-ramp', 'Joining the speed-up lane', 'Speed-up lane', 'Moving over', 'Full-speed lane', 'Moving over', 'Slow-down lane', 'Touch-down', 'Off-ramp', 'Speed-up lane'][s.st ?? 0] : 'Grid trunk';
    return { speed: s.v || 0, phase: s.phase, lane, lev: mag ? s.lev ?? 0 : 0, maglev: mag, prog: s.prog };
  }
}
