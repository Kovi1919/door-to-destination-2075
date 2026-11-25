// HOME AND AIR MODE. The trip starts at the door of a village house: the pod waits on the drive, then rolls in road
// mode to the garden pad (a clear 30 m circle). Four arms rise from the roof rails with eight small open rotors, the Hive clears the take-off, and the pod
// lifts straight up to 150 m, moves into the Hive's air layers (local 300-600 m for hops under 50 km, regional
// 600-1,500 m for 50-250 km), cruises at 250 km/h and comes straight down on the pad of a high-speed road port, beside
// the on-ramp it will drive up next. Heights are true; the cruise distance is compressed on screen.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, smooth, seg, mulberry32, makeCanvas, canvasTex, textSprite, KMH, addClouds, addPeople, makeWalkers, asset, leafMat, addRobots, holo } from './util.js';
import { makePod } from './pod.js';
import { makeSky, Fleet, HWY, highwayStub, touchingPods } from './scenery.js';

export const LAYERS = [
  { name: 'Lift column', lo: 0, hi: 150, use: 'vertical take-off and landing only', col: 0x38d6ff },
  { name: 'Quiet gap', lo: 150, hi: 300, use: 'kept empty over homes', col: 0x7a8ca0 },
  { name: 'Local', lo: 300, hi: 600, use: 'hops under 50 km', col: 0x5be3b0 },
  { name: 'Regional', lo: 600, hi: 1500, use: 'flights of 50–250 km', col: 0x38d6ff },
  { name: 'Priority', lo: 1500, hi: 3000, use: 'medical and rescue', col: 0xff6b5b },
  { name: 'Airliners', lo: 3000, hi: 4200, use: 'pods never enter', col: 0xffc93c },
];
const RUN = 3200;   // metres of ground the cruise covers on screen (distance is compressed; heights are true)
const DRIVE = [[-37, -6.2], [-30, -6.2], [-20, -5.2], [-9, -2.2], [0, 0]];   // from the door to the centre of the pad

