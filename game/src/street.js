// ROAD MODE: a street at the door. The pod pulls out of its kerb bay and drives with traffic that is coordinated by
// the Hive. The rule engine is a compact port of the one in the earlier game (game/legacy/): intelligent-driver
// car following, the amber-light dilemma rule, zebra crossings, junction keep-clear and the same automated
// violation checks and thresholds (speeding, red light, amber run, tailgating under 1.0 s, collision, failing to
// yield to a pedestrian, harsh braking below -3.2 m/s², stopping in the junction box).
//
// Fix for the legacy "marginal harsh braking" case (-3.5 m/s² while keeping a crossing clear behind a bus): stop
// targets that are a choice (red/amber stop, zebra yield, keep-clear) are now decided only while they can be met at
// 2.0 m/s² or less, and are then flown with a constant-deceleration stopping profile instead of the IDM interaction
// term, so a late keep-clear decision can no longer demand hard braking.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, smooth, mulberry32, makeCanvas, canvasTex, KMH, textSprite, addClouds, addPeople, makeWalkers, asset, leafMat, addTowers, addRobots, holo, spring } from './util.js';
import { makePod } from './pod.js';
import DATA from '../data/journeys.json';
import { makeSky, highwayStub } from './scenery.js';

const LIMIT = KMH(50), IDM = { a: 1.4, b: 2.5, s0: 2.5, T: 2.0 };
const LANE = 1.75, BAY = 3.4, X0 = -160, X1 = 700, JX = 260, Z1 = 90, Z2 = 430;
const STOP = { E: JX - 9, W: -(JX + 9), N: -9, S: -9 };      // stop lines in each road's own s coordinate
const BOX = { x0: JX - 4.2, x1: JX + 4.2, z0: -4.2, z1: 4.2 };
const SIG_CYC = 40;
const PORT_H = 4.2, PORT_RAMP = 34, PORT_IN = 44, PORT_T0 = 2.2;   // the road-port ramp: height, length, the gate mouth, when the climb starts
export function sigState(road, t) {
  const c = ((t % SIG_CYC) + SIG_CYC) % SIG_CYC, ew = road === 'E' || road === 'W';
  if (ew) return c < 18 ? 'green' : c < 21 ? 'amber' : 'red';
  return c < 23 ? 'red' : c < 35 ? 'green' : c < 38 ? 'amber' : 'red';
}
// road s -> world (x, z) and heading
function place(road, s, u = 0) {
  switch (road) {
    case 'E': return [s, LANE + u, 0];
    case 'W': return [-s, -LANE - u, Math.PI];
    case 'N': return [JX + LANE + u, -s, Math.PI / 2];
    case 'S': return [JX - LANE - u, s, -Math.PI / 2];
  }
}

