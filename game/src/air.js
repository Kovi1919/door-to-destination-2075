// THE DOOR AND AIR MODE. The trip starts at the door of a house in a small town: the pod waits on the drive, then rolls in road
// mode to the garden pad (a clear 30 m circle). Four arms rise from the roof rails with eight small open rotors, the Hive clears the take-off, and the pod
// lifts straight up to 150 m, moves into the Hive's air layers (local 300-600 m for hops under 50 km, regional
// 600-1,500 m for 50-250 km), cruises at 250 km/h and comes straight down on the pad of a high-speed road port, beside
// the on-ramp it will drive up next. Heights are true; the cruise distance is compressed on screen.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, smooth, seg, mulberry32, makeCanvas, canvasTex, textSprite, KMH, addClouds, addPeople, makeWalkers, asset, leafMat, addRobots, holo, spring } from './util.js';
import { makePod, podMaterials } from './pod.js';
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
    { // rotor downwash: a ring of stirred-up dust and air spreads on the ground under the pod while the rotors turn near it
      const tex = canvasTex(makeCanvas(256, 256, (x) => {
        const g = x.createRadialGradient(128, 128, 26, 128, 128, 128); g.addColorStop(0, 'rgba(232,238,242,0)'); g.addColorStop(.42, 'rgba(226,233,239,.5)'); g.addColorStop(.7, 'rgba(212,221,229,.22)'); g.addColorStop(1, 'rgba(200,210,220,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
        x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 3; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; x.beginPath(); x.moveTo(128 + Math.cos(a) * 58, 128 + Math.sin(a) * 58); x.lineTo(128 + Math.cos(a + .28) * 122, 128 + Math.sin(a + .28) * 122); x.stroke(); }
      }));
      this.wash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })); this.wash.rotation.x = -Math.PI / 2; this.wash.renderOrder = 3; this.wash.visible = false; S.add(this.wash);
    }
    // layer boundaries, labelled right beside the pod's path so they read at pod scale
    this.bounds = [[150, 'Top of the lift column · 150 m', 'quiet gap above: kept empty over homes'], [300, 'Local layer starts · 300 m', 'hops under 50 km'], [600, 'Regional layer starts · 600 m', 'flights of 50–250 km'], [1500, 'Priority layer starts · 1,500 m', 'medical and rescue only']].map(([y, a, b]) => {
      const sp = textSprite([a, b], { size: 1.5, accent: '#38d6ff', w: 760 }); sp.position.set(0, y + 1.2, -6); S.add(sp);
      const ring = mesh(new THREE.RingGeometry(9, 9.25, 64), basic(0x38d6ff, { transparent: true, opacity: .8, side: THREE.DoubleSide }), 0, y, 0, S); ring.rotation.x = -Math.PI / 2;
      return { y, sp, ring };
    });
    this.path = new THREE.CatmullRomCurve3(DRIVE.map(([x, z]) => V3(x, 0, z)), false, 'centripetal');
    this._emergency(env);
  }
  // ---- emergencies: the patient, the implant's alarm, an AED drone, a stretcher, and a hospital at the far pad
  _emergency(env) {
    const S = this.scene, E = this.E = { g: new THREE.Group() }; S.add(E.g); E.g.visible = false;
    const fig = (col, scale = 1) => {                                                     // a person whose origin is at the feet
      const g = new THREE.Group(), b = new THREE.Mesh(asset('person0'), new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true, color: col })), h = new THREE.Mesh(asset('head'), new THREE.MeshStandardMaterial({ color: 0xe6c3a0, roughness: .7 }));
      b.position.y = .85; h.position.y = 1.68; g.add(b, h); g.scale.setScalar(scale); b.castShadow = true; g.userData.b = b; g.userData.d = 0; return g;
    };
    E.poses = ['walkA', 'person0', 'walkB', 'person0'].map((k) => asset(k));
    E.patient = fig(0x8c5a8c); E.g.add(E.patient); E.patientAt = V3(-33.5, 0, -1.4);   // on the lawn, south of the drive
    // the implant's alarm: a red pulse on the ground and a sign over the patient
    E.pulse = mesh(new THREE.RingGeometry(.6, 1, 48), basic(0xff4d4d, { transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide }), 0, .08, 0, E.g); E.pulse.rotation.x = -Math.PI / 2;
    E.pulse2 = mesh(new THREE.RingGeometry(.6, 1, 48), basic(0xff4d4d, { transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide }), 0, .08, 0, E.g); E.pulse2.rotation.x = -Math.PI / 2;
    // an AED drone: four small rotors, a white body with a green AED case under it
    { const d = E.drone = new THREE.Group(); const dm = mesh(asset('aeddrone'), new THREE.MeshStandardMaterial({ roughness: .5, metalness: .1, vertexColors: true, envMap: env }), 0, 0, 0, d, true); dm.scale.setScalar(1.15);   // modelled in Blender
      E.droneDiscs = []; for (const [x, z] of [[-.44, -.44], [.44, -.44], [-.44, .44], [.44, .44]]) { const disc = mesh(new THREE.CircleGeometry(.27, 20), basic(0xcfe2f2, { transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide }), x, .1, z, d); disc.rotation.x = -Math.PI / 2; E.droneDiscs.push(disc); }
      d.visible = false; E.g.add(d); }
    // a stretcher with a folding frame (the patient lies on it while it is carried)
    { const s = E.stretcher = new THREE.Group(); mesh(asset('stretcher'), new THREE.MeshStandardMaterial({ roughness: .45, metalness: .25, vertexColors: true, envMap: env }), 0, 0, 0, s, true); s.visible = false; E.g.add(s); }   // modelled in Blender
    // the responders on foot: the paramedic and helpers (first-aiders, family, the hospital team)
    E.helpers = [fig(0x2a8f6a), fig(0x2a8f6a), fig(0xd9d2c4)]; for (const h of E.helpers) { h.visible = false; E.g.add(h); }
    E.child = fig(0xd96a6a, .62); E.child.visible = false; E.g.add(E.child);
    E.alert = null;
    // the hospital beside the far pad: a white block with a red cross, an emergency canopy, and its own pad
    { const H = E.hosp = new THREE.Group(); H.position.set(RUN, 0, 0); S.add(H); H.visible = false;
      const wall = std(0xf1f3f5, .6, .1), glassM = std(0x5f8fb8, .1, .7, { envMap: env });
      box(56, 20, 26, wall, 6, 10, -40, H, true, true); box(30, 8, 22, wall, -30, 4, -38, H, true, true);
      for (let r = 0; r < 4; r++) box(52, 1.6, .2, glassM, 6, 3.4 + r * 4.4, -26.9, H);
      box(.8, 7, .3, basic(0xff3b3b), 24, 15.5, -26.7, H); box(7, .8, .3, basic(0xff3b3b), 24, 15.5, -26.7, H);
      box(14, .5, 8, wall, 0, 4.3, -23, H, true); for (const x of [-6.5, 6.5]) box(.3, 4.2, .3, std(0x9aa3ad, .3, .8), x, 2.1, -19.3, H);
      box(14, .9, .2, basic(0xff4d4d), 0, 5.0, -19.05, H); box(5, 3.2, .2, std(0x9fd4f0, .05, .6, { envMap: env }), 0, 1.6, -26.95, H);
      const hpTex = canvasTex(makeCanvas(512, 512, (x) => { x.fillStyle = '#5d6670'; x.beginPath(); x.arc(256, 256, 250, 0, 7); x.fill(); x.strokeStyle = '#f4f4ee'; x.lineWidth = 14; x.beginPath(); x.arc(256, 256, 228, 0, 7); x.stroke(); x.strokeStyle = '#ff4d4d'; x.lineWidth = 8; x.setLineDash([30, 20]); x.beginPath(); x.arc(256, 256, 200, 0, 7); x.stroke(); x.setLineDash([]); x.fillStyle = '#f4f4ee'; x.font = '700 150px Bahnschrift, Segoe UI, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 256, 266); }));
      const pd = mesh(new THREE.CircleGeometry(15, 64), std(0xffffff, .8, 0, { map: hpTex }), 0, .06, 0, H, false, true); pd.rotation.x = -Math.PI / 2;
      box(2.2, .06, 19, std(0xcfc8b8, .9), 0, .04, -9.5, H, false, true);                      // the path from the pad to the doors
      E.hospSign = null; E.ready = null; }
    // the priority corridor: the Hive clears a lane from pad to pad at the cruise height; other pods hold outside it
    { const C = E.corr = new THREE.Group(); C.visible = false; S.add(C);
      const tube = mesh(new THREE.BoxGeometry(RUN + 40, 26, 30), basic(0xff4d4d, { transparent: true, opacity: .06, depthWrite: false, side: THREE.DoubleSide }), RUN / 2, 0, 0, C);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(RUN + 40, 26, 30)), new THREE.LineBasicMaterial({ color: 0xff6b6b, transparent: true, opacity: .55 })); edge.position.set(RUN / 2, 0, 0); C.add(edge);
      const chev = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 1.2), basic(0xff6b6b, { transparent: true, opacity: .55, depthWrite: false, side: THREE.DoubleSide }), 80), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      for (let i = 0; i < 40; i++) for (const sd of [-1, 1]) { q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, sd * .7)); m4.compose(V3(i * (RUN / 40) + 20, -12.9, sd * 2.2), q, V3(1, 1, 1)); chev.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), m4); }
      C.add(chev); E.chev = chev; }
    this._cabin(env);
  }
  // ---- inside the pod on the way to hospital. The medical pod's seats give way to the ambulance module: a stretcher
  // along the cabin, the paramedic on a jump seat, a monitor with the implant's readings, a drip or blood, and for a
  // cardiac arrest a chest-compression machine. In the diverted passenger pod the mother holds her child on a seat.
  _cabin(env) {
    const E = this.E, body = this.pod.userData.body, M = podMaterials(env), C = E.cab = new THREE.Group(); body.add(C); C.visible = false;
    E.seatMeshes = body.children.filter((o) => o.isMesh && (o.material === M.seat || o.material === M.seatDark)); E.glass = body.children.find((o) => o.isMesh && o.material === M.glass);
    const white = std(0xeef1f4, .5, .1), blue = std(0x2f6fa8, .6, .1), steel = std(0x9aa3ad, .3, .8, { envMap: env }), dark = std(0x23282f, .5, .3), skin = std(0xe6c3a0, .7), green = std(0x2a8f6a, .7);
    const med = E.medCab = new THREE.Group(); C.add(med);
    box(.58, .07, 2.05, white, .36, .6, .05, med); box(.5, .07, 1.95, blue, .36, .67, .05, med); for (const z of [-.85, .95]) box(.5, .32, .05, steel, .36, .44, z, med);
    // the patient on the stretcher (head forward), under a blanket
    const pat = new THREE.Group(); pat.position.set(.36, .71, .95); pat.rotation.x = -Math.PI / 2; med.add(pat);
    { const b = new THREE.Mesh(asset('person0'), new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true, color: 0x8c5a8c })), h = new THREE.Mesh(asset('head'), skin); b.position.y = .85; h.position.y = 1.68; pat.add(b, h); }
    E.cabPatient = pat; box(.54, .1, 1.0, std(0x3f7f9f, .8), .36, .86, .45, med);
    // the paramedic on a jump seat facing the patient, with two arms that work
    const pm = E.para = new THREE.Group(); pm.position.set(-.38, .56, -.15); pm.rotation.y = Math.PI / 2; med.add(pm);
    box(.4, .06, .4, dark, 0, -.18 + .36 * .8, -.02, pm);                                 // the jump seat
    const sm = new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true, color: 0x2a8f6a }); sm.color.multiplyScalar(1.4);
    const sb = mesh(asset('seated'), sm, 0, -.18, 0, pm); sb.scale.setScalar(.8); const hd = new THREE.Mesh(asset('head'), skin); hd.position.set(0, -.18 + 1.23 * .8, 0); hd.scale.setScalar(.8); pm.add(hd);
    E.arms = []; E.bagV = box(.1, .1, .22, std(0x2f6fa8, .5, .2), .36, .82, -.98, med);   // the ventilation bag at the patient's head
    // the monitor on the front bulkhead and the drip on its pole
    E.monTex = null; E.monitor = new THREE.Mesh(new THREE.PlaneGeometry(.52, .26), new THREE.MeshBasicMaterial({ color: 0x0a0f14, toneMapped: false })); E.monitor.position.set(.05, 1.02, -1.28); med.add(E.monitor);
    box(.56, .3, .03, dark, .05, 1.02, -1.3, med);
    box(.02, .6, .02, steel, .72, .95, .3, med); E.bag = box(.12, .18, .04, std(0xdfeaf2, .2, .1, { transparent: true, opacity: .85 }), .72, 1.18, .3, med);
    const tube = mesh(new THREE.CylinderGeometry(.006, .006, .5, 4), std(0xd8e6ee, .4), .62, .9, .12, med); tube.rotation.set(-.6, 0, .5);
    // the chest-compression machine: a band over the chest with a piston (cardiac arrest only)
    const cpr = E.cpr = new THREE.Group(); cpr.position.set(.36, 0, -.42); med.add(cpr);
    for (const x of [-.3, .3]) box(.05, .42, .1, std(0xdfe4ea, .4, .3), x, .88, 0, cpr); box(.66, .07, .12, std(0xdfe4ea, .4, .3), 0, 1.09, 0, cpr);
    E.piston = box(.12, .14, .12, std(0x2f6fa8, .5, .3), 0, 1.0, 0, cpr); box(.2, .03, .16, dark, 0, .93, 0, cpr);
    // the diverted passenger pod: the mother on the right rear seat with her daughter across her lap
    const fam = E.famCab = new THREE.Group(); C.add(fam);
    { const mo = new THREE.Group(); mo.position.set(.45, .36, .62); mo.rotation.y = Math.PI; fam.add(mo);
      const mm = new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true, color: 0x8c3b3b }); mm.color.multiplyScalar(1.4); const mb = mesh(asset('seated'), mm, 0, 0, 0, mo); mb.scale.setScalar(.8);
      const h = new THREE.Mesh(asset('head'), skin); h.position.set(0, 1.23 * .8, 0); h.scale.setScalar(.8); mo.add(h);
      const ch = new THREE.Group(); ch.position.set(-.12, .5, -.22); ch.rotation.set(0, 0, Math.PI / 2); ch.scale.setScalar(.55); mo.add(ch);
      const cb = new THREE.Mesh(asset('person0'), new THREE.MeshStandardMaterial({ roughness: .8, vertexColors: true, color: 0xd96a6a })), chh = new THREE.Mesh(asset('head'), skin); cb.position.y = .85; chh.position.y = 1.68; ch.add(cb, chh); }
    E.famMonitor = new THREE.Mesh(new THREE.PlaneGeometry(.52, .26), new THREE.MeshBasicMaterial({ color: 0x0a0f14, toneMapped: false })); E.famMonitor.position.set(0, 1.0, -1.22); fam.add(E.famMonitor);
  }
  setMonitor(canvas) { const tx = this.E.monTex = canvasTex(canvas); for (const m of [this.E.monitor, this.E.famMonitor]) { m.material.map = tx; m.material.color.set(0xffffff); m.material.needsUpdate = true; } }
  // the cabin for this emergency: the ambulance module or the family on a seat; hidden otherwise
  _setCabin(em) {
    const E = this.E, medical = !!em && em.sc.responder === 'medical pod';
    E.cab.visible = !!em; E.medCab.visible = medical; E.famCab.visible = !!em && !medical && em.kind === 'OUT';
    for (const s of E.seatMeshes) s.visible = !medical;
    E.cpr.visible = medical && em.sc.id === 'arrest_london';
    E.bag.material.color.set(em && em.sc.id === 'bleed_silverton' ? 0x9b1b22 : 0xdfeaf2);
    E.cabPatient.visible = medical && em.kind === 'OUT';
    E.para.visible = medical && (em.kind === 'IN' || em.kind === 'OUT');
  }
  /** em: an emergency step ({ kind: 'SOS' | 'IN' | 'CARE' | 'OUT' | 'HAND', sc: the scenario, lines: the step texts }) or null */
  setEmergency(em) {
    const E = this.E, on = !!em; this.em = em; E.g.visible = on; E.hosp.visible = on; this.stub.visible = !on; E.corr.visible = false; this._setCabin(em); this.inside = false;
    this.pod.userData.setLivery(on ? (em.sc.responder === 'medical pod' ? 'medical' : 'priority') : 'normal');
    if (!on) { this.pod.visible = true; return; }
    const H = E.hosp; if (E.hospSign) { H.remove(E.hospSign); E.hospSign.material.map.dispose(); }
    const out = em.kind === 'OUT' || em.kind === 'HAND';
    E.hospSign = textSprite(out ? [em.sc.hospital.name, em.sc.hospital.what] : ['Medical pod standby', em.sc.standby], { size: 2.2, accent: '#ff6b6b', w: 900 }); E.hospSign.position.set(0, 9, -18); H.add(E.hospSign);
    if (E.ready) { H.remove(E.ready); E.ready.material.map.dispose(); E.ready = null; }
    if (out) { E.ready = holo(['TEAM READY', `${em.sc.condition} · data from the implant`], { size: 1.6, color: '#7fffb0', w: 900 }); E.ready.position.set(0, 6.6, -19); H.add(E.ready); }
    E.corr.visible = em.kind === 'IN' || em.kind === 'OUT';
    if (E.alert) { E.g.remove(E.alert); E.alert.material.map.dispose(); }
    E.alert = holo(['IMPLANT ALERT', em.sc.vitals.flag], { size: .75, color: '#ff6b6b', w: 900 }); E.alert.position.set(E.patientAt.x + .9, 2.3, E.patientAt.z); E.g.add(E.alert);
    E.child.visible = false; for (const h of E.helpers) h.visible = false; E.stretcher.visible = false; E.drone.visible = false;
    E.patient.scale.setScalar(em.sc.id === 'sepsis_ollantaytambo' ? .62 : 1);
  }
  // an emergency step that is not a flight: the alarm, the care at the house, the handover at the hospital
  updateEm(dt, kind, p) {
    this.t += dt; const E = this.E, P = this.pod, sc = this.em.sc, kid = sc.id === 'sepsis_ollantaytambo', T = this.t;
    const pa = E.patientAt, lying = (k) => { E.patient.rotation.set(0, Math.PI * .1, Math.PI / 2 * k); E.patient.position.set(pa.x + .9 * k, .02 + .16 * k * (kid ? .62 : 1), pa.z); };
    let focus, want, look, phase = '', speed = 0;
    const pulse = (on) => { for (const [r, o] of [[E.pulse, 0], [E.pulse2, .5]]) { const k = ((T * .8 + o) % 1); r.visible = on; r.position.set(pa.x + .9, .08, pa.z); r.scale.setScalar(1 + k * 7); r.material.opacity = .8 * (1 - k); } E.alert.visible = on; };
    const walkTo = (fig, a, b, k) => {
      fig.visible = true; const x = lerp(a.x, b.x, k), z = lerp(a.z, b.z, k), u = fig.userData, moving = k > 0 && k < 1;
      if (moving && u.px !== undefined) u.d += Math.hypot(x - u.px, z - u.pz); u.px = x; u.pz = z;
      if (u.b) u.b.geometry = moving ? E.poses[Math.floor(u.d / .36) % 4] : E.poses[1];
      fig.position.set(x, moving ? Math.abs(Math.sin(u.d / .36 * Math.PI)) * .03 : 0, z); if (Math.hypot(b.x - a.x, b.z - a.z) > .01) fig.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    };
    for (const h of E.helpers) h.visible = false; E.stretcher.visible = false; E.child.visible = false; E.drone.visible = false;
    this.walk.hide(0); this.walk.hide(1); this.walk.hide(2); this.walk.commit();
    if (kind === 'SOS') {
      P.visible = false; this.wash.visible = false;
      const fall = smooth(seg(p, .04, .13)); E.patient.visible = true; lying(fall); pulse(p > .14);
      if (sc.drone) {                                                                       // the AED drone comes in low over the gardens and lands by him
        const k = smooth(seg(p, .3, .78)), a = V3(pa.x + 90, 45, pa.z - 70), b = V3(pa.x + 2.2, .3, pa.z + 1.2); E.drone.visible = p > .3;
        E.drone.position.set(lerp(a.x, b.x, k), lerp(a.y, b.y, smooth(seg(p, .55, .8))) + .3, lerp(a.z, b.z, k)); for (const d of E.droneDiscs) d.visible = p < .8;
        const fa = V3(-56, 0, -2), sp = [V3(pa.x + 1.6, 0, pa.z - .9), V3(pa.x - .2, 0, pa.z + 1.2)];
        E.helpers.slice(0, 2).forEach((h, i) => walkTo(h, fa, sp[i], smooth(seg(p, .42 + i * .06, .82 + i * .06))));
      }
      if (kid) { E.helpers[2].visible = true; E.helpers[2].position.set(pa.x + 2.2, 0, pa.z + .4); E.helpers[2].rotation.y = -1.6; }
      focus = V3(pa.x + .9, .4, pa.z); const a = T * .1 + 1.1; want = V3(focus.x + 8.5 * Math.cos(a), 4.6, focus.z + 8.5 * Math.sin(a)); look = V3(focus.x, 1.0, focus.z);
      phase = this.em.lines[p < .34 ? 0 : p < .67 ? 1 : 2];
    } else if (kind === 'CARE') {
      P.visible = true; P.userData.setFans(0); P.userData.setTilt(0); P.userData.setGear(1); this.wash.visible = false; pulse(p < .5);
      const inU = 1 - smooth(seg(p, 0, .2)), outU = smooth(seg(p, .76, 1)), back = p > .74, u = back ? outU : inU;
      const a = this.path.getPointAt(u), b = this.path.getPointAt(Math.min(1, u + .01));
      P.position.set(a.x, .02, a.z); P.rotation.set(0, -Math.PI / 2 - Math.atan2(b.z - a.z, b.x - a.x) + (back ? 0 : Math.PI), 0);
      speed = (p < .2 || p > .76) && u > .01 && u < .99 ? 9 : 0;
      const d0 = this.path.getPointAt(0), door = V3(d0.x + 1.4, 0, d0.z - 1.2), side = V3(pa.x + 1.8, 0, pa.z + .2), side2 = V3(pa.x + .2, 0, pa.z + 1.3);
      E.patient.visible = p < .5; if (p < .5) lying(1);
      const med = E.helpers[0], med2 = E.helpers[1];
      if (p > .2 && p < .72) { if (p <= .48) walkTo(med, door, side, smooth(seg(p, .2, .3))); else walkTo(med, side, door, smooth(seg(p, .5, .68))); }
      if (sc.drone && p < .5) { E.drone.visible = true; E.drone.position.set(pa.x + 2.2, .3, pa.z + 1.2); for (const d of E.droneDiscs) d.visible = false; }
      if (!kid) {
        const helper = sc.drone ? med2 : E.helpers[2]; if (p > .2 && p < .72) { if (p <= .48) { helper.visible = true; helper.position.copy(side2); } else walkTo(helper, side2, V3(door.x - .4, 0, door.z + .9), smooth(seg(p, .5, .68))); }
        if (p > .44 && p < .7) { const k = smooth(seg(p, .5, .68)), from = V3(pa.x + .9, 0, pa.z + .6), to = V3(door.x - .2, 0, door.z + .4); E.stretcher.visible = true; E.stretcher.position.set(lerp(from.x, to.x, k), 0, lerp(from.z, to.z, k)); E.stretcher.rotation.y = .2;
          E.patient.visible = true; E.patient.rotation.set(0, .2, Math.PI / 2); E.patient.position.set(E.stretcher.position.x + .85, .74, E.stretcher.position.z); }
      } else {                                                                             // her mother carries Sofía to the pod
        const mum = E.helpers[2]; if (p < .7) { const k = smooth(seg(p, .5, .68)); if (p <= .48) { mum.visible = true; mum.position.set(pa.x + 2.2, 0, pa.z + .4); } else walkTo(mum, V3(pa.x + 2.2, 0, pa.z + .4), door, k); if (p > .48) { E.patient.visible = false; E.child.visible = true; E.child.position.set(mum.position.x + .25, .55, mum.position.z); E.child.rotation.set(0, mum.rotation.y, Math.PI / 2.4); } }
      }
      focus = V3((a.x + pa.x) / 2, .6, (a.z + pa.z) / 2); want = back ? V3(a.x + 9, 3.4, a.z + 8) : V3(focus.x + 6.5, 3.2, focus.z + 7.5); look = back ? V3(a.x - 1, 1, a.z - 1.5) : focus.clone();
      phase = p < .2 ? 'Road mode · up the drive to the door' : p < .5 ? this.em.lines[0] : p < .74 ? this.em.lines[1] : 'Road mode · back down the drive to the garden pad';
    } else {                                                                               // HAND: the team meets the pod on the hospital pad
      P.visible = true; P.position.set(RUN, .02, 0); P.rotation.set(0, -Math.PI / 2, 0); P.userData.setFans(0); P.userData.setTilt(0); P.userData.setGear(1); this.wash.visible = false; pulse(false); E.patient.visible = false;
      const doorH = V3(RUN, 0, -21), podSide = V3(RUN + .6, 0, 2.2);
      E.helpers.forEach((h, i) => { const off = V3((i - 1) * .9, 0, 0); if (p < .4) walkTo(h, doorH.clone().add(off), podSide.clone().add(off), smooth(seg(p, .02 + i * .03, .3 + i * .03))); else if (p < .92) walkTo(h, podSide.clone().add(off), doorH.clone().add(off), smooth(seg(p, .5, .9))); });
      if (!kid && p > .38 && p < .92) { const k = smooth(seg(p, .5, .9)); E.stretcher.visible = true; E.stretcher.position.set(lerp(RUN + .6, RUN, k), 0, lerp(1.4, -20, k)); E.stretcher.rotation.y = Math.PI / 2; E.patient.visible = true; E.patient.rotation.set(0, Math.PI / 2, Math.PI / 2); E.patient.position.set(E.stretcher.position.x, .74, E.stretcher.position.z + .85); }
      if (kid && p > .38 && p < .92) { const mum = E.helpers[2]; E.child.visible = true; E.child.position.set(mum.position.x + .25, .55, mum.position.z); E.child.rotation.set(0, mum.rotation.y, Math.PI / 2.4); }
      focus = V3(RUN, 1, -6); want = V3(RUN + 16, 7, 13); look = V3(RUN - 1, 2, -9);
      phase = p < .4 ? `The team meets the pod on the ${sc.hospital.name} pad` : p < .92 ? this.em.lines[0] : `Treatment: ${sc.end}`;
    }
    P.userData.tick(dt);
    // camera: smoothed offsets round the focus, as in the flights
    const wOff = want.sub(focus), lOff = look.sub(focus);
    if (!this.camInit) { this.camOff = wOff.clone(); this.lookOff = lOff.clone(); this.camInit = true; }
    this.camOff.lerp(wOff, 1 - Math.exp(-dt * 1.8)); this.lookOff.lerp(lOff, 1 - Math.exp(-dt * 2.6));
    this.camera.position.copy(focus).add(this.camOff); this.camera.lookAt(focus.clone().add(this.lookOff)); this.sky.follow(this.camera);
    this._ambient(dt); this.homeSign.visible = kind !== 'HAND'; for (const B of this.bounds) B.sp.visible = B.ring.visible = false;
    this.sunL.position.set(focus.x - 200, 400, focus.z + 120); this.sunL.target.position.copy(focus);
    this.st = { x: P.position.x, y: 0, speed, phase, home: true };
  }
  _ambient(dt) {
    for (let i = 0; i < 16; i++) { const a = this.t * .22 + i * .35, rad = 70 + (i % 4) * 9, flap = Math.sin(this.t * 9 + i) * .5; this._bq.setFromAxisAngle(V3(0, 1, 0), -a + Math.PI); this._bm.compose(V3(-40 + Math.cos(a) * rad + (i % 3) * 4, 46 + (i % 5) * 2.2 + Math.sin(a * 2) * 5, -20 + Math.sin(a) * rad * .7), this._bq, V3(1.5, 1 + flap * 3, 1.5)); this.birds.setMatrixAt(i, this._bm); } this.birds.instanceMatrix.needsUpdate = true;
    const F = this.fleet; this.traffic.forEach((T, i) => { T.x += T.dir * T.v * dt * 4; if (T.x > RUN + 3000) T.x = -3000; if (T.x < -3000) T.x = RUN + 3000; F.put(i, T.x, T.y, T.z, T.dir > 0 ? -Math.PI / 2 : Math.PI / 2); }); F.commit();
    this.stub.userData.update(dt, this.t);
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
    const sign = textSprite(['Csorvás', 'the pod is at the door'], { size: 1.7, accent: '#7fe0a0', w: 820 }); sign.position.set(hx - 1, 10.6, hz + 2); H.add(sign); this.homeSign = sign; this.homeSignG = H; this.homeSignAt = sign.position.clone();
  }
  // info.flip: the hop runs the other way, from the road port to the village (the end of a trip)
  enter(leg, info = {}) {
    this.leg = leg; this.km = Math.max(leg.km || 30, 1); this.flip = !!info.flip; this.cruiseKmh = leg.kmh || 250;   // the model's speed band for this hop
    { const lines = info.signLines || (info.arriving ? ['Destination', info.name || ''] : [info.name || 'Start', 'the pod is at the door']); this.homeSignG.remove(this.homeSign); this.homeSign.material.map.dispose(); this.homeSign = textSprite(lines, { size: 1.7, accent: '#7fe0a0', w: 820 }); this.homeSign.position.copy(this.homeSignAt); this.homeSignG.add(this.homeSign); }
    this.cruiseAlt = this.km < 50 ? 450 : 1000;          // middle of the local / regional layer
    this.layerName = this.km < 50 ? 'Local layer 300–600 m' : 'Regional layer 600–1,500 m';
    this.t = 0; this.camInit = false;
  }
  setDaylight(day) { const k = clamp(day, 0, 1); this.sky.set(k); this.hemi.intensity = lerp(.6, 1.15, k); this.sunL.intensity = lerp(.35, 2.3, k); }
  // pod state for leg progress p in [0,1]
  state(p) {
    const A = this.cruiseAlt;
    // roof rotors: about 9 s to deploy and 10 s to stow in real time, shown here in about 4 s and 3 s
    // deploy runs p .035-.16 (about 3.3 s of the 26 s hop), after the Hive clearance; stow runs p .882-.998 (about 3 s), after touchdown at .88
    const stow = p > .88, d = seg(p, .035, .16), s = seg(p, .882, .998), fans = p < .17 ? d : stow ? 1 - s : 1;
    const up = smooth(seg(p, .17, .28)) * 150, climb = smooth(seg(p, .28, .41)), desc = smooth(seg(p, .70, .82)), land = smooth(seg(p, .82, .88));
    const y = p < .28 ? up : p < .70 ? 150 + (A - 150) * climb : p < .82 ? A + (150 - A) * desc : 150 * (1 - land);
    const xs = smooth(seg(p, .29, .81)), x = this.flip ? RUN * (1 - xs) : RUN * xs;
    const speed = p < .29 || p > .81 ? (p > .17 && p < .28 ? 4.5 * 3.6 : p > .82 && p < .88 ? 3 * 3.6 : 0) : (this.em ? this.sprintKmh || 450 : this.cruiseKmh || 250) * Math.min(smooth(seg(p, .29, .39)), smooth(seg(.81 - p, 0, .1)));
    const tilt = (p > .28 && p < .81) ? Math.min(smooth(seg(p, .285, .37)), smooth(seg(.81 - p, 0, .08))) : 0;
    let phase = p < .035 ? 'Hive clearance in under 10 s' : d < .167 ? 'Roof rail doors open 110°' : d < .722 ? 'Four arms rise from the roof rails into an X' : d < .778 ? 'Down-locks engage · blue lock lights on' : 'Rail doors close · rotors spin up, blades swing out';
    if (p >= .17) phase = 'Vertical lift in the clear 30 m circle'; if (p >= .28) phase = 'Transition · rotors tilt 11° forward';
    if (p >= .41) phase = 'Cruise · ' + this.layerName; if (p >= .70) phase = this.flip ? 'Descent to 150 m over the village' : 'Descent to 150 m over the road port'; if (p >= .82) phase = this.flip ? 'Vertical landing on the garden pad' : 'Vertical landing on the port pad, beside the on-ramp';
    if (this.em) { if (p >= .41 && p < .70) phase = `Emergency sprint · ${this.sprintKmh || 450} km/h in the priority corridor: the Hive holds the other pods clear`;
      if (this.em.kind === 'OUT' && p > .34 && p < .7) phase = { heart_csorvas: 'Inside the pod: drip in, heparin and pain relief; her ECG streams to the cath lab', arrest_london: p < .5 ? 'Inside the pod: the machine keeps up CPR · the paramedic ventilates and charges for shock 3' : 'Inside the pod: shock 3 · his heart restarts · pulse back', bleed_silverton: 'Inside the pod: blood runs in; his pressure comes back up', sepsis_ollantaytambo: 'Inside the pod: her mother holds her; the doctor on video watches her readings' }[this.em.sc.id]; if (p >= .82 && p < .882) phase = this.flip ? 'Vertical landing on the garden pad beside the house' : `Vertical landing on the ${this.em.sc.hospital.name} pad`; }
    if (p >= .882) phase = s < .1 ? 'Touchdown · the motors brake the rotors' : s < .2 ? 'Hubs index · blades fold back along the arms' : s < .35 ? 'Rail doors open' : s < .85 ? 'Arms swing down into the roof rails' : 'Rail doors close and latch · road mode';
    return { x, y, fans, stow, tilt, speed, phase, prog: xs };   // prog: how far along the ground the hop is (0 while it only climbs or lands)
  }
  // doorP runs 0..1 while the pod is still at home: waiting at the door, then rolling to the pad
  update(dt, p, doorP = 1, arriving = false) {
    this.t += dt;
    const atHome = doorP < 1, P = this.pod; let st;
    if (atHome) {
      const u = smooth(seg(doorP, .45, 1)), a = this.path.getPointAt(u), b = this.path.getPointAt(Math.min(1, u + .01));
      const head = -Math.PI / 2 - Math.atan2(b.z - a.z, b.x - a.x) + (arriving ? Math.PI : 0);
      P.position.set(a.x, .02, a.z); P.rotation.set(0, u > .99 ? (arriving === !this.flip ? Math.PI / 2 : -Math.PI / 2) : head, 0);
      P.userData.setFans(0); P.userData.setTilt(0); P.userData.setGear(1); this.wash.visible = false;
      // the travellers: out of the front door and into the pod before it moves; at the end of a trip, out of the pod and in at the door
      for (let i = 0; i < 3; i++) {
        const w = arriving ? smooth(seg(.45 - doorP, .004 + i * .006, .034 + i * .006)) : 1 - smooth(seg(doorP, .03 + i * .05, .3 + i * .05));   // 1 at the house door, 0 at the pod
        const show = arriving ? doorP < .45 && w < .999 : w > .001, dx = this.doorAt[0] + (i - 1) * .7, dz = this.doorAt[1], px = P.position.x + (i - 1) * 1.1, pz = P.position.z + Math.sign(dz - P.position.z) * 1.5;
        if (show) this.walk.put(i, lerp(px, dx, w), .06, lerp(pz, dz, w), this.t); else this.walk.hide(i);
      }
      this.walk.commit();
      st = { prog: arriving ? 1 : 0, x: a.x, y: 0, speed: u > 0 && u < 1 ? 9 * Math.sin(Math.PI * u) + 1 : 0, phase: arriving ? (doorP < .45 ? 'At the door · you have arrived · out of the pod and in at the door' : 'Road mode · up the drive to the door') : doorP < .38 ? 'At the door · everyone aboard, bags in the cassette' : doorP < .45 ? 'Doors shut' : 'Road mode · down the drive to the garden pad', home: true };
    } else {
      st = this.state(p); P.position.set(st.x, st.y + .02, 0); P.rotation.set(0, this.flip ? Math.PI / 2 : -Math.PI / 2, st.tilt * .1);
      if (this.em && this.em.kind === 'OUT') { const inside = p > .34 && p < .7; if (inside !== this.inside) { this.inside = inside; this.cutReq = true; this.camInit = false; P.userData.fanK = -1; P.userData.setFans(st.fans, st.stow); } }
      P.userData.setFans(st.fans, st.stow); P.userData.setTilt(st.tilt); P.userData.setGear(1 - smooth(seg(st.y, 1.5, 7))); P.userData.spin(dt, 46);
      { const wk = (P.userData.rotorSpeed || 0) * (1 - smooth(seg(st.y, 4, 32))); this.wash.visible = wk > .01;
        if (this.wash.visible) { const sc = 9 + 9 * smooth(seg(st.y, 0, 26)) + Math.sin(this.t * 3.1) * .35; this.wash.position.set(st.x, .07, 0); this.wash.scale.set(sc, sc, 1); this.wash.rotation.z += dt * 1.4; this.wash.material.opacity = .5 * wk; } }
    }
    this.st = st; P.visible = true; P.userData.tick(dt);
    if (this.em && this.E.corr.visible) { this.E.corr.position.y = this.cruiseAlt; this.E.chev.material.opacity = .35 + .25 * Math.sin(this.t * 6); }
    if (this.em) { const E = this.E; E.pulse.visible = E.pulse2.visible = E.alert.visible = false; E.drone.visible = false; for (const h of E.helpers) h.visible = false; E.stretcher.visible = false; E.child.visible = false;
      E.patient.visible = this.em.kind === 'IN'; if (E.patient.visible) { E.patient.rotation.set(0, Math.PI * .1, Math.PI / 2); E.patient.position.set(E.patientAt.x + .9, .18, E.patientAt.z); } }
    this._ambient(dt);
    // cameras stay close to the pod: at the door, round the pad, climbing, in the cruise and coming down on the port pad
    const px = P.position.x, py = P.position.y, pz = P.position.z;
    let want, look;
    if (atHome) { const c = doorP < .45 ? V3(px + 7.5 + Math.sin(this.t * .2) * 1.2, 2.3, pz + 7.2) : V3(px + 9, 3.2, pz + 8); want = c; look = V3(px - 1.2, 1.0, pz - 1.6); }
    else if (p < .22) { const a = this.t * .22 + 2.2; want = V3(px - 7.6 * Math.cos(a), 4.6 + py * .95, 6.4 * Math.sin(a) + 7); look = V3(px, py + 1.5, 0); }
    else if ((p > .22 && p < .43) || (p > .68 && p < .82)) { want = V3(px + 6, py + 6.5, 14); look = V3(px, py + .9, 0); }
    else if (p < .82) { want = V3(px + 9.4 * Math.sin(this.t * .25 - .9), py + 3.4, 8.2); look = V3(px + .4, py + .5, 0); }
    else { want = V3(px - 8.5, py + 5, 9.5); look = V3(px + 1, py + 1.3, -2); }
    if (this.inside) {                                                                   // inside the cabin: the camera is fixed to the pod
      const fam = this.em.sc.responder !== 'medical pod', E = this.E, T = this.t;
      P.updateMatrixWorld(true); const b = P.userData.body; b.updateMatrixWorld(true);
      // a cutaway: the glass roof is lifted off and the camera looks in from just outside the pod
      E.glass.visible = false; const sw = Math.sin(T * .25) * .25;
      for (const f of P.userData.fans) f.arm.visible = f.head.visible = f.doorG.visible = false;   // the rotors overhead are left out of the cutaway
      this.camera.position.copy(b.localToWorld(fam ? V3(-1.45, 1.6, -1.0 + sw) : V3(1.55, 1.62, .95 + sw))); this.camera.lookAt(b.localToWorld(fam ? V3(.35, .72, .45) : V3(-.1, .72, -.3)));
      if (!fam) {                                                                           // the work goes on: compressions, the bag, the drip
        const arrest = this.em.sc.id === 'arrest_london', beating = arrest && p < .5;
        E.piston.position.y = beating ? 1.0 - .06 * Math.max(0, Math.sin(T * 11.5)) : 1.0;
        E.bagV.visible = arrest; if (arrest) E.bagV.scale.set(1, 1 - .35 * Math.max(0, Math.sin(T * 2.1)), 1);   // a breath every 3 s
        E.para.rotation.z = .03 * Math.sin(T * 1.1);
        E.cabPatient.position.y = .71 - (beating ? .012 * Math.max(0, Math.sin(T * 11.5)) : 0);
      }
      if (E.monTex && this.monitorDirty) { E.monTex.needsUpdate = true; this.monitorDirty = false; }
      this.sky.follow(this.camera); for (const B of this.bounds) B.sp.visible = B.ring.visible = false; this.homeSign.visible = false;
      this.sunL.position.set(px - 200, py + 400, pz + 120); this.sunL.target.position.set(px, py, pz);
      return;
    }
    if (this.E.glass) this.E.glass.visible = true;
    // the camera rides with the pod (offsets are smoothed, not positions), so speed never drags it behind
    const pod = V3(px, py, pz), wOff = want.sub(pod), lOff = look.sub(pod);
    if (!this.camInit) { this.camOff = wOff.clone(); this.lookOff = lOff.clone(); this.camV = V3(); this.lookV = V3(); this.camInit = true; }
    spring(this.camOff, this.camV, wOff, 2.4, dt); spring(this.lookOff, this.lookV, lOff, 3.4, dt);
    this.camera.position.copy(pod).add(this.camOff); this.camera.lookAt(pod.clone().add(this.lookOff)); this.sky.follow(this.camera);
    for (const B of this.bounds) { const near = !atHome && Math.abs(py - B.y) < 45; B.sp.visible = B.ring.visible = near; B.sp.position.x = px + 1.5; B.ring.position.x = px; }
    this.homeSign.visible = atHome;
    this.sunL.position.set(px - 200, py + 400, pz + 120); this.sunL.target.position.set(px, py, pz);
  }
  // test hook: pods that overlap right now (our pod, the other pods in the air, the pods on the high-speed road)
  touching() { return touchingPods(this.pod, [this.fleet, this.stub.userData.fleet]); }
  telemetry() { const s = this.st || {}; return s.home ? { speed: s.speed, phase: s.phase, prog: s.prog } : { speed: s.speed || 0, alt: s.y || 0, phase: s.phase, cruiseAlt: this.cruiseAlt, layer: this.layerName, prog: s.prog }; }
}
