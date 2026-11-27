// GATE OR AIRPORT: no check-in hall. The pod comes down the high-speed road's off-ramp, drives across the apron and
// docks straight to the aircraft or spaceplane door; the sealed luggage cassette goes into the hold. Gates are runway
// spaceports (the SP-1 is an aircraft-like spaceplane): it taxis forward along a curved taxiway to the runway and
// takes off like an airliner. Arrival: it lands, turns off the runway through a wide U-turn and rolls forward to the
// stand; the pod is waiting, docks, and drives away to the road. Every vehicle follows a path and points along it,
// so nothing moves sideways or backwards, and nothing passes through anything else.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, smooth, seg, mulberry32, makeCanvas, canvasTex, textSprite, addClouds, addPeople, addRobots, holo, asset } from './util.js';
import { makePod } from './pod.js';
import { makeHX5, makeQSA, makeSP1 } from './vehicles.js';
import { makeSky, highwayStub, HWY, Fleet, touchingPods } from './scenery.js';

const RWY_Z = -78, RWY_L = 4600, STUB_X = -205, STAND_Z = 34;        // runway centre line; where the road's ramp stands; the stand road
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(([x, z, y = 0]) => V3(x, y, z)), false, 'centripetal', .5);
// aircraft centre paths. Departure: forward off the stand, an S-turn to the runway. Arrival: off the runway, a U-turn, forward to the stand.
const TAXI_OUT = curve([[0, 0], [40, -1], [80, -16], [112, -48], [142, -72], [180, RWY_Z], [240, RWY_Z]]);
const TAXI_IN = curve([[-60, RWY_Z], [40, RWY_Z], [92, -72], [118, -44], [100, -12], [62, 0], [0, 0]]);