export class StreetScene {
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(38, 1, .1, 2500);
    this.rnd = mulberry32(1234);
    this._build();
    this.rules = { violations: [], checks: 0 };
    this.reset();
  }
  // ------------------------------------------------------------ world
  _build() {
    const S = this.scene, env = this.ctx.env;
    S.background = new THREE.Color(0x9ec3e6); S.fog = new THREE.Fog(0xb9d3ea, 180, 900);
    this.sky = makeSky(S, 2000, V3(-.5, .6, .45));
    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x4a4438, 1.1); S.add(this.hemi);
    // the high-speed road (or grid trunk) the pod has just left crosses the west end of the street
    this.stub = highwayStub(env, { x0: -420, x1: 420, ramp: null, pods: 24 }); this.stub.rotation.y = Math.PI / 2; this.stub.position.set(X0 - 70, 0, 0); S.add(this.stub);
    this.stub2 = highwayStub(env, { x0: -420, x1: 420, ramp: null, pods: 24 }); this.stub2.rotation.y = Math.PI / 2; this.stub2.position.set(X1 + 60, 0, 0); S.add(this.stub2); box(120, .1, 7, std(0x3a3e44, .92), X1 + 50, -.05, 0, S, false, true); box(120, .1, 7, std(0x3a3e44, .92), X0 - 60, -.05, 0, S, false, true);
    this.sunL = new THREE.DirectionalLight(0xfff1dc, 2.4); this.sunL.position.set(-80, 120, 60); this.sunL.castShadow = true;
    Object.assign(this.sunL.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 10, far: 400 }); this.sunL.shadow.mapSize.set(2048, 2048); this.sunL.shadow.bias = -.0004;
    S.add(this.sunL); S.add(this.sunL.target);
    const road = canvasTex(makeCanvas(512, 512, (x, w, h) => {
      x.fillStyle = '#3a3e44'; x.fillRect(0, 0, w, h); const r = mulberry32(5);
      for (let i = 0; i < 9000; i++) { const g = 50 + r() * 30; x.fillStyle = `rgba(${g},${g},${g + 4},.35)`; x.fillRect(r() * w, r() * h, 2, 2); }
    }));
    road.wrapS = road.wrapT = THREE.RepeatWrapping; road.repeat.set(80, 2);
    const asphalt = std(0xffffff, .92, 0, { map: road });
    const len = X1 - X0;
    box(len, .1, 7, asphalt, (X0 + X1) / 2, -.05, 0, S, false, true);                       // main road
    box(9, .1, 260, asphalt, JX, -.049, 0, S, false, true);                                  // cross street
    box(len, .1, 2.9, std(0x34383d, .9), (X0 + X1) / 2, -.04, 4.95, S, false, true);          // parking lane (east side)
    const walk = std(0xb8b2a6, .85); const kerb = std(0xd9d4ca, .6);
    for (const sz of [-1, 1]) {
      const zc = sz > 0 ? 8.65 : -6.0, wdt = sz > 0 ? 4.1 : 5.0;
      for (const [a, b] of [[X0, JX - 4.5], [JX + 4.5, X1]]) {
        box(b - a, .18, wdt, walk, (a + b) / 2, .09, zc, S, false, true);
        box(b - a, .2, .25, kerb, (a + b) / 2, .1, sz > 0 ? 6.45 : -3.5, S, false, true);
      }
    }
    for (const sx of [-1, 1]) box(4.2, .18, 260, walk, JX + sx * 6.6, .09, sx > 0 ? 0 : 0, S, false, true);
    // markings
    const white = basic(0xf4f4ee), yel = basic(0xf2c94c);
    for (let x = X0; x < X1; x += 9) { if (Math.abs(x - JX) < 12 || Math.abs(x - Z1) < 4 || Math.abs(x - Z2) < 4) continue; box(4.5, .02, .15, white, x, .012, 0, S); }
    box(len, .02, .12, white, (X0 + X1) / 2, .012, 3.45, S); box(len, .02, .12, white, (X0 + X1) / 2, .012, -3.45, S);
    for (const z of [Z1, Z2]) for (let k = -3; k <= 3; k++) box(3.6, .022, .55, white, z, .013, k * 1.1 + .1, S);
    box(.4, .022, 3.4, white, STOP.E, .013, LANE, S); box(.4, .022, 3.4, white, -STOP.W, .013, -LANE, S);
    box(3.4, .022, .4, white, JX + LANE, .013, 9, S); box(3.4, .022, .4, white, JX - LANE, .013, -9, S);
    for (let z = -120; z < 120; z += 9) if (Math.abs(z) > 12) box(.15, .02, 4.5, white, JX, .012, z, S);
    // yellow box marking (keep clear)
    for (let k = -3; k <= 3; k++) { box(11, .021, .12, yel, JX, .014, k * 1.2, S).rotation.y = .6; }
    // zebra beacons
    for (const zx of [Z1, Z2]) for (const sz of [-1, 1]) {
      box(.12, 2.6, .12, std(0x222222, .5), zx + 2.4, 1.3, sz * 6.3, S);
      mesh(new THREE.SphereGeometry(.22, 16, 12), basic(0xffa21f), zx + 2.4, 2.75, sz * 6.3, S);
    }
    // traffic lights
    this.lamps = {};
    const mkLight = (x, z, rot, road) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; S.add(g);
      box(.16, 3.4, .16, std(0x2a2d31, .5, .4), 0, 1.7, 0, g, true);
      box(.42, 1.15, .32, std(0x15171a, .6, .2), 0, 3.6, 0, g, true);
      const L = {};
      for (const [c, y] of [['red', 3.95], ['amber', 3.6], ['green', 3.25]]) {
        const m = basic(0x222222); mesh(new THREE.CircleGeometry(.13, 16), m, 0, y, .17, g); L[c] = m;
      }
      (this.lamps[road] = this.lamps[road] || []).push(L);
    };
    mkLight(STOP.E - .5, 4.2, -Math.PI / 2, 'E'); mkLight(-STOP.W + .5, -4.2, Math.PI / 2, 'W');
    mkLight(JX + 4.2, 9.5, 0, 'N'); mkLight(JX - 4.2, -9.5, Math.PI, 'S');
    this.shopM = std(0x1b2a38, .12, .6, { envMap: env, emissive: 0x0d151c }); this.trimM = std(0xd8d4cc, .7); this.roofM = std(0x9aa2aa, .5, .5); this.gardenM = std(0x5f8a4c, .95);
    // buildings, trees and lamps along both sides
    const r = this.rnd, winTex = canvasTex(makeCanvas(128, 256, (x, w, h) => {
      x.fillStyle = '#d8d2c6'; x.fillRect(0, 0, w, h);
      for (let yy = 10; yy < h; yy += 32) for (let xx = 8; xx < w; xx += 30) { x.fillStyle = r() < .2 ? '#f6e3b0' : '#4b5866'; x.fillRect(xx, yy, 18, 20); }
    }));
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
    const facade = [0xe6dccb, 0xd5d9de, 0xc9b8a2, 0xeae6df, 0xb9c4cc].map((c) => std(c, .85, 0, { map: winTex }));
    this.winMat = facade;
    for (const sz of [-1, 1]) for (let x = X0; x < X1; x += 0) {
      const w = 14 + r() * 16; if (Math.abs(x + w / 2 - JX) < 16) { x += 24; continue; }
      const h = 9 + r() * 16, d = 12 + r() * 6;
      if (sz > 0 && x < 8 && x + w > -8) { x += w + 3; continue; }   // gap for the home
      const b = box(w, h, d, facade[Math.floor(r() * facade.length)], x + w / 2, h / 2, sz * (11.5 + d / 2), S, true, true);
      b.material = b.material.clone(); b.material.map = winTex.clone(); b.material.map.repeat.set(w / 8, h / 8); b.material.map.needsUpdate = true;
      box(w - 1, 3.1, .3, this.shopM, x + w / 2, 1.75, sz * 11.42, S); box(w + .3, .35, .9, this.trimM, x + w / 2, 3.5, sz * 11.2, S); box(w + .4, .5, d + .4, this.trimM, x + w / 2, h + .25, sz * (11.5 + d / 2), S);
      box(w * .34, 1.7, d * .34, this.roofM, x + w * (.3 + r() * .4), h + 1.1, sz * (11.5 + d / 2), S); if (r() < .5) box(w * .5, .7, d * .5, this.gardenM, x + w * .35, h + .6, sz * (11.5 + d * .3), S);
      x += w + 2 + r() * 3;
    }
    // the home: a low house with a door facing the kerb bay
    const home = new THREE.Group(); home.position.set(0, 0, 16); S.add(home);
    box(13, 6, 8, std(0xf1ece2, .8), 0, 3, 0, home, true, true);
    const roof = mesh(new THREE.CylinderGeometry(.01, 6.2, 3, 4, 1), std(0x51606e, .7), 0, 7.5, 0, home, true); roof.rotation.y = Math.PI / 4; roof.scale.set(1.45, 1, .95);
    box(1.4, 2.4, .2, std(0x2c3a46, .4, .3), 0, 1.2, -4.05, home);
    box(1.6, .08, .5, basic(0xffd89a), 0, 2.55, -4.2, home);
    for (const sx of [-1, 1]) box(2.6, 1.6, .1, std(0x89a6bd, .1, .6), sx * 3.8, 3.2, -4.05, home);
    this.homeSign = textSprite(['Start', 'door to destination'], { size: 1.1 }); this.homeSign.position.set(0, 5.6, 11.6); S.add(this.homeSign);
    // trees and lamps
    const trunk = std(0x5a4636, .9), leaf = leafMat(0x4f7a46, .85), leaf2 = leafMat(0x6a9150, .85);
    this.lampMats = [];
    for (let x = X0 + 6; x < X1; x += 22) {
      if (Math.abs(x - JX) < 14 || Math.abs(x - Z1) < 6 || Math.abs(x - Z2) < 6 || Math.abs(x) < 9) continue;
      for (const sz of [-1, 1]) {
        const z = sz > 0 ? 9.8 : -7.6; const t = new THREE.Group(); t.position.set(x + r() * 3, 0, z); S.add(t);
        mesh(new THREE.CylinderGeometry(.14, .2, 2.6, 8), trunk, 0, 1.3, 0, t, true);
        { const s0 = 1.8 + r() * .7, lf = r() < .5, cr = mesh(asset(lf ? 'crown0' : 'crown1'), lf ? leaf : leaf2, 0, 3.8, 0, t, true); cr.scale.setScalar(s0); cr.rotation.y = s0 * 17; }
      }
      if ((x | 0) % 44 < 22) for (const sz of [-1, 1]) {
        const z = sz > 0 ? 6.6 : -4.2; box(.12, 6, .12, std(0x2f3337, .5, .5), x + 11, 3, z, S);
        const lm = basic(0x3a3a36); box(1.2, .12, .35, lm, x + 11, 6, z - sz * .5, S); this.lampMats.push(lm);
      }
    }
    // ground beyond
    const grass = std(0x6f8f5a, 1); box(2000, .1, 2000, grass, 250, -.2, 0, S, false, true);
    // Hive overlay: the pod's planned path as a soft cyan ribbon
    this.ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.2), basic(0x38d6ff, { transparent: true, opacity: .28, depthWrite: false }));
    this.ribbon.rotation.x = -Math.PI / 2; this.ribbon.position.y = .03; S.add(this.ribbon);
    this.bodyMats = [0xc9ced4, 0xe9ecef, 0x1d2329, 0x8b98a6, 0xb7a58c, 0x5b7183].map((c) => std(c, .22, .85, { envMap: env, envMapIntensity: 1 }));
    // kerb docks: parked pods charging at the kerb (they also feed the grid), each on a lit pad
    const dockM = basic(0x2f6fa8), pk = [-104, -72, -40, 38, 66, 120, 152, 190, 330, 362, 394, 470, 502, 612, 644];
    this.parked = []; pk.forEach((x, i) => { const p = makePod({ model: ['five', 'duo', 'lounge'][i % 3], env, detail: 'low', fans: false, bodyMat: this.bodyMats ? this.bodyMats[i % 6] : undefined }); p.position.set(x, 0, LANE + BAY); p.rotation.y = -Math.PI / 2; p.userData.underglow.visible = false; S.add(p); this.parked.push({ p, x }); box(7.6, .02, .12, dockM, x, .012, 6.3, S); box(.5, .9, .3, std(0x2a3038, .4, .5), x + 3.6, .45, 6.75, S); box(.3, .08, .05, basic(0x6be39a), x + 3.6, .8, 6.59, S); });
    // people on the pavements, shop awnings, planters
    { const spots = [], rr = mulberry32(77); for (let i = 0; i < 70; i++) { const x = X0 + 20 + rr() * (X1 - X0 - 40); if (Math.abs(x - JX) < 12 || Math.abs(x - Z1) < 5 || Math.abs(x - Z2) < 5) continue; spots.push([x, .18, rr() < .5 ? 7.4 + rr() * 2.6 : -5 - rr() * 2.4]); } addPeople(S, spots, 9);
      const aw = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .18, 1.6), std(0xffffff, .8), 90), pl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, .5, .8), std(0x6b7078, .8), 60), m4 = new THREE.Matrix4(), c = new THREE.Color(); let k = 0, k2 = 0;
      for (let x = X0 + 10; x < X1 - 10 && k < 90; x += 9 + rr() * 9) { if (Math.abs(x - JX) < 18 || Math.abs(x) < 10) continue; const sz = rr() < .5 ? 1 : -1, w = 5 + rr() * 5; m4.makeScale(w, 1, 1).setPosition(x, 3.3, sz > 0 ? 10.8 : -8.6); m4.elements[5] = 1; aw.setMatrixAt(k, m4); aw.setColorAt(k, c.setHSL(rr(), .45, .5)); k++; if (k2 < 60 && rr() < .6) { m4.makeTranslation(x, .43, sz > 0 ? 7.05 : -4.1); pl.setMatrixAt(k2++, m4); } }
      aw.count = k; pl.count = k2; S.add(aw, pl); }
    addClouds(S, 16, 250, 1600, 1400, 220, 420, 260, 4);
    { const rt = mulberry32(2075), tw = []; for (let x = X0 - 40; x < X1 + 80; x += 95) for (const sz of [-1, 1]) { if (rt() < .25) continue; tw.push([x + rt() * 50, sz * (75 + rt() * 190) + (sz < 0 ? -10 : 0), 150 + rt() * 210, Math.floor(rt() * 3), rt() * 6.283]); } addTowers(S, tw, env);
      const rb = []; for (let x = X0 + 40; x < X1 - 30; x += 78) { if (Math.abs(x - JX) < 20) continue; rb.push([x, .18, 8.9, Math.PI], [x + 37, .18, -6.9, 0]); } addRobots(S, rb);   // helper robots: deliveries, cleaning, an arm for anyone who needs one
      const hj = holo(['HIVE JUNCTION', 'pods cross in sequence · no waiting'], { size: 2.6 }); hj.position.set(JX, 11.5, 0); S.add(hj); }
    this.walk = makeWalkers(S, 3, 15);
    { // parcel drones in the Hive's delivery layer above the roofs, small delivery robots on the pavements, benches and bins
      const dg = new THREE.BoxGeometry(1.1, .34, .8), m4 = new THREE.Matrix4(), rr = mulberry32(61);
      this.drones = new THREE.InstancedMesh(dg, std(0xe9eef3, .4, .5, { envMap: env }), 9); this.droneL = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 6, 5), basic(0x7fe0ff), 9);
      this.droneD = []; for (let i = 0; i < 9; i++) this.droneD.push({ x: X0 + rr() * (X1 - X0), y: 34 + rr() * 22, z: (rr() - .5) * 70, v: (i % 2 ? 1 : -1) * (9 + rr() * 6) });
      this.bots = new THREE.InstancedMesh(new THREE.BoxGeometry(.9, .7, .6), std(0xf2f4f7, .5, .3, { envMap: env }), 7); this.botL = new THREE.InstancedMesh(new THREE.BoxGeometry(.5, .08, .62), basic(0xffb65c), 7);
      this.botD = []; for (let i = 0; i < 7; i++) this.botD.push({ x: X0 + rr() * (X1 - X0), z: i % 2 ? 9.9 : -7.6, v: (i % 2 ? 1 : -1) * (1.2 + rr() * .8) });
      for (const im of [this.drones, this.droneL, this.bots, this.botL]) { im.frustumCulled = false; S.add(im); } this.bots.castShadow = true;
      const bench = new THREE.InstancedMesh(new THREE.BoxGeometry(2, .45, .55), std(0x7a5a3c, .8), 26), bin = new THREE.InstancedMesh(new THREE.CylinderGeometry(.28, .24, .8, 10), std(0x39434d, .6, .4), 26); let k = 0;
      for (let x = X0 + 26; x < X1 - 20 && k < 26; x += 31) { if (Math.abs(x - JX) < 16) continue; const z = k % 2 ? 10.4 : -8.2; m4.makeTranslation(x, .42, z); bench.setMatrixAt(k, m4); m4.makeTranslation(x + 1.7, .58, z); bin.setMatrixAt(k, m4); k++; }
      bench.count = bin.count = k; bench.castShadow = true; S.add(bench, bin); this._m4 = m4;
    }
    { const D = new THREE.Group(); S.add(D); this.door = D; D.visible = false;
      box(7, .25, 3.4, std(0xe8eef5, .4, .3, { envMap: env }), 0, 3.6, 9.9, D, true); for (const sx of [-3.2, 3.2]) box(.14, 3.6, .14, std(0x2f3337, .4, .5), sx, 1.8, 8.4, D);
      box(2.6, 2.7, .12, basic(0xffe2b0), 0, 1.5, 11.36, D); box(3.2, .12, .5, basic(0x7fe0a0), 0, 3.3, 8.3, D); box(5, .04, 2.6, std(0x8a3b3b, .9), 0, .2, 7.6, D);
      for (const sx of [-2.6, 2.6]) { box(.9, .7, .9, std(0x6b7078, .8), sx, .55, 9.6, D); mesh(new THREE.IcosahedronGeometry(.7, 1), std(0x4f8a45, .9), sx, 1.5, 9.6, D); }
      addPeople(D, [[-1.1, .2, 8.8], [.9, .2, 9.4]], 21); box(7.6, .02, .14, basic(0x7fe0a0), 0, .012, 6.4, D); }
    // the ride pod
    this.pod = makePod({ model: 'five', env, detail: 'high', shadow: true }); S.add(this.pod);
    this.trafficKits = ['duo', 'five', 'lounge', 'five', 'duo'];
    // pedestrians
    this.peds = []; const pc = [0x2f4b6e, 0x8c3b3b, 0x3b6e4f, 0x6b5b8c, 0xc08a3e, 0x444444];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group(); const c = std(pc[i % pc.length], .8); c.vertexColors = true; c.color.multiplyScalar(1.5);
      mesh(asset('person1'), c, 0, .85, 0, g, true);
      { const hm = std(0xe6c3a0, .8); hm.vertexColors = true; mesh(asset('head'), hm, 0, 1.68, 0, g, true); }
      S.add(g); g.visible = false;
      this.peds.push({ g, state: 'off', zebra: Z1, z: 0, dir: 1, t: 0, wait: 0 });
    }
    this.agentsPool = [];
  }
  // ------------------------------------------------------------ simulation
  reset() {
    for (const a of this.agentsPool) a.mesh.visible = false;
    this.agents = []; this.clock = 3; this.spawnT = { E: 0, W: 2, N: 1, S: 3 };
    this.self = { kind: 'self', road: 'E', s: 0, u: BAY, v: 0, acc: 0, L: 5.5, W: 2.05, isSelf: true, dec: {}, phase: 'park', pullT: 0, mesh: this.pod, vDes: 1, prevS: 0 };
    this.trip = 0;
    // seed traffic on all four roads
    for (let s = X0 + 10; s < X1 - 20; s += 60 + this.rnd() * 40) if (Math.abs(s) > 25) this._spawn('E', s, LIMIT * .8);
    for (let s = -X1 + 10; s < -X0 - 20; s += 60 + this.rnd() * 40) this._spawn('W', s, LIMIT * .8);
    for (const p of this.peds) { p.state = 'off'; p.g.visible = false; p.next = this.rnd() * 6; }
  }
  _mesh(kind) {
    let a = this.agentsPool.find((m) => !m.used && m.kind === kind);
    if (!a) {
      let m;
      if (kind === 'bus') {
        m = new THREE.Group(); box(12, 3, 2.55, std(0x2f8f7c, .35, .3, { envMap: this.ctx.env }), 0, 1.75, 0, m, true);
        box(11.6, 1, 2.6, std(0x0e1820, .1, .4, { transparent: true, opacity: .8 }), 0, 2.4, 0, m);
      } else {
        m = new THREE.Group(); const p = makePod({ model: kind, env: this.ctx.env, detail: 'low', fans: false, bodyMat: this.bodyMats[Math.floor(this.rnd() * this.bodyMats.length)] });
        p.rotation.y = -Math.PI / 2; m.add(p);
      }
      this.scene.add(m); a = { mesh: m, kind, used: false }; this.agentsPool.push(a);
    }
    a.used = true; a.mesh.visible = true; return a;
  }
  _spawn(road, s, v) {
    const r = this.rnd(), kind = r < .08 ? 'bus' : this.trafficKits[Math.floor(this.rnd() * this.trafficKits.length)];
    const dims = { bus: [12, 2.55], duo: [4.2, 1.9], five: [5.5, 2.05], lounge: [7.2, 2.1] }[kind];
    const pm = this._mesh(kind);
    const A = { kind, road, s, u: 0, v, acc: 0, L: dims[0], W: dims[1], dec: {}, mesh: pm.mesh, pool: pm, vDes: kind === 'bus' ? .82 : .86 + this.rnd() * .14, prevS: s };
    this.agents.push(A); return A;
  }
  all() { return [this.self, ...this.agents]; }
  leaderOf(A) {
    if (A.isSelf && A.phase === 'arrive' && A.pullT > 2.2) return null;   // in the kerb bay, out of the lane
    let best = null, bg = 1e9;
    for (const B of this.all()) {
      if (B === A || B.road !== A.road) continue;
      if (B.isSelf && (B.phase === 'park' || (B.phase === 'arrive' && B.pullT > 2.2))) continue;
      if (A.isSelf && A.phase === 'park') continue;
      const gap = B.s - A.s - (A.L + B.L) / 2; if (B.s > A.s && gap < bg) { bg = gap; best = B; }
    }
    return best ? { B: best, gap: bg } : null;
  }
  boxBusyFor(A) { // something from the crossing road is in the box
    const ew = A.road === 'E' || A.road === 'W';
    for (const B of this.all()) { if (B === A) continue; const bew = B.road === 'E' || B.road === 'W'; if (bew === ew) continue; if (this.inBox(B)) return true; }
    return false;
  }
  inBox(B) { const [x, z] = place(B.road, B.s, B.u); const hx = (B.road === 'E' || B.road === 'W') ? B.L / 2 : B.W / 2, hz = (B.road === 'E' || B.road === 'W') ? B.W / 2 : B.L / 2; return x + hx > BOX.x0 && x - hx < BOX.x1 && z + hz > BOX.z0 && z - hz < BOX.z1; }
  zebraFor(A) { if (A.road === 'E') return [Z1, Z2]; if (A.road === 'W') return [-Z1, -Z2]; return []; }
  pedOn(zx) { return this.peds.some((p) => p.state === 'cross' && p.zebra === Math.abs(zx)); }
  pedWait(zx) { return this.peds.some((p) => p.state === 'wait' && p.zebra === Math.abs(zx)); }
  constraints(A) {
    let acc = 1e9, why = '', inter = 0;
    const idmI = (gap, dv, T, s0) => { const ss = s0 + Math.max(0, A.v * T + A.v * dv / (2 * Math.sqrt(IDM.a * IDM.b))); return -IDM.a * Math.pow(ss / Math.max(gap, .05), 2); };
    const use = (a, w) => { if (a < acc) { acc = a; why = w; } };
    // constant-deceleration stop at distance d (the fix: no IDM spike for chosen stops)
    // a stop target is a speed envelope v <= sqrt(2 * 1.6 * distance): far away it does not hold the vehicle back,
    // close in it brakes at a constant, comfortable rate (1.6 m/s², or the 2.0 m/s² a late but allowed decision needs)
    const stopAt = (d, w, margin = .6) => {
      const dd = d - margin; if (dd <= .05) { use(A.v > .05 ? -Math.min(3, A.v * 4) : -.5, w); return; }
      const vAllow = Math.sqrt(2 * 1.6 * dd);
      if (A.v <= vAllow) { if (vAllow - A.v < 3) use(Math.min(IDM.a, (vAllow - A.v) * 1.2), w); }
      else use(-(A.v * A.v) / (2 * dd), w);
    };
    const L = this.leaderOf(A); A.lead = L;
    if (L) { inter = idmI(L.gap, A.v - L.B.v, IDM.T, IDM.s0); if (L.gap < 60) why = L.B.isSelf ? 'pod ahead' : 'following'; }
    // signal
    const stopS = STOP[A.road], d = stopS - (A.s + A.L / 2), st = sigState(A.road, this.clock), key = 'sig';
    if (d > -.5 && d < 150) {
      if (st === 'green') delete A.dec[key];
      else if (A.dec[key] === undefined) A.dec[key] = (st === 'amber' && A.v > 3 && d < A.v * A.v / (2 * IDM.b) + 1.2) ? 'go' : 'stop';
      if (st !== 'green' && A.dec[key] === 'stop' && d > -.2) stopAt(d, st === 'red' ? 'red' : 'amber');
      // keep the box clear: only enter if there is room beyond it, and nothing crossing is inside
      if (st === 'green' && d > -.2 && d < 25) {
        const beyond = (A.road === 'E' ? BOX.x1 : A.road === 'W' ? -BOX.x0 : BOX.z1) - stopS + A.L + 2;
        const room = !L || L.gap > d + beyond || L.B.v > 4;
        const comfy = d > A.v * A.v / (2 * 2.0) + .8 || A.v < 1;
        if ((!room || this.boxBusyFor(A)) && comfy) stopAt(d, 'keepclear');
      }
    }
    // zebras
    for (const zx of this.zebraFor(A)) {
      const near = zx - 2.2, dz = near - (A.s + A.L / 2); if (dz < -A.L - 4.4 || dz > 70) continue;
      if (this.pedOn(zx)) { if (dz > -.3) stopAt(dz, 'ped', .8); }
      else if (this.pedWait(zx) && dz > 0 && (dz > A.v * A.v / (2 * 2.0) + 1 || A.v < .5)) stopAt(dz, 'ped', .8);
    }
    // the pod's destination stop (kerb bay)
    if (A.isSelf && A.target !== undefined) { const dt = A.target - A.s; if (dt > -.5) stopAt(Math.max(.01, dt) + .6, 'arrive'); }
    return { acc, why, inter };
  }
  step(dt) {
    this.clock += dt;
    const S = this.self;
    // the ride pod's kerb pull-out
    if (S.phase === 'park') {
      S.v = 0; S.u = BAY;
      if (this.wantDepart) {
        const clear = !this.agents.some((B) => B.road === 'E' && B.s < S.s + 10 && B.s > S.s - Math.max(28, B.v * 4.5)) && !this.pedOn(Z1);
        if (clear) { S.phase = 'pull'; S.pullT = 0; }
      }
    }
    if (S.phase === 'pull') { S.pullT += dt; S.u = BAY * (1 - smooth(S.pullT / 3.2)); if (S.pullT > 3.2) { S.phase = 'drive'; S.u = 0; } }
    if (S.phase === 'arrive') { S.u = BAY * smooth(S.pullT / 3); S.pullT += dt; }
    // spawning
    for (const road of ['E', 'W', 'N', 'S']) {
      this.spawnT[road] -= dt; if (this.spawnT[road] > 0) continue;
      const s0 = road === 'E' ? X0 : road === 'W' ? -X1 : -125;
      let lead = null; for (const B of this.all()) if (B.road === road && B.s >= s0 - 8 && (!lead || B.s < lead.s)) lead = B;
      if ((!lead || lead.s - s0 > 45) && this.agents.length < 60) this._spawn(road, s0, Math.min(LIMIT * .75, lead ? lead.v + 2 : 99));
      this.spawnT[road] = (road === 'N' || road === 'S' ? 9 : 7) + this.rnd() * 8;
    }
    // vehicles
    for (const A of this.all()) {
      if (A.isSelf && A.phase === 'park') { A.acc = 0; continue; }
      let v0 = LIMIT * A.vDes; if (A.isSelf) v0 = LIMIT * .97;
      if (A.isSelf && A.phase === 'pull') v0 = Math.min(v0, 4);
      if (A.isSelf && A.phase === 'arrive') v0 = 0;
      const c = this.constraints(A);
      let free = v0 > .1 ? IDM.a * (1 - Math.pow(A.v / v0, 4)) : -Math.min(2, A.v + .2);
      // IDM: free-road term plus the car-following interaction; chosen stops are constant-deceleration targets
      let acc = Math.min(free + c.inter, c.acc === 1e9 ? 1e9 : c.acc);
      acc = clamp(acc, -6, A.kind === 'bus' ? 1 : IDM.a);
      A.acc = acc; A.why = c.why; A.prevS = A.s; A.prevV = A.v;
      A.v = Math.max(0, A.v + acc * dt); A.v = Math.min(A.v, LIMIT - .02);
      A.s += A.v * dt;
    }
    // despawn
    this.agents = this.agents.filter((A) => {
      const end = A.road === 'E' ? X1 : A.road === 'W' ? -X0 : 125;
      if (A.s > end) { A.pool.used = false; A.mesh.visible = false; return false; } return true;
    });
    this.stepPeds(dt);
    this.check(dt);
  }
  stepPeds(dt) {
    for (const p of this.peds) {
      if (p.state === 'off') {
        p.next -= dt; if (p.next > 0) continue;
        p.zebra = this.rnd() < .5 ? Z1 : Z2; p.dir = this.rnd() < .5 ? 1 : -1; p.z = -p.dir * 7.2; p.state = 'walkin'; p.g.visible = true; p.t = 0; continue;
      }
      if (p.state === 'walkin') { p.z += p.dir * 1.3 * dt; if (Math.abs(p.z) <= 4.6) { p.z = -p.dir * 4.6; p.state = 'wait'; p.wait = 0; } }
      else if (p.state === 'wait') {
        p.wait += dt;
        // step out only when every approaching vehicle can stop comfortably (or is far away)
        const ok = this.all().every((A) => {
          if (A.road !== 'E' && A.road !== 'W') return true; if (A.isSelf && A.phase === 'park') return true;
          const zx = A.road === 'E' ? p.zebra : -p.zebra, d = zx - 2.4 - (A.s + A.L / 2);
          if (d < -A.L - 5) return true;          // already past
          if (A.v < .3 && d > -.4) return true;   // stopped short of the crossing (it is yielding)
          if (d < 0) return false;                // on or touching the crossing
          return d > A.v * A.v / (2 * 2.0) + 3;
        });
        if (ok && p.wait > .6) p.state = 'cross';
      } else if (p.state === 'cross') { p.z += p.dir * 1.25 * dt; if (Math.abs(p.z) >= 4.6 && Math.sign(p.z) === p.dir) p.state = 'walkout'; }
      else if (p.state === 'walkout') { p.z += p.dir * 1.3 * dt; if (Math.abs(p.z) > 8) { p.state = 'off'; p.g.visible = false; p.next = 9 + this.rnd() * 16; } }
      p.t += dt;
      p.g.position.set(p.zebra + (p.dir > 0 ? -.6 : .6), Math.abs(Math.sin(p.t * 6)) * .05, p.z + (p.state === 'wait' ? 0 : 0));
      p.g.rotation.y = p.dir > 0 ? 0 : Math.PI;
    }
  }
  violation(kind, A, detail) {
    const key = kind + (A.isSelf ? 'pod' : A.kind + A.s.toFixed(0));
    if (this.rules.violations.some((v) => v.key === key && this.clock - v.t < 5)) return;
    this.rules.violations.push({ key, kind, who: A.isSelf ? 'pod' : A.kind, detail, t: this.clock });
    console.warn('[rules] VIOLATION', kind, A.isSelf ? 'pod' : A.kind, detail || '');
  }
  check() {
    const all = this.all().filter((A) => !(A.isSelf && A.phase === 'park'));
    for (const A of all) {
      this.rules.checks++;
      if (A.v > LIMIT + .15) this.violation('speeding', A, (A.v * 3.6).toFixed(1));
      const st = sigState(A.road, this.clock), line = STOP[A.road];
      const before = line - (A.prevS + A.L / 2), after = line - (A.s + A.L / 2);
      if (before > 0 && after <= 0) {
        if (st === 'red' && A.dec.sig !== 'go') this.violation('red light', A);
        if (st === 'amber' && A.dec.sig === 'stop') this.violation('amber run', A);
      }
      if (A.lead && A.v > 5 && A.lead.gap / A.v < 1.0) this.violation('tailgating', A, (A.lead.gap / A.v).toFixed(2) + ' s');
      if (A.lead && A.lead.gap < 0) this.violation('collision', A, 'with ' + (A.lead.B.isSelf ? 'pod' : A.lead.B.kind));
      for (const zx of this.zebraFor(A)) { if (!this.pedOn(zx)) continue; const f = A.s + A.L / 2, r = A.s - A.L / 2; if (f > zx - 2 && r < zx + 2 && A.v > .3) this.violation('failed to yield to pedestrian', A); }
    }
    // crossing conflicts inside the box
    const ext = (A) => { const [x, z] = place(A.road, A.s, A.u), ew = A.road === 'E' || A.road === 'W'; return [x, z, ew ? A.L / 2 : A.W / 2, ew ? A.W / 2 : A.L / 2]; };
    const inb = all.filter((A) => this.inBox(A)).map((A) => [A, ext(A)]);
    for (let i = 0; i < inb.length; i++) for (let j = i + 1; j < inb.length; j++) {
      const [a, ea] = inb[i], [b, eb] = inb[j];
      if (Math.abs(ea[0] - eb[0]) < ea[2] + eb[2] && Math.abs(ea[1] - eb[1]) < ea[3] + eb[3]) this.violation('collision', a, 'in the junction with ' + (b.isSelf ? 'pod' : b.kind));
    }
    const S = this.self;
    if (S.phase === 'drive' && S.acc < -3.2 && S.v > 1) this.violation('harsh braking', S, S.acc.toFixed(2) + ' m/s² (' + S.why + ')');
    if (S.phase === 'drive' && S.v < .05 && this.inBox(S)) { S.boxT = (S.boxT || 0) + 1 / 60; if (S.boxT > 1.5) this.violation('stopped in the junction box', S); } else S.boxT = 0;
  }
  // ------------------------------------------------------------ presentation
  // the pod comes in from the highway at the west end of the street
  _enterWest() {
    const S = this.self;
    this.agents = this.agents.filter((A) => { if (A.road === 'E' && A.s < X0 + 90) { A.pool.used = false; A.mesh.visible = false; return false; } return true; }); this.spawnT.E = 6;
    S.phase = 'drive'; S.s = X0 + 10; S.u = 0; S.v = LIMIT * .55; S.acc = 0; S.dec = {}; S.target = undefined;
  }
  // the destination door: a kerb bay a good way ahead, clear of the junction and the crossings
  _pickDoor(want) {
    let d = clamp(want, -120, 640);
    for (let k = 0; k < 6; k++) { if (Math.abs(d - JX) < 44) d = JX + 46; if (Math.abs(d - Z1) < 18) d = Z1 + 20; if (Math.abs(d - Z2) < 18) d = Z2 + 20; }
    return Math.min(d, 650);
  }
  enter(leg, info) {
    this.leg = leg; this.info = info;
    const S = this.self;
    if (!info.continuing || !info.leaveTo) { this._clearPort(); for (const P of this.parked) P.p.visible = true; }
    if (info.beat === 'arrive') {                                    // through the city to the kerb at the destination door
      if (!info.continuing) this._enterWest();
      S.target = this._pickDoor(Math.max(S.s + 170, 330)); this.wantDepart = false;
      this.door.visible = true; this.door.position.x = S.target; for (const P of this.parked) P.p.visible = Math.abs(P.x - S.target) > 11;
      this._sign(['Destination', info.destName || ''], S.target);
    } else if (info.beat === 'door') {
      S.phase = 'park'; S.s = 0; S.u = BAY; S.v = 0; S.target = undefined; S.port = false; this.wantDepart = false; this._sign([info.originName || 'Start', 'door to destination'], 0); this.door.visible = false;
      if (info.leaveTo) { this._buildPort(info.leaveTo, 170); S.target = 170; }     // straight from the door to the port
    } else if (info.inbound) {                                        // city streets on the way in: the drive carries on into the arrival
      if (!info.continuing) this._enterWest(); S.target = undefined; this.wantDepart = false; this.door.visible = false; this.homeSign.visible = false;
    } else {
      if (S.phase === 'park' || S.s > 560) { S.phase = 'park'; S.s = 0; S.u = BAY; S.v = 0; }
      S.target = undefined; this.wantDepart = true;
      if (info.leaveTo) {                                             // the drive ends at the port, a short way ahead
        let px = this.portX !== undefined ? this.portX : Math.min(S.s + 170, X1 - 80);
        if (px + PORT_IN + 12 > JX - 14 && px - 14 < JX + 14) px = JX + 22;
        if (this.portX !== px) this._buildPort(info.leaveTo, px); S.target = px;
      }
    }
    if (!info.follows) { this.camT = 0; this.camInit = false; this.lastPx = undefined; }
  }
  isParked() { return this.self.phase === 'arrive' && this.self.pullT > 7.6; }   // parked, and the travellers have walked to the door
  // The port where the city drive ends: the pod turns into the kerb-side slip lane, climbs a short ramp and drives in
  // through a lit gate: the high-speed road port, the grid-trunk entrance or the airport road. The next scene starts
  // on the other side of that gate, so the trip never jumps from the middle of town to the highway.
  _buildPort(kind, px) {
    if (this.portG) { this.scene.remove(this.portG); this.portG.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) o.material.map.dispose(); }); }
    const G = new THREE.Group(), z = LANE + BAY, H = PORT_H, L = PORT_RAMP, ang = Math.atan2(H, L);
    const deck = std(0xb9c2cc, .7), rail = std(0x6c7a88, .4, .5), glow = basic(kind === 'T' ? 0xffd166 : kind === 'DEP' ? 0x7fe6ff : 0x9b8cff);
    const r = box(Math.hypot(L, H), .35, 3.6, deck, px + L / 2, H / 2 - .1, z, G, true, true); r.rotation.z = ang;
    for (const dz of [-1.9, 1.9]) { const w = box(Math.hypot(L, H), .7, .14, rail, px + L / 2, H / 2 + .35, z + dz, G); w.rotation.z = ang; }
    box(PORT_IN - L + 6, .5, 4.2, deck, px + (L + PORT_IN + 6) / 2, H - .25, z, G, true, true);              // the level deck to the gate
    for (let x = px + 8; x < px + PORT_IN; x += 9) { const h = Math.max(.2, Math.min(H, (x - px) / L * H)); box(.6, h, .6, rail, x, h / 2 - .2, z, G, true); }   // pillars
    const gx = px + PORT_IN - 3;                                                                            // the gate: a portal with a dark mouth
    const wall = std(0xe6ebf0, .45, .3), glass = std(0x9fc6dc, .08, .5, { transparent: true, opacity: .45 });
    box(1, 5.2, 5.6, std(0x3c4652, .6, .3), gx + 6, H + 2.6, z, G, true);                                   // back wall (the dark mouth)
    box(7.5, .5, 7.2, wall, gx + 2.6, H + 5.5, z, G, true);                                                 // roof
    for (const dz of [-3, 3]) box(6.5, 5.4, .4, wall, gx + 3, H + 2.7, z + dz, G, true);                    // side walls
    box(14, .12, 5.2, glass, gx - 8, H + 5.1, z, G); for (const dz of [-2.6, 2.6]) for (const dx of [-14, -8, -2]) box(.14, 5.1, .14, rail, gx + dx, H + 2.55, z + dz, G);   // glass canopy on slim posts
    this.portChev = []; for (let i = 0; i < 7; i++) { const u = (i + .5) / 7, c = box(1.1, .03, 2.2, glow.clone(), px + 3 + u * (L - 4), Math.max(.04, u * H) + .12, z, G); c.rotation.z = ang; this.portChev.push(c); }   // chevrons up the ramp
    for (const dx of [-4, L * .5, L + 4]) { box(.16, 5, .16, rail, px + dx, 2.5 + Math.max(0, Math.min(H, dx / L * H)), z + 2.4, G, true); box(.9, .12, .3, basic(0xfff1c4), px + dx, 5 + Math.max(0, Math.min(H, dx / L * H)), z + 2.2, G); }
    box(.25, .25, 5.8, glow, gx - .1, H + 5, z, G); for (const dz of [-2.75, 2.75]) box(.25, 4.6, .25, glow, gx - .1, H + 2.4, z + dz, G);
    box(.2, 4.6, 5.4, basic(0x05080c), gx + 5.4, H + 2.4, z, G);                                            // inside: dark
    const lines = kind === 'T' ? ['Grid trunk', `entrance · ${(DATA.speeds && DATA.speeds.trunk_kmh) || 250} km/h`] : kind === 'DEP' ? ['Airport road', 'pods drive straight to the stand'] : ['High-speed road port', `on-ramp to the ${(DATA.speeds && DATA.speeds.hs_kmh) || 550} km/h road`];
    const sign = textSprite(lines, { size: 1.15 }); sign.position.set(gx + 3, H + 8.2, z + 1); G.add(sign);
    this.scene.add(G); this.portG = G; this.portX = px; this.portKind = kind;
    for (const P of this.parked) P.p.visible = !(P.x > px - 12 && P.x < px + PORT_IN + 10);
  }
  _clearPort() { if (this.portG) this.portG.visible = false; this.portX = undefined; this.self.port = false; }
  /** distance along the ramp t seconds after the pod has turned in: 2 m/s² up to 9 m/s */
  _portRun(t) { t = Math.max(0, t); return t < 4.5 ? t * t : 20.25 + 9 * (t - 4.5); }
  inPort() { const S = this.self; return !!S.port && S.phase === 'arrive' && this._portRun(S.pullT - PORT_T0) > PORT_IN + 2; }
  _sign(lines, x = 0) { this.scene.remove(this.homeSign); this.homeSign.material.map.dispose(); this.homeSign = textSprite(lines, { size: 1.1 }); this.homeSign.position.set(x, 5.6, 11.6); this.scene.add(this.homeSign); }
  setDaylight(day) {
    const k = clamp(day, 0, 1); this.sky.set(k);
    this.hemi.intensity = lerp(.65, 1.1, k); this.sunL.intensity = lerp(.4, 2.4, k);
    for (const m of this.lampMats) m.color.setHex(k < .5 ? 0xffe2a8 : 0x3a3a36);
    this.shopM.emissive.setHex(k < .5 ? 0x6e5632 : 0x0d151c);
  }
  update(dt, p, simSeconds = 0) {
    this.beatP = p;
    // fixed 60 Hz steps for as much traffic time as this frame covers, whatever the screen's refresh rate
    this.simAcc = Math.min((this.simAcc || 0) + simSeconds, .25);
    while (this.simAcc >= 1 / 60) { for (const A of this.all()) { A.ps = A.s; A.pu = A.u; A.proad = A.road; } this.step(1 / 60); this.simAcc -= 1 / 60; }
    this.alpha = simSeconds > 0 ? clamp(this.simAcc * 60, 0, 1) : 1;   // draw between the last two steps, so the motion is smooth at any frame rate
    this.tripLogic();
    this.sync(dt, p);
  }
  sync(dt) {
    const al = this.alpha ?? 1;
    for (const A of this.all()) {
      const ok = A.ps !== undefined && A.proad === A.road && Math.abs(A.s - A.ps) < 5, s = ok ? lerp(A.ps, A.s, al) : A.s, u = ok ? lerp(A.pu, A.u, al) : A.u;
      const [x, z, h] = place(A.road, s, u);
      if (A.isSelf) {
        this.pod.position.set(x, 0, z); this.pod.rotation.set(0, -Math.PI / 2 + (A.phase === 'pull' ? -.08 * Math.sin(Math.PI * A.pullT / 3.2) : 0), 0);
        if (A.port && A.phase === 'arrive') {                          // up the ramp and in through the gate
          const d = this._portRun(A.pullT - PORT_T0), k = clamp(d / PORT_RAMP, 0, 1), y = PORT_H * smooth(k), slope = d < PORT_RAMP ? PORT_H * 6 * k * (1 - k) / PORT_RAMP : 0;
          this.pod.position.set(x + d, y + .02, z); this.pod.rotateX(-Math.atan(slope)); this.portV = A.pullT > PORT_T0 ? Math.min(9, 2 * Math.max(0, A.pullT - PORT_T0)) : 0;
          this.pod.visible = d < PORT_IN + 1.5;
        } else this.pod.visible = true;
      } else { A.mesh.position.set(x, 0, z); A.mesh.rotation.y = h; }
    }
    for (const road of Object.keys(this.lamps)) {
      const st = sigState(road, this.clock);
      for (const L of this.lamps[road]) { L.red.color.setHex(st === 'red' ? 0xff3b30 : 0x2a1212); L.amber.color.setHex(st === 'amber' ? 0xffb020 : 0x2a2112); L.green.color.setHex(st === 'green' ? 0x39e07a : 0x10291a); }
    }
    // planned-path ribbon (Hive)
    const S = this.self, ahead = clamp(S.v * 3 + 6, 6, 40);
    this.ribbon.scale.x = ahead; this.ribbon.position.set(S.s + S.L / 2 + ahead / 2, .03, LANE + S.u);
    this.ribbon.visible = S.phase !== 'park';
    { const m4 = this._m4, L = X1 - X0;
      this.droneD.forEach((d, i) => { d.x += d.v * dt; if (d.x > X1) d.x -= L; if (d.x < X0) d.x += L; const y = d.y + Math.sin(this.camT * .7 + i) * .6; m4.makeTranslation(d.x, y, d.z); this.drones.setMatrixAt(i, m4); m4.makeTranslation(d.x + Math.sign(d.v) * .6, y - .12, d.z); this.droneL.setMatrixAt(i, m4); });
      this.botD.forEach((d, i) => { d.x += d.v * dt; if (d.x > X1) d.x -= L; if (d.x < X0) d.x += L; const hide = Math.abs(d.x - JX) < 7; m4.makeTranslation(d.x, hide ? -5 : .55, d.z); this.bots.setMatrixAt(i, m4); m4.makeTranslation(d.x, hide ? -5 : .94, d.z); this.botL.setMatrixAt(i, m4); });
      for (const im of [this.drones, this.droneL, this.bots, this.botL]) im.instanceMatrix.needsUpdate = true; }
    // the travellers: from the house door across the pavement into the pod; at the destination, out of the pod and to the door
    { const beat = this.info?.beat, Sf = this.self, px0 = this.pod.position.x, zPod = LANE + BAY + 1.45, zDoor = 10.3;
      for (let i = 0; i < 3; i++) {
        let w = -1;                                                   // 1 at the building door, 0 at the pod
        if (beat === 'door' && Sf.phase === 'park') w = 1 - smooth(clamp(((this.beatP || 0) - .04 - i * .07) / .5, 0, 1));
        else if (beat === 'arrive' && Sf.phase === 'arrive' && Sf.pullT > 3.2) w = smooth(clamp((Sf.pullT - 3.2 - i * .5) / 3, 0, 1));
        if (w > .001 && w < .999 || (beat === 'door' && w >= .999)) this.walk.put(i, px0 + (i - 1) * 1.1 * (1 - w) + (i - 1) * .7 * w, .2, lerp(zPod, zDoor, w), this.camT); else this.walk.hide(i);
      }
      this.walk.commit(); }
    // chase camera: a slow dolly along the pod from the kerb side; from the street side as it reaches the door
    const px = this.pod.position.x, pz = this.pod.position.z, S2 = this.self;
    this.camT += dt; this.stub.userData.update(dt, this.camT); this.stub2.userData.update(dt, this.camT + 7);
    if (this.portG && this.portG.visible && this.portChev) this.portChev.forEach((c, i) => { c.material.opacity = .25 + .75 * Math.max(0, Math.sin(this.camT * 5 - i * .9)); c.material.transparent = true; });
    const orbit = Math.sin(this.camT * .18) * .5, atDoor = this.info?.beat === 'arrive' && (S2.phase === 'arrive' || S2.target - S2.s < 28);
    const onPort = S2.port && S2.phase === 'arrive';
    const want = onPort ? V3(px - 15, 5.6, pz - 15) : this.info?.beat === 'door' && S2.phase === 'park' ? V3(px + 5.4 + Math.sin(this.camT * .25) * 1.1, 1.9, pz + 4.4)
      : atDoor ? V3(px + 7.2, 2.3, pz - 6.4)
      : V3(px + 6.4 * Math.sin(this.camT * .2 - 1.25), 7.4 + orbit * .25, pz + 7.2);     // high enough to see over the pods parked at the kerb
    const look = onPort ? V3(px + 7, .4, pz + 1) : atDoor ? V3(px - .6, 1.1, pz + 2.5) : V3(px + .3, .85, pz);
    // the camera rides with the pod: its offsets are smoothed, not its position, so the pod never shudders on screen
    want.y += this.pod.position.y; look.y += this.pod.position.y;
    const pod = V3(px, this.pod.position.y, pz), wOff = want.sub(pod), lOff = look.sub(pod);
    if (!this.camInit) { this.camOff = wOff.clone(); this.lookOff = lOff.clone(); this.camV = V3(); this.lookV = V3(); this.camInit = true; }
    spring(this.camOff, this.camV, wOff, 3.2, dt); spring(this.lookOff, this.lookV, lOff, 6, dt);
    this.camera.position.copy(pod).add(this.camOff); this.lookS = pod.clone().add(this.lookOff); this.camera.lookAt(this.lookS); this.sky.follow(this.camera);
    this.sunL.position.set(px - 60, 100, pz + 50); this.sunL.target.position.set(px, 0, pz);
  }
  tripLogic() {
    const S = this.self;
    if (S.target !== undefined && S.phase === 'drive' && S.v < .05 && S.s > S.target - 1.5) { S.phase = 'arrive'; S.pullT = 0; S.port = this.portX !== undefined && Math.abs(S.target - this.portX) < 1; this.trips = (this.trips || 0) + 1; }
    if (this.info?.beat === 'door' && this.info.leaveTo && S.phase === 'park' && (this.beatP || 0) > .62) this.wantDepart = true;   // everyone is in: off to the port
    // near the east end of the street the pod pulls in at a kerb bay; it never jumps back
    if (S.phase === 'drive' && S.s > 585 && S.target === undefined) S.target = this._pickDoor(660);
  }
  // headless rule test: many departures and arrivals at 60 Hz with no rendering
  runRuleTest(simSeconds = 600) {
    const t0 = this.rules.checks, v0 = this.rules.violations.length; let arrivals = 0, departures = 0;
    this.enter({ mode: 'STREETS' }, { beat: 'drive' });
    let mode = 'drive', modeT = 0, minAcc = 0;
    for (let i = 0; i < simSeconds * 60; i++) {
      this.step(1 / 60); this.tripLogic(); modeT += 1 / 60;
      const S = this.self; if (S.phase === 'drive' && S.v > 1) minAcc = Math.min(minAcc, S.acc);
      if (mode === 'drive' && S.phase === 'drive' && S.s > 300 && modeT > 20) { departures++; S.target = 560; mode = 'arrive'; }
      if (mode === 'arrive' && S.phase === 'arrive' && S.pullT > 3) { arrivals++; S.phase = 'park'; S.s = 0; S.u = BAY; S.v = 0; S.target = undefined; mode = 'drive'; modeT = 0; }
      if (mode === 'drive' && S.phase === 'park') this.wantDepart = true;
    }
    return { simSeconds, checks: this.rules.checks - t0, violations: this.rules.violations.slice(v0), arrivals, departures, podMinAcc: +minAcc.toFixed(2) };
  }
  telemetry() {
    const S = this.self;
    const port = S.port && S.phase === 'arrive', pn = { T: 'grid-trunk entrance', DEP: 'airport road' }[this.portKind] || 'high-speed road port';
    return { speed: port ? (this.portV || 0) * 3.6 : S.v * 3.6, why: port ? (S.pullT < PORT_T0 ? `turning in at the ${pn}` : `up the ramp into the ${pn}`) : S.phase === 'park' ? (this.info?.leaveTo && this.wantDepart ? 'waiting for a safe gap' : 'waiting at the door') : S.why || 'free road', violations: this.rules.violations.length, checks: this.rules.checks, signal: sigState('E', this.clock) };
  }
}