export class AirScene {
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 1, .5, 40000);
    this._build();
  }
  _build() {
    const S = this.scene, r = mulberry32(77), env = this.ctx.env;
    S.background = new THREE.Color(0x9ec3e6); S.fog = new THREE.Fog(0xb9d3ea, 3000, 26000);
    this.sky = makeSky(S, 30000, V3(-.4, .55, .7));
    this.hemi = new THREE.HemisphereLight(0xe2f0ff, 0x4d5a3a, 1.15); S.add(this.hemi);
    this.sunL = new THREE.DirectionalLight(0xfff1dc, 2.3); this.sunL.castShadow = true;
    Object.assign(this.sunL.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 2000 }); this.sunL.shadow.mapSize.set(2048, 2048);
    S.add(this.sunL); S.add(this.sunL.target);
    // patchwork fields
    const fields = canvasTex(makeCanvas(1024, 1024, (x, w, h) => {
      const cols = ['#7f9a5a', '#9aa865', '#b8b071', '#6f8c4f', '#a7b67a', '#8aa15c', '#c4b77d'];
      for (let i = 0; i < 260; i++) { x.fillStyle = cols[Math.floor(r() * cols.length)]; x.fillRect(r() * w, r() * h, 40 + r() * 160, 30 + r() * 120); }
      x.strokeStyle = 'rgba(70,60,50,.35)'; x.lineWidth = 2; for (let i = 0; i < 40; i++) { x.beginPath(); x.moveTo(r() * w, 0); x.lineTo(r() * w, h); x.stroke(); }
      x.strokeStyle = '#8f8a80'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, h * .52); x.bezierCurveTo(w * .3, h * .45, w * .6, h * .62, w, h * .5); x.stroke();
      for (let i = 0; i < 30; i++) { x.fillStyle = 'rgba(40,70,35,.8)'; x.beginPath(); x.arc(r() * w, r() * h, 10 + r() * 40, 0, 7); x.fill(); }
    }));
    fields.wrapS = fields.wrapT = THREE.RepeatWrapping; fields.repeat.set(30, 30);
    const ground = mesh(new THREE.PlaneGeometry(60000, 60000), std(0xffffff, 1, 0, { map: fields }), RUN / 2, 0, 0, S, false, true); ground.rotation.x = -Math.PI / 2;
    // the garden pad at home (the pad at the far end belongs to the high-speed road port, below)
    const padTex = canvasTex(makeCanvas(512, 512, (x) => {
      x.fillStyle = '#5d6670'; x.beginPath(); x.arc(256, 256, 250, 0, 7); x.fill();
      x.strokeStyle = '#f4f4ee'; x.lineWidth = 14; x.beginPath(); x.arc(256, 256, 228, 0, 7); x.stroke();
      x.strokeStyle = '#38d6ff'; x.lineWidth = 8; x.setLineDash([30, 20]); x.beginPath(); x.arc(256, 256, 200, 0, 7); x.stroke(); x.setLineDash([]);
      x.fillStyle = '#f4f4ee'; x.font = '600 120px Bahnschrift, Segoe UI, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('X', 256, 262);
    }));
    const pad = mesh(new THREE.CircleGeometry(15, 64), std(0xffffff, .8, 0, { map: padTex }), 0, .05, 0, S, false, true); pad.rotation.x = -Math.PI / 2;
    { const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.22, 8, 6), basic(0x7fd4ff), 24), m4 = new THREE.Matrix4(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; m4.makeTranslation(Math.cos(a) * 14.4, .2, Math.sin(a) * 14.4); lights.setMatrixAt(i, m4); } S.add(lights); }
    this._home(env);
    // the high-speed road port where the hop ends: its pad, the on-ramp and the highway with its traffic
    this.stub = highwayStub(env, { x0: -1700, x1: 2300, ramp: 'on', pods: 64, pad: true });
    this.stub.position.set(RUN - (HWY.RAMP0 - 70), 0, -HWY.ZPAD); S.add(this.stub);
    // villages: houses with pitched roofs, kept off the pads and the highway
    const houseG = new THREE.BoxGeometry(1, 1, 1), roofG = new THREE.ConeGeometry(.75, .6, 4); roofG.rotateY(Math.PI / 4);
    const N = 900, walls = new THREE.InstancedMesh(houseG, std(0xece4d4, .85), N), roofs = new THREE.InstancedMesh(roofG, std(0x9a4f3c, .8), N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const clear = (x, z) => Math.hypot(x + 18, z + 6) < 75 || (Math.abs(x - RUN) < 700 && z > -75 && z < 45);
    let k = 0;
    for (const cx of [-150, 300, 1400, 2600, 3900, 5200, 6600, 7300, 9000]) for (let i = 0; i < 100 && k < N; i++) {
      const x = cx + (r() - .5) * 420, z = (r() - .5) * 420; if (clear(x, z)) continue;
      const w = 8 + r() * 6, d = 9 + r() * 6, h = 5 + r() * 3; e.set(0, r() * Math.PI, 0); q.setFromEuler(e);
      m4.compose(V3(x, h / 2, z), q, V3(w, h, d)); walls.setMatrixAt(k, m4);
      m4.compose(V3(x, h + 1.6, z), q, V3(w * .95, 5.4, d * .95)); roofs.setMatrixAt(k, m4); k++;
    }
    walls.count = roofs.count = k; walls.castShadow = roofs.castShadow = true; S.add(walls, roofs);
    const treeG = asset('crown0'), trees = new THREE.InstancedMesh(treeG, leafMat(0x4c7040), 1600), trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.3, .45, 1, 6), std(0x5a4636, .9), 1600);
    q.identity();
    for (let i = 0; i < 1600; i++) {
      const x = -2000 + r() * 11000, z = (r() - .5) * 3000;
      if (clear(x, z) || Math.hypot(x, z) < 40) { trees.setMatrixAt(i, m4.makeScale(0, 0, 0)); trunks.setMatrixAt(i, m4); continue; }
      const s = 4 + r() * 5; m4.compose(V3(x, s * 1.5, z), q, V3(s, s * 1.3, s)); trees.setMatrixAt(i, m4); m4.compose(V3(x, s * .45, z), q, V3(1, s * .9, 1)); trunks.setMatrixAt(i, m4);
    }
    trees.castShadow = true; S.add(trees, trunks);
    this.clouds = addClouds(S, 26, RUN / 2, 9000, 5000, 1700, 2600, 900, 6); addClouds(S, 10, RUN / 2, 7000, 3000, 700, 900, 420, 8);
    // the air layers: soft slabs with bright edges
    this.layerG = new THREE.Group(); S.add(this.layerG);
    for (const L of LAYERS) for (const y of [L.lo, L.hi]) {
      if (y === 0) continue;
      const pl = mesh(new THREE.PlaneGeometry(12000, 3000), basic(L.col, { transparent: true, opacity: .05, depthWrite: false, side: THREE.DoubleSide }), RUN / 2, y, 0, this.layerG); pl.rotation.x = -Math.PI / 2;
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(12000, 3000)), new THREE.LineBasicMaterial({ color: L.col, transparent: true, opacity: .5 }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(RUN / 2, y, 0); this.layerG.add(edge);
    }
    // the lift column above each pad
    for (const x of [0, RUN]) {
      mesh(new THREE.CylinderGeometry(15, 15, 150, 48, 1, true), basic(0x38d6ff, { transparent: true, opacity: .06, depthWrite: false, side: THREE.DoubleSide }), x, 75, 0, S);
      const ring = mesh(new THREE.TorusGeometry(15, .25, 6, 64), basic(0x38d6ff, { transparent: true, opacity: .7 }), x, 150, 0, S); ring.rotation.x = Math.PI / 2;
    }
    // other pods in their layers (direction sub-levels), drawn as one fleet
    this.fleet = new Fleet(env, 24, { seed: 31, air: true }); S.add(this.fleet.group);
    this.traffic = []; for (let i = 0; i < 24; i++) { const dir = i % 4 < 2 ? 1 : -1; this.traffic.push({ x: r() * (RUN + 6000) - 3000, y: (i % 2 ? 450 : 1000 + (i % 4) * 100) + (dir > 0 ? 0 : 50), z: (i % 2 ? 1 : -1) * (i < 8 ? 60 + i * 26 : 300 + ((i * 17) % 24) * 30), dir, v: KMH(230 + r() * 20) }); }
    this.pod = makePod({ model: 'five', env, detail: 'high', shadow: true }); S.add(this.pod);
    // layer boundaries, labelled right beside the pod's path so they read at pod scale
    this.bounds = [[150, 'Top of the lift column · 150 m', 'quiet gap above: kept empty over homes'], [300, 'Local layer starts · 300 m', 'hops under 50 km'], [600, 'Regional layer starts · 600 m', 'flights of 50–250 km'], [1500, 'Priority layer starts · 1,500 m', 'medical and rescue only']].map(([y, a, b]) => {
      const sp = textSprite([a, b], { size: 1.5, accent: '#38d6ff', w: 760 }); sp.position.set(0, y + 1.2, -6); S.add(sp);
      const ring = mesh(new THREE.RingGeometry(9, 9.25, 64), basic(0x38d6ff, { transparent: true, opacity: .8, side: THREE.DoubleSide }), 0, y, 0, S); ring.rotation.x = -Math.PI / 2;
      return { y, sp, ring };
    });
    this.path = new THREE.CatmullRomCurve3(DRIVE.map(([x, z]) => V3(x, 0, z)), false, 'centripetal');
  }
  // the house, its garden and the lane: where the trip begins
  _home(env) {
    const S = this.scene, r = mulberry32(12), H = new THREE.Group(); S.add(H);
    const wall = std(0xf3eee4, .85), roofM = std(0x8a4a38, .8), wood = std(0x7a5a3c, .9), stone = std(0xb9b3a6, .9), glass = std(0x7fa6c4, .1, .6, { envMap: env });
    const hx = -40, hz = -17;                                                          // the house: two wings and a porch, the door on the south (+z) side
    box(15, 5.4, 9, wall, hx, 2.7, hz, H, true, true); const rf = mesh(new THREE.CylinderGeometry(.01, 6.6, 3.4, 4, 1), roofM, hx, 7.1, hz, H, true); rf.rotation.y = Math.PI / 4; rf.scale.set(1.62, 1, .98);
    box(7, 4.4, 7, wall, hx + 10, 2.2, hz - 1, H, true, true); const rf2 = mesh(new THREE.CylinderGeometry(.01, 5, 2.6, 4, 1), roofM, hx + 10, 5.7, hz - 1, H, true); rf2.rotation.y = Math.PI / 4;
    box(1.3, 2.3, .14, std(0x2c5a4a, .5, .2), hx - 1, 1.15, hz + 4.56, H); box(4.4, .14, 2.4, wood, hx - 1, 2.75, hz + 5.6, H, true); for (const sx of [-2, 2]) box(.16, 2.7, .16, wood, hx - 1 + sx, 1.35, hz + 6.7, H);
    box(.9, .06, .5, basic(0xffd89a), hx - 1, 2.62, hz + 4.7, H);
    for (const [x, w] of [[-5.5, 2.2], [3.5, 2.2]]) { box(w, 1.5, .1, glass, hx + x, 2.9, hz + 4.56, H); box(w + .3, .12, .3, wood, hx + x, 2.05, hz + 4.6, H); box(w * .9, .3, .35, std(0xc24a5a, .8), hx + x, 2.25, hz + 4.75, H); }
    box(1.1, 1.8, 1.1, std(0x8d5a44, .9), hx + 4, 8.2, hz - 1, H, true);                // chimney
    box(5.5, .08, 3.2, std(0x1e3550, .25, .7, { envMap: env }), hx - 2, 6.9, hz + 2.4, H).rotation.x = .5;   // solar roof
    // paving: the path from the door to the drive, the drive to the pad, and the lane
    const pave = std(0xcfc8b8, .9), road = std(0x3a3e44, .92);
    box(2.2, .06, 6.5, pave, hx - 1, .04, hz + 8, H, false, true);
    const d = new THREE.CatmullRomCurve3([[-46, -6.2], ...DRIVE].map(([x, z]) => V3(x, 0, z)), false, 'centripetal'), pts = d.getSpacedPoints(60);
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = a.distanceTo(b) + .25, m = box(L, .06, 4.2, pave, (a.x + b.x) / 2, .035, (a.z + b.z) / 2, H, false, true); m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); }
    box(9, .05, 220, road, -56, .03, 20, H, false, true); for (let z = -85; z < 125; z += 8) box(.14, .012, 3.4, basic(0xf4f4ee), -56, .06, z, H);
    box(8, .06, 4.4, pave, -49, .035, -6.2, H, false, true);
    // garden: lawn, hedge, fence, beds, fruit trees, a bench, a kerb dock for the pod, the neighbours
    const lawn = mesh(new THREE.CircleGeometry(62, 48), std(0x6fa152, 1), -18, .02, -4, H, false, true); lawn.rotation.x = -Math.PI / 2;
    const hedgeM = std(0x3f6a3a, .95), hed = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hedgeM, 80), post = new THREE.InstancedMesh(new THREE.BoxGeometry(.12, 1.1, .12), wood, 120), rail = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .08, .06), wood, 120), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let k = 0, pk = 0;
    for (let i = 0; i < 80; i++) { const a = i / 80 * Math.PI * 2, x = -18 + Math.cos(a) * 58, z = -4 + Math.sin(a) * 58; if (x < -49 && Math.abs(z + 6.2) < 6) continue; e.set(0, -a + Math.PI / 2, 0); q.setFromEuler(e); m4.compose(V3(x, .7, z), q, V3(4.7, 1.4, 1.1)); hed.setMatrixAt(k++, m4); }
    hed.count = k; hed.castShadow = true; H.add(hed);
    for (let i = 0; i < 60; i++) { const z = -70 + i * 3; if (Math.abs(z + 6.2) < 4) continue; m4.makeTranslation(-50.5, .55, z); post.setMatrixAt(pk, m4); e.set(0, Math.PI / 2, 0); q.setFromEuler(e); m4.compose(V3(-50.5, .8, z + 1.5), q, V3(3, 1, 1)); rail.setMatrixAt(pk, m4); pk++; }
    post.count = rail.count = pk; H.add(post, rail);
    const bed = new THREE.InstancedMesh(new THREE.SphereGeometry(.28, 6, 5), new THREE.MeshStandardMaterial({ roughness: .8 }), 260), c = new THREE.Color();
    for (let i = 0; i < 260; i++) { const g = i % 4, bx = [hx - 6, hx + 4, -27, -12][g], bz = [hz + 6.2, hz + 6.2, -13, -16][g]; m4.makeTranslation(bx + (r() - .5) * 4.5, .28 + r() * .2, bz + (r() - .5) * 1.4); bed.setMatrixAt(i, m4); bed.setColorAt(i, c.setHSL([.95, .13, .0, .78][Math.floor(r() * 4)], .7, .62)); }
    H.add(bed);
    const crown = asset('crown1'), fruit = new THREE.InstancedMesh(crown, leafMat(0x4f8a45), 14), ftr = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .22, 1, 6), wood, 14);
    for (let i = 0; i < 14; i++) { const a = 2.2 + i * .33, rr = 34 + (i % 3) * 7, x = -18 + Math.cos(a) * rr, z = -4 + Math.sin(a) * rr, s = 2.2 + r(); m4.compose(V3(x, 2.4 + s, z), q.identity(), V3(s, s, s)); fruit.setMatrixAt(i, m4); m4.compose(V3(x, 1.3, z), q, V3(1, 2.6, 1)); ftr.setMatrixAt(i, m4); }
    fruit.castShadow = true; H.add(fruit, ftr);
    box(2.2, .1, .55, wood, -24, .5, -15, H); box(2.2, .5, .08, wood, -24, .8, -15.25, H); for (const sx of [-.9, .9]) box(.1, .5, .5, wood, -24 + sx, .25, -15, H);
    box(.5, 1, .3, std(0x2a3038, .4, .5), -33.6, .5, -8.7, H); box(.3, .08, .05, basic(0x6be39a), -33.6, .85, -8.54, H); box(5.8, .02, .1, basic(0x2f6fa8), -37, .07, -8.5, H);   // kerb dock (charging; the pod also feeds the house)
    for (const [x, z, ry] of [[-78, -30, .1], [-80, 22, -.2], [-76, 70, .05], [-40, 78, 1.2], [-74, -84, .3]]) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; box(12, 5, 8.5, wall, 0, 2.5, 0, g, true, true); const nr = mesh(new THREE.CylinderGeometry(.01, 6, 3.2, 4, 1), std(0x9a4f3c, .8), 0, 6.6, 0, g, true); nr.rotation.y = Math.PI / 4; nr.scale.set(1.45, 1, 1); H.add(g); }
    box(4, 14, 4, wall, -92, 7, 110, H, true); mesh(new THREE.ConeGeometry(3.4, 8, 4), roofM, -92, 18, 110, H, true).rotation.y = Math.PI / 4; box(12, 7, 22, wall, -92, 3.5, 124, H, true);   // the village church
    this.family = addPeople(H, [[hx - 4.6, .06, hz + 6.4], [hx - 5.6, .06, hz + 7.1]], 4);                              // two stay at home and wave
    { // birds over the village
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .35, -.9, .12, -.25, 0, 0, -.05, 0, 0, .35, 0, 0, -.05, .9, .12, -.25], 3)); bg.computeVertexNormals();
      this.birds = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0x2a2f36, side: THREE.DoubleSide }), 16); this.birds.frustumCulled = false; S.add(this.birds); this._bm = new THREE.Matrix4(); this._bq = new THREE.Quaternion();
      const pond = mesh(new THREE.CircleGeometry(11, 28), std(0x4f8fb5, .15, .3, { envMap: env }), hx + 34, .05, hz - 30, H); pond.rotation.x = -Math.PI / 2; pond.scale.set(1.5, 1, 1);
      const reeds = new THREE.InstancedMesh(new THREE.ConeGeometry(.25, 2.2, 5), std(0x5a7a3c, .9), 30), m4 = new THREE.Matrix4(); for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283 + r() * .3; m4.makeTranslation(hx + 34 + Math.cos(a) * 17.5, 1.1, hz - 30 + Math.sin(a) * 11.8); reeds.setMatrixAt(i, m4); } H.add(reeds); }
    addRobots(H, [[hx + 3.2, .06, hz + 6.6, 2.4]]); box(1.3, .7, .9, std(0x39434d, .5, .4), hx + 4.4, .45, hz + 6.9, H, true); box(1.2, .05, .02, basic(0xffb65c), hx + 4.4, .72, hz + 7.36, H);   // the house robot brings out the luggage cassette
    { const hp = holo(['PAD CLEAR', '30 m circle · Hive slot held'], { size: 2.4 }); hp.position.set(0, 7.5, -6); S.add(hp); this.padHolo = hp; }
    this.walk = makeWalkers(H, 3, 9); this.doorAt = [hx + .6, hz + 5.4];                                                 // the travellers
    const sign = textSprite(['Home', 'Őrség village · the pod is at the door'], { size: 1.7, accent: '#7fe0a0', w: 820 }); sign.position.set(hx - 1, 10.6, hz + 2); H.add(sign); this.homeSign = sign; this.homeSignG = H; this.homeSignAt = sign.position.clone();
  }
  // info.flip: the hop runs the other way, from the road port to the village (the end of a trip)
  enter(leg, info = {}) {
    this.leg = leg; this.km = Math.max(leg.km || 30, 1); this.flip = !!info.flip;
    { const lines = info.arriving ? ['Destination', info.name || ''] : [info.name || 'Home', 'the pod is at the door']; this.homeSignG.remove(this.homeSign); this.homeSign.material.map.dispose(); this.homeSign = textSprite(lines, { size: 1.7, accent: '#7fe0a0', w: 820 }); this.homeSign.position.copy(this.homeSignAt); this.homeSignG.add(this.homeSign); }
    this.cruiseAlt = this.km < 50 ? 450 : 1000;          // middle of the local / regional layer
    this.layerName = this.km < 50 ? 'Local layer 300–600 m' : 'Regional layer 600–1,500 m';
    this.t = 0; this.camInit = false;
  }
  setDaylight(day) { const k = clamp(day, 0, 1); this.sky.set(k); this.hemi.intensity = lerp(.6, 1.15, k); this.sunL.intensity = lerp(.35, 2.3, k); }
  // pod state for leg progress p in [0,1]
  state(p) {
    const A = this.cruiseAlt;
    // roof rotors: about 9 s to deploy and 10 s to stow in real time, shown here in about 4 s and 3 s
    const fans = p < .17 ? seg(p, .012, .165) : p > .89 ? 1 - seg(p, .895, .995) : 1;
    const up = smooth(seg(p, .17, .28)) * 150, climb = smooth(seg(p, .28, .41)), desc = smooth(seg(p, .70, .82)), land = smooth(seg(p, .82, .89));
    const y = p < .28 ? up : p < .70 ? 150 + (A - 150) * climb : p < .82 ? A + (150 - A) * desc : 150 * (1 - land);
    const xs = smooth(seg(p, .29, .81)), x = this.flip ? RUN * (1 - xs) : RUN * xs;
    const speed = p < .29 || p > .81 ? (p > .17 && p < .28 ? 4.5 * 3.6 : p > .82 && p < .89 ? 3 * 3.6 : 0) : 250 * Math.min(smooth(seg(p, .29, .39)), smooth(seg(.81 - p, 0, .1)));
    const tilt = (p > .28 && p < .81) ? Math.min(smooth(seg(p, .285, .37)), smooth(seg(.81 - p, 0, .08))) : 0;
    let phase = p < .04 ? 'Hive clearance in under 10 s' : p < .07 ? 'Roof rail doors open' : p < .13 ? 'Four arms rise from the roof rails into an X' : 'Blades swing out · eight rotors spin up';
    if (p >= .17) phase = 'Vertical lift in the clear 30 m circle'; if (p >= .28) phase = 'Transition · rotors tilt 11° forward';
    if (p >= .41) phase = 'Cruise · ' + this.layerName; if (p >= .70) phase = this.flip ? 'Descent to 150 m over the village' : 'Descent to 150 m over the road port'; if (p >= .82) phase = this.flip ? 'Vertical landing on the garden pad' : 'Vertical landing on the port pad, beside the on-ramp';
    if (p >= .895) phase = p < .93 ? 'Rotors stop · blades fold along the arms' : p < .98 ? 'Arms fold back into the roof rails' : 'Rail doors shut · road mode';
    return { x, y, fans, tilt, speed, phase };
  }
  // doorP runs 0..1 while the pod is still at home: waiting at the door, then rolling to the pad
  update(dt, p, doorP = 1, arriving = false) {
    this.t += dt;
    const atHome = doorP < 1, P = this.pod; let st;
    if (atHome) {
      const u = smooth(seg(doorP, .45, 1)), a = this.path.getPointAt(u), b = this.path.getPointAt(Math.min(1, u + .01));
      const head = -Math.PI / 2 - Math.atan2(b.z - a.z, b.x - a.x) + (arriving ? Math.PI : 0);
      P.position.set(a.x, .02, a.z); P.rotation.set(0, u > .99 ? (arriving === !this.flip ? Math.PI / 2 : -Math.PI / 2) : head, 0);
      P.userData.setFans(0); P.userData.setTilt(0);
      // the travellers: out of the front door and into the pod before it moves; at the end of a trip, out of the pod and in at the door
      for (let i = 0; i < 3; i++) {
        const w = arriving ? smooth(seg(.45 - doorP, .004 + i * .006, .034 + i * .006)) : 1 - smooth(seg(doorP, .03 + i * .05, .3 + i * .05));   // 1 at the house door, 0 at the pod
        const show = arriving ? doorP < .45 && w < .999 : w > .001, dx = this.doorAt[0] + (i - 1) * .7, dz = this.doorAt[1], px = P.position.x + (i - 1) * 1.1, pz = P.position.z + Math.sign(dz - P.position.z) * 1.5;
        if (show) this.walk.put(i, lerp(px, dx, w), .06, lerp(pz, dz, w), this.t); else this.walk.hide(i);
      }
      this.walk.commit();
      st = { x: a.x, y: 0, speed: u > 0 && u < 1 ? 9 * Math.sin(Math.PI * u) + 1 : 0, phase: arriving ? (doorP < .45 ? 'At the door · you have arrived · out of the pod and home' : 'Road mode · up the drive to the door') : doorP < .38 ? 'At the door · everyone aboard, bags in the cassette' : doorP < .45 ? 'Doors shut' : 'Road mode · down the drive to the garden pad', home: true };
    } else {
      st = this.state(p); P.position.set(st.x, st.y + .02, 0); P.rotation.set(0, this.flip ? Math.PI / 2 : -Math.PI / 2, st.tilt * .1);
      P.userData.setFans(st.fans); P.userData.setTilt(st.tilt); P.userData.spin(dt, 46);
    }
    this.st = st;
    for (let i = 0; i < 16; i++) { const a = this.t * .22 + i * .35, rad = 70 + (i % 4) * 9, flap = Math.sin(this.t * 9 + i) * .5; this._bq.setFromAxisAngle(V3(0, 1, 0), -a + Math.PI); this._bm.compose(V3(-40 + Math.cos(a) * rad + (i % 3) * 4, 46 + (i % 5) * 2.2 + Math.sin(a * 2) * 5, -20 + Math.sin(a) * rad * .7), this._bq, V3(1.5, 1 + flap * 3, 1.5)); this.birds.setMatrixAt(i, this._bm); } this.birds.instanceMatrix.needsUpdate = true;
    const F = this.fleet; this.traffic.forEach((T, i) => { T.x += T.dir * T.v * dt * 4; if (T.x > RUN + 3000) T.x = -3000; if (T.x < -3000) T.x = RUN + 3000; F.put(i, T.x, T.y, T.z, T.dir > 0 ? -Math.PI / 2 : Math.PI / 2); }); F.commit();
    this.stub.userData.update(dt, this.t);
    // cameras stay close to the pod: at the door, round the pad, climbing, in the cruise and coming down on the port pad
    const px = P.position.x, py = P.position.y, pz = P.position.z;
    let want, look;
    if (atHome) { const c = doorP < .45 ? V3(px + 7.5 + Math.sin(this.t * .2) * 1.2, 2.3, pz + 7.2) : V3(px + 9, 3.2, pz + 8); want = c; look = V3(px - 1.2, 1.0, pz - 1.6); }
    else if (p < .22) { const a = this.t * .22 + 2.2; want = V3(px - 7.6 * Math.cos(a), 4.6 + py * .95, 6.4 * Math.sin(a) + 7); look = V3(px, py + 1.5, 0); }
    else if ((p > .22 && p < .43) || (p > .68 && p < .82)) { want = V3(px + 6, py + 6.5, 14); look = V3(px, py + .9, 0); }
    else if (p < .82) { want = V3(px + 9.4 * Math.sin(this.t * .25 - .9), py + 3.4, 8.2); look = V3(px + .4, py + .5, 0); }
    else { want = V3(px - 8.5, py + 5, 9.5); look = V3(px + 1, py + 1.3, -2); }
    // the camera rides with the pod (offsets are smoothed, not positions), so speed never drags it behind
    const pod = V3(px, py, pz), wOff = want.sub(pod), lOff = look.sub(pod);
    if (!this.camInit) { this.camOff = wOff.clone(); this.lookOff = lOff.clone(); this.camInit = true; }
    this.camOff.lerp(wOff, 1 - Math.exp(-dt * 1.8)); this.lookOff.lerp(lOff, 1 - Math.exp(-dt * 2.6));
    this.camera.position.copy(pod).add(this.camOff); this.camera.lookAt(pod.clone().add(this.lookOff)); this.sky.follow(this.camera);
    for (const B of this.bounds) { const near = !atHome && Math.abs(py - B.y) < 45; B.sp.visible = B.ring.visible = near; B.sp.position.x = px + 1.5; B.ring.position.x = px; }
    this.homeSign.visible = atHome;
    this.sunL.position.set(px - 200, py + 400, pz + 120); this.sunL.target.position.set(px, py, pz);
  }
  // test hook: pods that overlap right now (our pod, the other pods in the air, the pods on the high-speed road)
  touching() { return touchingPods(this.pod, [this.fleet, this.stub.userData.fleet]); }
  telemetry() { const s = this.st || {}; return s.home ? { speed: s.speed, phase: s.phase } : { speed: s.speed || 0, alt: s.y || 0, phase: s.phase, cruiseAlt: this.cruiseAlt, layer: this.layerName }; }
}