export class HubScene {
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 1, .5, 30000);
    this._build();
  }
  _build() {
    const S = this.scene, env = this.ctx.env;
    S.background = new THREE.Color(0x9ec3e6); S.fog = new THREE.Fog(0xb9d3ea, 1500, 12000);
    this.sky = makeSky(S, 20000, V3(-.4, .6, .55));
    this.hemi = new THREE.HemisphereLight(0xe2f0ff, 0x56606a, 1.1); S.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xfff1dc, 2.4); this.sunL.castShadow = true;
    Object.assign(this.sunL.shadow.camera, { left: -160, right: 160, top: 160, bottom: -160, near: 10, far: 1200 }); this.sunL.shadow.mapSize.set(2048, 2048);
    S.add(this.sunL); S.add(this.sunL.target);
    const r = mulberry32(9);
    const conc = canvasTex(makeCanvas(512, 512, (x, w, h) => { x.fillStyle = '#b9bbbd'; x.fillRect(0, 0, w, h); for (let i = 0; i < 6000; i++) { const g = 160 + r() * 50; x.fillStyle = `rgba(${g},${g},${g},.3)`; x.fillRect(r() * w, r() * h, 3, 3); } x.strokeStyle = 'rgba(90,90,90,.5)'; x.lineWidth = 2; for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } }));
    conc.wrapS = conc.wrapT = THREE.RepeatWrapping; conc.repeat.set(60, 5);
    this.sea = mesh(new THREE.PlaneGeometry(60000, 60000), std(0x1d4f72, .25, .2, { envMap: env, envMapIntensity: .6 }), 0, -6, 0, S); this.sea.rotation.x = -Math.PI / 2;
    this.land = mesh(new THREE.PlaneGeometry(60000, 30000), std(0x7a8f5f, 1), 0, -.3, 15400, S); this.land.rotation.x = -Math.PI / 2;
    this.apron = mesh(new THREE.PlaneGeometry(RWY_L + 400, 420), std(0xffffff, .9, 0, { map: conc }), 0, 0, -40, S, false, true); this.apron.rotation.x = -Math.PI / 2;
    this.platform = box(RWY_L + 500, 6, 460, std(0x6f757b, .7, .3), 0, -3.05, -40, S, false, true);
    for (let x = -RWY_L / 2 + 200; x < RWY_L / 2; x += 400) mesh(new THREE.CylinderGeometry(14, 14, 40, 16), std(0xd9a42b, .6, .3), x, -24, 150, this.platform);
    // runway: centre line, edge lines, touchdown bars, threshold piano keys, edge lights
    const rw = canvasTex(makeCanvas(1024, 128, (x, w, h) => { x.fillStyle = '#34383d'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4f4ee'; for (let i = 0; i < w; i += 40) x.fillRect(i, h / 2 - 2, 22, 4); x.fillRect(0, 6, w, 3); x.fillRect(0, h - 9, w, 3); x.fillStyle = 'rgba(20,20,20,.35)'; for (let i = 0; i < 60; i++) x.fillRect(r() * w, h / 2 - 16 + r() * 32, 30 + r() * 80, 2); }));
    rw.wrapS = THREE.RepeatWrapping; rw.repeat.set(9, 1);
    const runway = mesh(new THREE.PlaneGeometry(RWY_L, 60), std(0xffffff, .85, 0, { map: rw }), 0, .04, RWY_Z, S, false, true); runway.rotation.x = -Math.PI / 2;
    const white = basic(0xf4f4ee), yel = basic(0xffd166), blue = basic(0x55c3ff);
    { const m4 = new THREE.Matrix4(), n = Math.floor(RWY_L / 60), L = new THREE.InstancedMesh(new THREE.SphereGeometry(.45, 6, 5), basic(0xfff1c4), n * 2); for (let i = 0; i < n; i++) for (const s of [0, 1]) { m4.makeTranslation(-RWY_L / 2 + i * 60, .45, RWY_Z + (s ? 31 : -31)); L.setMatrixAt(i * 2 + s, m4); } S.add(L); }
    for (const xs of [-RWY_L / 2 + 40, RWY_L / 2 - 70]) for (let k = 0; k < 8; k++) box(30, .03, 2, white, xs, .05, RWY_Z - 21 + k * 6, S);
    for (const xt of [-700, -550, -400]) for (const s of [-1, 1]) box(22, .03, 3, white, xt, .05, RWY_Z + s * 9, S);
    // taxiway centre lines (yellow) and blue edge lights along both taxi paths
    for (const C of [TAXI_OUT, TAXI_IN]) {
      const pts = C.getSpacedPoints(70), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), line = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .03, .32), yel, 70), lights = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .2, .1, 8), blue, 46);
      for (let i = 0; i < 70; i++) { const a = pts[i], b = pts[i + 1]; q.setFromAxisAngle(V3(0, 1, 0), -Math.atan2(b.z - a.z, b.x - a.x)); m4.compose(V3((a.x + b.x) / 2, .05, (a.z + b.z) / 2), q, V3(a.distanceTo(b) * 1.02, 1, 1)); line.setMatrixAt(i, m4); }
      for (let i = 0; i < 23; i++) { const a = pts[i * 3], b = pts[i * 3 + 1]; if (Math.hypot(a.x, a.z) < 60) { m4.makeScale(0, 0, 0); lights.setMatrixAt(i * 2, m4); lights.setMatrixAt(i * 2 + 1, m4); continue; } const nx = -(b.z - a.z), nz = b.x - a.x, nl = Math.hypot(nx, nz); for (const s of [0, 1]) { m4.makeTranslation(a.x + nx / nl * (s ? 14 : -14), .06, a.z + nz / nl * (s ? 14 : -14)); lights.setMatrixAt(i * 2 + s, m4); } }
      S.add(line, lights);
    }
    // the stand: lead-in line, stop bar, stand number box, floodlight masts, service road markings
    box(120, .03, .3, yel, 0, .05, 0, S); box(.5, .03, 9, yel, 0, .05, 0, S);
    for (let x = -300; x < 300; x += 12) box(6, .02, .3, yel, x, .05, STAND_Z - 3.6, S);
    box(680, .05, 7, std(0x30353b, .9), -70, .045, STAND_Z, S, false, true); for (let x = -400; x < 260; x += 16) box(5, .012, .14, white, x, .06, STAND_Z, S);
    for (const [x, z] of [[-70, 52], [70, 52]]) { box(.5, 24, .5, std(0x5d6670, .5, .6), x, 12, z, S, true); box(5, .5, 1.4, std(0x2a3038, .5, .5), x, 24, z - .6, S); box(4.4, .12, 1, basic(0xfff3cf), x, 23.7, z - .7, S); }
    // ground equipment beside the stand: hydrogen bowser, power cart, cassette loader, cones, crew
    const eq = std(0xe9eef3, .4, .4, { envMap: env }), eq2 = std(0xd9a42b, .5, .3), dk = std(0x2a3038, .5, .4);
    { const g = new THREE.Group(); g.position.set(-34, 0, -22); S.add(g); mesh(new THREE.CapsuleGeometry(1.5, 7, 6, 14), eq, 0, 2.2, 0, g, true).rotation.z = Math.PI / 2; box(11, .5, 2.6, dk, 0, .6, 0, g); box(2.4, 2.2, 2.6, eq2, 5.6, 1.6, 0, g, true); for (const x of [-4, 0, 4.6]) for (const z of [-1.2, 1.2]) mesh(new THREE.CylinderGeometry(.5, .5, .4, 12), dk, x, .5, z, g).rotation.x = Math.PI / 2; box(5, .06, .06, basic(0x7fd4ff), 0, 3.75, 0, g); }
    { const g = new THREE.Group(); g.position.set(-10, 0, -19); S.add(g); box(3.4, 1.6, 2, eq2, 0, 1.2, 0, g, true); box(3.6, .3, 2.2, dk, 0, .35, 0, g); box(.4, .5, .05, basic(0x6be39a), 1.2, 1.5, 1.02, g); }
    { const g = new THREE.Group(); g.position.set(-22, 0, 17); S.add(g); box(5, .5, 2.4, dk, 0, .6, 0, g); const belt = box(7, .25, 1.5, std(0x3a4046, .6), 1, 1.9, 0, g, true); belt.rotation.z = .3; box(1.8, 1.7, 2.2, eq, -2.2, 1.6, 0, g, true); }
    { const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(.28, .7, 10), std(0xff7a3a, .7), 14), m4 = new THREE.Matrix4(); for (let i = 0; i < 14; i++) { m4.makeTranslation(-46 + i * 7, .35, -28 - (i % 2) * 1.5); cones.setMatrixAt(i, m4); } S.add(cones); }
    addRobots(S, [[-30, 0, -18, 1.2], [-12, 0, -16, -.6], [-24, 0, 20, 2.6], [-20, 0, 21.5, 3.4], [52, 0, 24, 3.1]]);   // the ground crew are robots; people stay off the apron
    { const hs = holo(['STAND 7', 'door to door · no terminal'], { size: 3.6, color: '#ffd27a' }); hs.position.set(38, 15, 30); S.add(hs); }
    // more of the apron: the neighbouring stands with their painted safety boxes, lead-in lines and numbers, a third aircraft
    // on stand 6, a row of floodlight masts behind the stand road, and the apron's edge line
    { const red = basic(0xd94b3b), paint = (w, d, x, z, m = white) => box(w, .02, d, m, x, .052, z, S);
      for (const [sx, n] of [[-330, '6'], [330, '8'], [-660, '5'], [660, '9']]) {
        paint(120, .3, sx, 0, yel); paint(.5, 9, sx, 0, yel);
        for (const dz of [-26, 26]) paint(96, .25, sx, dz, red); for (const dx of [-48, 48]) paint(.25, 52, sx + dx, 0, red);
        const nt = canvasTex(makeCanvas(128, 128, (x) => { x.fillStyle = '#ffd166'; x.font = '700 104px Bahnschrift, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 70); }));
        const num = mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: nt, transparent: true, depthWrite: false }), sx + 58, .06, 20, S); num.rotation.x = -Math.PI / 2;
      }
      { const nt = canvasTex(makeCanvas(128, 128, (x) => { x.fillStyle = '#ffd166'; x.font = '700 104px Bahnschrift, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('7', 64, 70); }));
        const num = mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: nt, transparent: true, depthWrite: false }), 58, .06, 20, S); num.rotation.x = -Math.PI / 2; }
      for (const s of [-1, 1]) paint(RWY_L, .35, 0, 166 + s * .5, yel);                           // the apron's landward edge
      const n6 = makeQSA(env); n6.position.set(-330, 0, 0); n6.rotation.y = 0; S.add(n6); this.parked6 = n6;
      const m4 = new THREE.Matrix4(), xs = []; for (let x = -900; x <= 900; x += 150) if (Math.abs(x - STUB_X) > 60) xs.push(x);
      const pole = new THREE.InstancedMesh(new THREE.BoxGeometry(.5, 26, .5), std(0x5d6670, .5, .6), xs.length), head = new THREE.InstancedMesh(new THREE.BoxGeometry(5, .5, 1.4), std(0x2a3038, .5, .5), xs.length), lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, .12, 1), basic(0xfff3cf), xs.length);
      xs.forEach((x, i) => { m4.makeTranslation(x, 13, 64); pole.setMatrixAt(i, m4); m4.makeTranslation(x, 26, 63.4); head.setMatrixAt(i, m4); m4.makeTranslation(x, 25.7, 63.3); lamp.setMatrixAt(i, m4); });
      pole.castShadow = true; S.add(pole, head, lamp);
    }
    // the far side of the apron: hangars, a control tower, two aircraft waiting
    const hangM = std(0xdfe4ea, .5, .3, { envMap: env }), glassM = std(0x7fa6c4, .1, .6, { envMap: env });
    for (let i = 0; i < 4; i++) { const hx = -700 + i * 190; box(150, 34, 90, hangM, hx, 17, -340, S, true); box(154, 3, 94, std(0xb9c2cc, .4, .5, { envMap: env }), hx, 35.5, -340, S); box(110, 28, 1, std(0x2c3440, .5, .4), hx, 14, -294.4, S); box(110, .6, .3, basic(0x6fc6ff), hx, 29, -294.2, S); }
    box(9, 62, 9, hangM, 420, 31, -300, S, true); mesh(new THREE.CylinderGeometry(13, 9, 9, 16), glassM, 420, 66, -300, S); mesh(new THREE.CylinderGeometry(14, 14, 1.4, 16), hangM, 420, 71, -300, S); box(.5, 14, .5, hangM, 420, 78, -300, S); mesh(new THREE.SphereGeometry(1, 8, 6), basic(0xff5a4a), 420, 85.5, -300, S);
    this.parked = [makeHX5(env), makeSP1(env, false)]; this.parked[0].position.set(-420, 0, -225); this.parked[0].rotation.y = .5; this.parked[1].position.set(-760, 0, -215); this.parked[1].rotation.y = -.4; for (const v of this.parked) S.add(v);
    // pods waiting in a bay off the stand road (not on it)
    this.bay = new Fleet(env, 7, { wheels: true, seed: 3 }); S.add(this.bay.group); for (let i = 0; i < 7; i++) this.bay.put(i, -150 + i * 9.5, 0, STAND_Z + 9.5, -Math.PI / 2 + .35); this.bay.commit();
    box(72, .045, 9, std(0x3a3f45, .9), -121, .04, STAND_Z + 8.5, S);
    this.clouds = addClouds(S, 18, 0, 6000, 4000, 500, 1100, 700, 12);
    // the high-speed road ends here: its last stretch and off-ramp stand behind the apron, and the pod comes down the ramp
    this.stub = highwayStub(env, { x0: -1900, x1: 150, ramp: 'off', pods: 44, footRoad: false }); this.stub.rotation.y = Math.PI / 2; this.stub.position.set(STUB_X, 0, 200); S.add(this.stub);
    const rx = STUB_X + HWY.ZR, top = 200 + HWY.RAMP1, foot = 200 + HWY.RAMP0;                // the ramp runs down from z = top to z = foot along x = rx
    this.approach = (X) => curve([[rx, top - 30, HWY.DECK * .7], [rx, foot, 0], [rx, foot - 12], [rx + 4, STAND_Z + 9], [rx + 13, STAND_Z + 1], [rx + 26, STAND_Z], [X - 70, STAND_Z], [X - 44, STAND_Z - 2], [X - 22, 18], [X - 8, 11.8], [X, 11.2]]);
    this.roadEnd = [rx + 26, STAND_Z]; this.podIn = this.approach(22);
    { const road = std(0x30353b, .9), pts = this.podIn.getSpacedPoints(40).slice(8, 22), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .05, 6.5), road, pts.length - 1);
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; q.setFromAxisAngle(V3(0, 1, 0), -Math.atan2(b.z - a.z, b.x - a.x)); m4.compose(V3((a.x + b.x) / 2, .04, (a.z + b.z) / 2), q, V3(a.distanceTo(b) * 1.3, 1, 1)); im.setMatrixAt(i, m4); } im.receiveShadow = true; S.add(im); }
    this.vehicles = { HX5: makeHX5(env), QSA: makeQSA(env), SP1: makeSP1(env, false), SP1O: makeSP1(env, true) };
    for (const v of Object.values(this.vehicles)) S.add(v);
    // THE DOCK. No jet bridge and no stairs: the aircraft lowers two slim rails from its door to the pod, and a glass lift
    // capsule rides them. It seals to the pod's side, takes the travellers up to the cabin door, and folds away again.
    { const white = std(0xf2f4f7, .3, .45, { envMap: env }), glassM = std(0xbfe3f5, .05, .1, { envMap: env, transparent: true, opacity: .28, depthWrite: false }), dkM = std(0x2a3038, .5, .4);
      const blueL = basic(0x55c3ff), warmL = basic(0xffe2b0); blueL.color.multiplyScalar(2.2); warmL.color.multiplyScalar(1.7);
      this.rails = new THREE.Group(); S.add(this.rails);
      for (const sx of [-1, 1]) { box(.1, .12, 1, white, sx * .98, 0, .5, this.rails, true); box(.03, .03, 1, blueL, sx * .98, .08, .5, this.rails); }
      for (let i = 1; i < 8; i++) box(1.96, .05, .05, dkM, 0, -.02, i / 8, this.rails);                                    // cross ties (they stretch with the rails)
      this.cap = new THREE.Group(); S.add(this.cap);
      box(2.1, .12, 1.75, white, 0, .06, 0, this.cap, true); box(2.1, .1, 1.75, white, 0, 2.2, 0, this.cap, true);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(.07, 2.1, .07, white, sx * 1.01, 1.13, sz * .84, this.cap);
      const gl = box(2.04, 2.02, 1.68, glassM, 0, 1.13, 0, this.cap); gl.renderOrder = 4;
      for (const sz of [-1, 1]) { box(2.1, .04, .04, blueL, 0, .14, sz * .88, this.cap); box(2.1, .04, .04, blueL, 0, 2.14, sz * .88, this.cap); }
      box(1.2, .03, .9, warmL, 0, 2.13, 0, this.cap);                                                                       // ceiling light
      this.riders = new THREE.Group(); this.cap.add(this.riders);
      [[-.5, 0x2f4b6e], [.15, 0x8c3b3b], [.62, 0xc08a3e]].forEach(([x, c], i) => { const bm = std(c, .8); bm.vertexColors = true; bm.color.multiplyScalar(1.5); const hm = std(0xe6c3a0, .8); hm.vertexColors = true; const k = i === 2 ? .72 : 1;
        const b = mesh(asset('person0'), bm, x, .12 + .85 * k, i % 2 ? .2 : -.15, this.riders), h = mesh(asset('head'), hm, x, .12 + 1.68 * k, i % 2 ? .2 : -.15, this.riders); b.scale.setScalar(k); h.scale.setScalar(k); b.rotation.y = h.rotation.y = Math.PI / 2; });
      this.seal = box(1.7, 1.5, 1, dkM, 0, .95, 0, S); this.sealL = box(1.74, .04, 1, blueL, 0, 1.72, 0, S);
      this.doorGlow = mesh(new THREE.PlaneGeometry(1.25, 2.15), warmL, 0, 0, 0, S); this.doorSill = box(1.9, .1, 1.1, white, 0, 0, 0, S, true);
      // the docking bay painted and lit on the apron: a lit outline, chevrons, a pulsing guide ring
      this.dockMark = new THREE.Group(); S.add(this.dockMark); this.dockRingM = basic(0x55c3ff, { transparent: true, opacity: .8 });
      const rg = mesh(new THREE.RingGeometry(3.6, 3.85, 48), this.dockRingM, 0, .06, 0, this.dockMark); rg.rotation.x = -Math.PI / 2;
      for (const [w, d, x, z] of [[7.4, .12, 0, 1.9], [7.4, .12, 0, -1.9], [.12, 3.9, 3.7, 0], [.12, 3.9, -3.7, 0]]) box(w, .02, d, blueL, x, .055, z, this.dockMark);
      for (let i = 0; i < 5; i++) { const c = box(.9, .02, .14, basic(0xffd166), -6.2 - i * 2.2, .055, 0, this.dockMark); c.rotation.y = .7; const c2 = box(.9, .02, .14, basic(0xffd166), -6.2 - i * 2.2, .055, .55, this.dockMark); c2.rotation.y = -.7; }
    }
    this.cass = box(1.3, .75, 1, std(0x39434d, .5, .4), 0, 0, 0, S, true); box(1.2, .05, .02, basic(0xffb65c), 0, .3, .51, this.cass);
    // runway numbers, aiming-point blocks and approach lights; a windsock; a roof over the pod bay; the next stand
    { const num = (txt, x, rot) => { const tx = canvasTex(makeCanvas(256, 256, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#f4f4ee'; c.font = '800 190px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, w / 2, h / 2 + 10); })); const m = mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false }), x, .07, RWY_Z, S); m.rotation.set(-Math.PI / 2, 0, rot); };
      num('09', -RWY_L / 2 + 110, -Math.PI / 2); num('27', RWY_L / 2 - 110, Math.PI / 2);
      for (const xa of [-RWY_L / 2 + 420, RWY_L / 2 - 420]) for (const s of [-1, 1]) box(46, .03, 7, white, xa, .05, RWY_Z + s * 11, S);
      const m4 = new THREE.Matrix4(), al = new THREE.InstancedMesh(new THREE.SphereGeometry(.5, 6, 5), basic(0xfff6dc), 2 * 9 * 5); let k = 0;
      for (const e of [-1, 1]) for (let i = 1; i <= 9; i++) for (let j = -2; j <= 2; j++) { m4.makeTranslation(e * (RWY_L / 2 + 40 * i - 150), .5, RWY_Z + j * 4.5); al.setMatrixAt(k++, m4); } S.add(al);
      const papi = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, .7, 1.2), basic(0xff5a4a), 4); for (let i = 0; i < 4; i++) { m4.makeTranslation(-RWY_L / 2 + 330, .5, RWY_Z + 38 + i * 4); papi.setMatrixAt(i, m4); } S.add(papi);
      box(.25, 9, .25, std(0xdfe4ea, .5, .5), 150, 4.5, -30, S, true); this.sock = mesh(new THREE.ConeGeometry(.9, 4.2, 10, 1, true), std(0xff7a3a, .8, 0, { side: THREE.DoubleSide }), 152.1, 8.6, -30, S); this.sock.rotation.z = -Math.PI / 2 + .25;
      const roofM = std(0x1b2a44, .25, .7, { envMap: env }); box(74, .25, 11, roofM, -121, 4.6, STAND_Z + 9.5, S, true); for (let i = 0; i < 6; i++) { box(.3, 4.6, .3, std(0x5d6670, .5, .6), -156 + i * 14, 2.3, STAND_Z + 14.6, S, true); } box(74, .08, .1, basic(0x6fc6ff), -121, 4.4, STAND_Z + 4.1, S);
      const sn = textSprite(['Stand 7', 'pods dock at the door'], { size: 3.2, accent: '#ffd166', w: 520 }); sn.position.set(-58, 9, 46); S.add(sn);
      // every airport serves both kinds: the stand next to ours holds a spaceplane when we fly hypersonic, and a hypersonic airliner when we fly a spaceplane
      this.nextHX = makeHX5(env); this.nextSP = makeSP1(env, false); for (const n of [this.nextHX, this.nextSP]) { n.position.set(-215, 0, 0); S.add(n); } this.next = this.nextHX; box(120, .03, .3, yel, -215, .05, 0, S);
      const nb = std(0xdfe4ea, .3, .5, { envMap: env }); box(2.4, 2.4, 9, nb, -215 + (this.next.userData.door ? this.next.userData.door[0] : 14), 2.4, 7.5, S, true);
    }
    { // far traffic: a delta shape on the climb-out, with a beacon
      const sh = new THREE.Shape(); sh.moveTo(30, 0); sh.lineTo(-22, 13); sh.lineTo(-16, 0); sh.lineTo(-22, -13); sh.closePath();
      this.far = new THREE.Group(); const fm = mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: 0xdfe6ee, side: THREE.DoubleSide, fog: false }), 0, 0, 0, this.far); fm.rotation.x = -Math.PI / 2;
      this.farL = mesh(new THREE.SphereGeometry(2.2, 8, 6), basic(0xff5a4a), 0, 2, 0, this.far); S.add(this.far); }
    this.pod = makePod({ model: 'five', env, detail: 'high', shadow: true }); S.add(this.pod);
    this.sign = textSprite(['Gate'], { size: 6 }); S.add(this.sign);
  }
  enter(leg, info) {
    this.leg = leg; this.info = info; this.t = 0; this.camInit = false;
    const isGate = info.hubKind === 'gate', dep = info.dir === 'dep';
    this.land.visible = !info.seaPlatform; this.platform.visible = !!info.seaPlatform;
    const v = info.vehicle === 'SP1O' ? 'SP1O' : info.vehicle;
    for (const [k, m] of Object.entries(this.vehicles)) { m.visible = k === v; m.userData.setThrust(0); }
    this.vehicle = this.vehicles[v] || this.vehicles.HX5; this.vehicle.visible = true;
    // the aircraft stands nose to +x for a departure, and arrives nose to -x; the pod always docks on the +z side
    const [dx, dz, dy] = this.vehicle.userData.door; this.doorX = dep ? dx : -dx; this.doorZ = dz; this.doorY = dy;
    const X = this.doorX;
    if (dep) {      // in: down the ramp and across the apron to the door. out: forward, clear of the wing, to wait on the stand road
      this.podA = this.approach(X); this.podB = curve([[X, 11.2], [X + 12, 12.4], [X + 30, 24], [X + 46, STAND_Z - 1], [X + 64, STAND_Z], [X + 96, STAND_Z]]);
    } else {        // in: from a waiting spot on the stand road to the door. out: along the stand road to the high-speed road
      this.podA = curve([[X + 66, STAND_Z], [X + 44, STAND_Z - 1], [X + 22, 24], [X + 8, 12.6], [X, 11.2]]);
      this.podB = curve([[X, 11.2], [X - 8, 11.8], [X - 24, 22], [X - 42, STAND_Z - 1], [X - 70, STAND_Z], [this.roadEnd[0] + 40, STAND_Z], this.roadEnd]);
    }
    const space = /^SP1/.test(info.vehicle); this.nextHX.visible = space; this.nextSP.visible = !space;
    this.dockMark.position.set(X, 0, 11.2);
    this.scene.remove(this.sign);
    const name = info.hubName || (isGate ? 'Gate' : 'Airport');
    const sub = (dep ? 'pod docks at the aircraft door · runway take-off' : 'runway landing · taxi in · pod waits at the stand') + ' · hypersonic and spaceplane stands';
    this.sign = textSprite([name, sub], { size: 7, accent: isGate ? '#ffc93c' : '#8aa0b6', w: 1100 }); this.sign.position.set(60, 40, -150); this.scene.add(this.sign);
  }
  setDaylight(day) { const k = clamp(day, 0, 1); this.sky.set(k); this.hemi.intensity = lerp(.6, 1.1, k); this.sunL.intensity = lerp(.35, 2.4, k); }
  // where the aircraft is and which way it points: always along its path
  planePose(p, dep) {
    let x = 0, y = 0, z = 0, yaw = dep ? 0 : Math.PI, pitch = 0, gear = true, thrust = 0, speed = 0;
    const along = (C, u) => { const a = C.getPointAt(clamp(u, 0, 1)), b = C.getPointAt(clamp(u + .004, .004, 1)), a2 = C.getPointAt(clamp(u - .004, 0, .996)); x = a.x; z = a.z; yaw = -Math.atan2(b.z - a2.z, b.x - a2.x); };
    if (dep) {
      if (p >= .7) {
        if (p < .84) { const u = smooth(seg(p, .7, .84)); along(TAXI_OUT, u); speed = 60 * Math.sin(Math.PI * seg(p, .7, .84)); }
        else { const k = seg(p, .84, 1), e = TAXI_OUT.getPointAt(1); x = e.x + 1500 * k * k; z = RWY_Z; yaw = 0; thrust = smooth(k * 8); speed = 440 * k; const lift = Math.max(0, (k - .62) / .38); y = 170 * lift * lift; pitch = .2 * smooth(lift * 3.5); gear = lift < .45; }
      }
    } else if (p < .48) {
      if (p < .28) { const k = seg(p, 0, .28), s = TAXI_IN.getPointAt(0), d = 1 - k; x = s.x - 1800 * d * d; z = RWY_Z; yaw = 0; y = 130 * Math.pow(Math.max(0, 1 - k * 1.6), 1.6); pitch = y > 0 ? .08 : .08 * Math.max(0, 1 - (k - .625) * 9); speed = 400 * d; }
      else { along(TAXI_IN, smooth(seg(p, .28, .48))); speed = 60 * Math.sin(Math.PI * seg(p, .28, .48)); }
    }
    return { x, y, z, yaw, pitch, gear, thrust, speed };
  }
  podAlong(C, u, P) { const a = C.getPointAt(clamp(u, 0, 1)), b = C.getPointAt(clamp(u + .003, .003, 1)), a2 = C.getPointAt(clamp(u - .003, 0, .997)); P.position.copy(a); P.rotation.set(0, -Math.PI / 2 - Math.atan2(b.z - a2.z, b.x - a2.x), 0); const dy = b.y - a2.y, dl = Math.hypot(b.x - a2.x, b.z - a2.z); if (Math.abs(dy) > .001) P.rotateX(Math.atan2(dy, dl)); }
  update(dt, p) {
    this.t += dt; this.lastP = p;
    const I = this.info, isGate = I.hubKind === 'gate', dep = I.dir === 'dep', P = this.pod, V = this.vehicle, X = this.doorX;
    const pose = this.planePose(p, dep);
    V.position.set(pose.x, pose.y, pose.z); V.rotation.set(0, pose.yaw, pose.pitch);
    V.userData.gear.visible = pose.gear;
    const back = V3(-1, 0, 0).applyAxisAngle(V3(0, 1, 0), pose.yaw);
    V.userData.setThrust(pose.thrust, this.t, false);
    // the pod. Departure: down the ramp, across the apron, dock, then clear of the wing before the taxi.
    // Arrival: it waits clear of the stand until the aircraft has stopped, docks, then drives away to the road.
    let docked = 0, phase, podMoving = false;
    if (dep) {
      if (p < .58) { this.podAlong(this.podA, smooth(seg(p, 0, .32)), P); podMoving = p < .32; } else { this.podAlong(this.podB, smooth(seg(p, .58, .7)), P); podMoving = p < .7; }
      docked = smooth(seg(p, .32, .37)) * (1 - smooth(seg(p, .54, .58)));
      phase = p < .12 ? ({ T: 'Off the grid trunk onto the spur to the stand', R: 'Along the airport road to the stand', A: 'In from the pod pad' }[I.from] || 'Down the off-ramp from the high-speed road') : p < .32 ? 'Across the apron to the stand' : p < .37 ? 'Docking · the aircraft lowers its lift rails to the pod' : p < .54 ? 'Up to the cabin in the glass lift · cassette to the hold' : p < .7 ? 'Pod clear · doors closed' : p < .84 ? 'Taxi to the runway' : (isGate ? 'Runway take-off · combined-cycle engines' : 'Take-off');
    } else {
      if (p < .8) { this.podAlong(this.podA, smooth(seg(p, .5, .6)), P); podMoving = p > .5 && p < .6; } else { this.podAlong(this.podB, smooth(seg(p, .8, 1)), P); podMoving = true; }
      docked = smooth(seg(p, .6, .65)) * (1 - smooth(seg(p, .76, .8)));
      phase = p < .28 ? (isGate ? 'Runway landing' : 'Landing') : p < .48 ? 'Off the runway · taxi to the stand' : p < .6 ? 'Pod drives up to the door' : p < .78 ? 'Down in the glass lift, straight into the pod · cassette out of the hold' : 'Pod leaves for the high-speed road';
    }
    P.userData.setMaglev(0);
    const atDock = docked > .01;
    const ck = dep ? smooth(seg(p, .39, .52)) : 1 - smooth(seg(p, .65, .76));
    { // rails out, capsule down to the pod, travellers up (or down, on arrival), rails away
      const sill = this.doorY - .72, top = V3(X, sill, this.doorZ + 1.0), bot = V3(X, .3, 9.22), railK = smooth(seg(docked, 0, .5));
      const u = Math.min(smooth(seg(docked, .4, 1)), 1 - ck, railK), len = top.distanceTo(bot);
      this.rails.visible = this.cap.visible = this.doorGlow.visible = this.doorSill.visible = atDock;
      this.rails.position.copy(top).y -= .08; this.rails.lookAt(bot.x, bot.y - .08, bot.z); this.rails.scale.z = Math.max(.01, len * railK);
      this.cap.position.lerpVectors(top, bot, u);
      this.riders.visible = dep ? p > .385 && p < .56 : p > .6 && p < .768;
      const sealed = smooth(seg(u, .9, 1)); this.seal.visible = this.sealL.visible = atDock && sealed > .02;
      this.seal.position.set(X, .95 + this.cap.position.y - .3, 10.1 + .08); this.seal.scale.z = this.sealL.scale.z = .25 * sealed + .01; this.sealL.position.set(X, 1.72 + this.cap.position.y - .3, 10.18);
      this.doorGlow.position.set(X, sill + 1.12, this.doorZ + .07); this.doorSill.position.set(X, sill - .05, this.doorZ + .5);
      this.dockRingM.opacity = podMoving ? .35 + .35 * Math.sin(this.t * 5) : atDock ? .9 : .5;
    }
    this.cass.position.set(lerp(X - (dep ? 2.9 : -2.9), X - (dep ? 9 : -9), ck), lerp(.75, 2.2, ck), lerp(11.2, this.doorZ + .6, ck)); this.cass.visible = atDock && ck > .03 && ck < .97;
    // camera: always on the vehicle the travellers are in. Departure: with the pod while they ride in it, on the door while
    // they go up in the lift, then the aircraft from the moment they are aboard (the empty pod drives off in the background).
    // Arrival: with the aircraft until they are down in the pod (the empty pod pulls up in view), then with the pod.
    const inPod = dep ? p < .385 : p > .768;
    const a = this.t * .08, pp = P.position, fwd = V3(0, 0, -1).applyQuaternion(P.quaternion);
    // The ground view eases after the pod or the door. The aircraft view rides with the aircraft, so it cannot lag or snap.
    let want, look;
    if (podMoving && inPod) { want = V3(pp.x - fwd.x * 9 + 2, pp.y + 3.2, pp.z - fwd.z * 9 + 7.5); look = V3(pp.x + fwd.x * 3, pp.y + 1, pp.z + fwd.z * 3); }
    else { want = V3(X - (dep ? 15 : -15) + 3 * Math.sin(a), 5.2, 33); look = V3(X - (dep ? 2 : -2), 3, 4); }
    const k = dep ? seg(p, .7, 1) : 0, side = dep ? -70 - 40 * k : lerp(-95, 40, smooth(seg(p, .2, .4)));
    const wantA = V3(pose.x + side, 13 + pose.y * (dep ? .7 : .5), pose.z + (dep ? 96 + 30 * k : 112)), lookA = V3(pose.x + (dep ? 14 : 6), pose.y + 6, pose.z);
    const air = dep ? p >= .56 : p < .6;
    if (!this.camInit) { this.camG = want.clone(); this.lookG = look.clone(); this.camW = air ? 1 : 0; this.camInit = true; }
    this.camG.lerp(want, 1 - Math.exp(-dt * 2.4)); this.lookG.lerp(look, 1 - Math.exp(-dt * 3.2)); this.camW = lerp(this.camW, air ? 1 : 0, 1 - Math.exp(-dt * 1.6));
    const w = smooth(this.camW); this.camera.position.lerpVectors(this.camG, wantA, w); this.lookS = this.lookG.clone().lerp(lookA, w);
    this.camera.lookAt(this.lookS); this.sky.follow(this.camera); this.stub.userData.update(dt, this.t);
    this.sign.visible = !podMoving || p > .3;
    { const u = (this.t * .012 + .2) % 1; this.far.position.set(-5200 + u * 10400, 500 + u * 1900, -3400); this.far.rotation.z = .16; this.farL.visible = Math.sin(this.t * 6) > .3; if (this.sock) this.sock.rotation.y = Math.sin(this.t * .8) * .25; }
    this.sunL.position.set(this.lookS.x - 150, 300, 160); this.sunL.target.position.set(this.lookS.x, 0, this.lookS.z);
    this.st = { phase, speed: pose.speed, pose, moving: podMoving, inPod };
  }
  /** the vehicle the travellers are in: the free camera orbits it, and the instruments read it */
  focus() { return this.st && this.st.inPod ? this.pod : this.vehicle; }
  telemetry() { const s = this.st || {}; return { phase: s.phase || '', who: s.inPod ? 'pod' : 'aircraft', speed: s.inPod ? (s.moving ? 30 : 0) : s.speed || 0, alt: !s.inPod && s.pose ? s.pose.y : 0 }; }
  // test hook: is the pod touching anything right now? (the aircraft on the ground, the parked pods, the pods on the road)
  overlaps(p) { this.update(0, p); return this.touching(); }
  touching() {
    if (!this.st || !this.st.pose) return [];
    const out = [], P = this.pod.position, V = this.vehicle, pose = this.st.pose, f = V3(1, 0, 0).applyAxisAngle(V3(0, 1, 0), pose.yaw), h = V.userData.len / 2;
    const t = clamp((P.x - pose.x) * f.x + (P.z - pose.z) * f.z, -h, h), d = Math.hypot(P.x - (pose.x + f.x * t), P.z - (pose.z + f.z * t));
    if (this.pod.visible && pose.y < 3 && d < 6.8 + 1.1) out.push(`pod and aircraft body only ${d.toFixed(1)} m apart`);
    out.push(...touchingPods(this.pod, [this.bay, this.stub.userData.fleet]));
    return out;
  }
}
