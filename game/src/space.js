// SPACE: one of the six stations, seen from outside as the spaceplane docks and from inside after arrival. The six
// fly one ring over the equator, 500 km up. All are the project's cylinder design in its final form (v7, numbers in
// PRODUCTION/DAEDALUS_V7_LOW_ORBIT.md): the outside is 99.9% solar skin; 48 light tunnels of 4 m (4 rows of 12), each
// under a 12 m sun-tracking collector, send beams to fixed mirrors on the spine and down to 16 sun squares; the main
// light is sun-spectrum electric light on the spine, 10,000 lux at midday. The end caps are solar-skin discs that
// turn with the drum; only the dock hub on the axis does not spin. Units: metres.
import * as THREE from 'three';
import { V3, std, basic, box, mesh, clamp, lerp, smooth, seg, mulberry32, makeCanvas, canvasTex, textSprite, DEG, asset } from './util.js';
import { makeSP1, makeFerry } from './vehicles.js';
import { isLand } from './geo.js';

function rockTexture(seed, base = '#77736d') {
  const r = mulberry32(seed);
  return canvasTex(makeCanvas(1024, 512, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const g = 80 + r() * 60; x.fillStyle = `rgba(${g},${g - 3},${g - 8},${.12 + r() * .25})`; const s = 1 + r() * 6; x.fillRect(r() * w, r() * h, s, s); }
    x.strokeStyle = 'rgba(30,30,30,.35)'; x.lineWidth = 2;
    for (let yy = 0; yy < h; yy += 32) { x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy); x.stroke(); }
    for (let yy = 0; yy < h; yy += 32) for (let xx = (yy / 32) % 2 ? 0 : 24; xx < w; xx += 48) { x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx, yy + 32); x.stroke(); }
  }));
}
let _earthTex = null;
export function earthTexture() {
  if (_earthTex) return _earthTex; const r = mulberry32(21), W = 1440, H = 720;
  const base = makeCanvas(W, H, (x) => {
    const img = x.createImageData(W, H), d = img.data;
    for (let j = 0; j < H; j++) { const lat = 90 - (j + .5) / H * 180, ice = Math.abs(lat) > 72;
      for (let i = 0; i < W; i++) { const land = isLand(lat, (i + .5) / W * 360 - 180), k = (j * W + i) * 4, dry = Math.abs(Math.abs(lat) - 24) < 9;
        const c = ice && (land || Math.abs(lat) > 80) ? [236, 240, 244] : land ? (dry ? [176, 158, 112] : [78 + (Math.abs(lat) > 50 ? 30 : 0), 128, 74]) : [16, 62 + (40 - Math.abs(lat)) * .25, 112];
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; } }
    x.putImageData(img, 0, 0);
    for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(255,255,255,${.12 + r() * .3})`; x.beginPath(); x.ellipse(r() * W, H * (.1 + .8 * (r() + r()) / 2), 8 + r() * 60, 3 + r() * 11, r() * .4, 0, 7); x.fill(); }
  });
  // doubled and softened, so coasts do not show as steps from 500 km up
  return (_earthTex = canvasTex(makeCanvas(W * 2, H * 2, (x) => { x.filter = 'blur(2.5px)'; x.drawImage(base, 0, 0, W * 2, H * 2); })));
}
function earthBackdrop(radius) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: .8 }));
  const atm = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.015, 96, 48), new THREE.MeshBasicMaterial({ color: 0x5fb6ff, transparent: true, opacity: .18, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  const g = new THREE.Group(); g.add(m, atm); return g;
}

function mergeBoxes(gs) {
  let n = 0; const parts = gs.map((g) => { const x = g.index ? g.toNonIndexed() : g; n += x.attributes.position.count; return x; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const x of parts) { pos.set(x.attributes.position.array, o * 3); nor.set(x.attributes.normal.array, o * 3); uv.set(x.attributes.uv.array, o * 2); o += x.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

export class SpaceScene {
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 1, 1, 2.4e7);
    this._build();
  }
  _build() {
    const S = this.scene, env = this.ctx.env;
    S.background = new THREE.Color(0x01040a);
    const r = mulberry32(5), sp = new Float32Array(3000 * 3);
    for (let i = 0; i < 3000; i++) { const v = V3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(1.5e6); sp.set([v.x, v.y, v.z], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    S.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbcd2ee, size: 1.5, sizeAttenuation: false })));
    this.sunDir = V3(0, 0, -1);
    this.sunL = new THREE.DirectionalLight(0xffffff, 3.2); S.add(this.sunL); S.add(this.sunL.target);
    this.amb = new THREE.AmbientLight(0x31404f, .9); S.add(this.amb);
    this.fill = new THREE.DirectionalLight(0xa9c4e8, .7); this.fill.position.set(2500, 1200, 3000); S.add(this.fill);   // earthshine; always on, so the light count never changes
    const sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(makeCanvas(256, 256, (x) => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(.12, 'rgba(255,245,210,1)'); g.addColorStop(.3, 'rgba(255,220,150,.35)'); g.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); })), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.sunSpr = sunSpr; S.add(sunSpr);
    // -------- the station in low orbit: the Earth is 500 km below, at true size
    this.l5 = new THREE.Group(); S.add(this.l5); this._meridian(env); this._inside(env);
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(6.371e6, 256, 128), new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: .8 }));
    this.earthG = new THREE.Group(); this.earthG.position.set(0, -(6.371e6 + 5e5), 0); this.earthG.add(this.earth);
    this.earthG.add(new THREE.Mesh(new THREE.SphereGeometry(6.371e6 + 9e4, 128, 64), new THREE.MeshBasicMaterial({ color: 0x5fb6ff, transparent: true, opacity: .16, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.l5.add(this.earthG);
    mesh(new THREE.SphereGeometry(4.2e4, 32, 20), std(0xffffff, 1, 0, { map: rockTexture(4, '#a9a7a2') }), 5.5e6, 3.2e6, -6.5e6, this.l5);   // the Moon, at its true apparent size
    // -------- the SP-1/O spaceplane that brings you up
    this.sp1o = makeSP1(env, true); this.sp1o.userData.gear.visible = false; S.add(this.sp1o);
  }
  _meridian(env) {
    // THE STATION, v7: a cylinder R 830 m x L 1,660 m at 1 rpm; its axis is parallel to the Earth's, so the Sun stays
    // within 23 degrees of the drum's waist all year. Wall 2.1 t/m2 (0.40 m aluminium hull + rock armour), 28 Mt.
    // Two radiator rings 76 m wide run round the drum ends. Here the axis is Z and the Sun is toward -X.
    const G = new THREE.Group(); this.l5.add(G); this.meridian = G;
    const R = 830, L = 1660, RINGS = 14; this.R = R; this.L = L;
    const spin = new THREE.Group(); G.add(spin); this.mSpin = spin;
    const solarTex = canvasTex(makeCanvas(1024, 512, (x, w, h) => {
      x.fillStyle = '#0b1424'; x.fillRect(0, 0, w, h);
      for (let yy = 0; yy < h; yy += 32) for (let xx = 0; xx < w; xx += 32) {
        const g = x.createLinearGradient(xx, yy, xx + 30, yy + 30); g.addColorStop(0, '#21427a'); g.addColorStop(1, '#152a52');
        x.fillStyle = g; x.fillRect(xx + 1.5, yy + 1.5, 29, 29);
        x.strokeStyle = 'rgba(140,170,220,.2)'; x.lineWidth = 1; for (let k = 8; k < 30; k += 8) { x.beginPath(); x.moveTo(xx + k, yy + 2); x.lineTo(xx + k, yy + 30); x.stroke(); }
      }
    }));
    solarTex.wrapS = solarTex.wrapT = THREE.RepeatWrapping; solarTex.repeat.set(60, 14); solarTex.anisotropy = 8;
    const skin = new THREE.MeshStandardMaterial({ map: solarTex, color: 0xffffff, roughness: .3, metalness: .6, envMap: env, envMapIntensity: .6 });
    const hull = mesh(new THREE.CylinderGeometry(R, R, L, 180, 1, true), skin, 0, 0, 0, spin); hull.rotation.x = Math.PI / 2;
    // ---- the light tunnels: 4 rings of 12. Each is about 4 m across, in a collar housing with a small sun-tracking mirror hood
    const TR = 4, TP = 12, count = TR * TP; this.tunnelCount = count;
    const collarM = std(0xc9d0d8, .3, .85, { envMap: env }), lensM = new THREE.MeshBasicMaterial({ color: 0xffe9b0, toneMapped: false }), hoodM = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, metalness: 1, roughness: .06, envMap: env, envMapIntensity: 1.6, side: THREE.DoubleSide });
    const collars = new THREE.InstancedMesh(new THREE.CylinderGeometry(7, 9, 3, 16).rotateX(Math.PI / 2), collarM, count), lens = new THREE.InstancedMesh(new THREE.CircleGeometry(2.2, 16), lensM, count), hoods = new THREE.InstancedMesh(new THREE.CylinderGeometry(6, 6, .4, 20).rotateX(Math.PI / 2), hoodM, count);   // the 12 m sun-tracking collector over each tunnel
    const glintTex = canvasTex(makeCanvas(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(.3, 'rgba(255,220,150,.35)'); g.addColorStop(1, 'rgba(255,210,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
    const glints = new THREE.InstancedMesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), count);
    const m4 = new THREE.Matrix4(), mS = new THREE.Matrix4(); this.tunnels = [];
    let k = 0;
    for (let j = 0; j < TR; j++) for (let i = 0; i < TP; i++) {
      const z = -L / 2 + L * (j + .5) / TR, a = (i + (j % 2) * .5) / TP * Math.PI * 2; this.tunnels.push([a, z]);
      const rh = V3(Math.cos(a), Math.sin(a), 0), tg = V3(-Math.sin(a), Math.cos(a), 0);
      m4.makeBasis(tg, V3(0, 0, 1), rh);                        // local x: round the hull, y: along it, z: outward
      m4.setPosition(rh.x * (R + 1.5), rh.y * (R + 1.5), z); collars.setMatrixAt(k, m4);
      m4.setPosition(rh.x * (R + 3.1), rh.y * (R + 3.1), z); lens.setMatrixAt(k, m4);
      m4.setPosition(rh.x * (R + 3.6), rh.y * (R + 3.6), z); glints.setMatrixAt(k, m4);
      mS.makeRotationX(.6).setPosition(0, 4.5, 9); m4.setPosition(rh.x * R, rh.y * R, z); hoods.setMatrixAt(k, mS.premultiply(m4));
      k++;
    }
    spin.add(collars, lens, hoods, glints);
    // access hatches and antenna blisters scattered over the skin, so the hull has scale
    { const hN = 220, hat = new THREE.InstancedMesh(new THREE.BoxGeometry(9, 9, 1.2), std(0x1b3a70, .35, .65, { envMap: env }), hN), rq = mulberry32(57);
      for (let i = 0; i < hN; i++) { const a = rq() * Math.PI * 2, z = (rq() - .5) * (L - 60), rh = V3(Math.cos(a), Math.sin(a), 0); m4.makeBasis(V3(-Math.sin(a), Math.cos(a), 0), V3(0, 0, 1), rh); m4.setPosition(rh.x * (R + .5), rh.y * (R + .5), z); hat.setMatrixAt(i, m4); } spin.add(hat); }
    // hull rings and stringers, service rails with crawlers
    const ribMat = std(0x7d8794, .4, .7, { envMap: env });
    { const seam = std(0x16305e, .35, .6, { envMap: env }); for (let j = 1; j < RINGS; j++) mesh(new THREE.TorusGeometry(R + .4, .9, 5, 160), seam, 0, 0, -L / 2 + L * j / RINGS, spin); }   // panel seams: the drum reads as one blue skin
    const crN = 40, cr = new THREE.InstancedMesh(new THREE.BoxGeometry(9, 5, 14), std(0xd9dde2, .4, .6, { envMap: env }), crN), crL = new THREE.InstancedMesh(new THREE.SphereGeometry(1.6, 6, 5), basic(0xffe9b0), crN);
    const rr = mulberry32(41); for (let i = 0; i < crN; i++) { const a = rr() * 7, z = -L / 2 + L * Math.floor(rr() * RINGS) / RINGS + 8; m4.makeRotationZ(a - Math.PI / 2).setPosition(Math.cos(a) * (R + 5), Math.sin(a) * (R + 5), z); cr.setMatrixAt(i, m4); m4.makeTranslation(Math.cos(a) * (R + 9), Math.sin(a) * (R + 9), z + 6); crL.setMatrixAt(i, m4); } spin.add(cr, crL);
    // ---- the two ends: a solar-skin end cap that turns with the drum, a ring radiator, and a dock hub on the axis that does not spin
    const capTex = canvasTex(makeCanvas(1024, 1024, (x, w) => {
      x.fillStyle = '#0b1424'; x.fillRect(0, 0, w, w); const c = w / 2;
      for (let rad = 34; rad < c; rad += 22) { const n = Math.max(6, Math.round(rad / 7)); for (let i = 0; i < n; i++) { const a0 = (i + (rad / 22 % 2) * .5) / n * Math.PI * 2, a1 = a0 + Math.PI * 2 / n * .9; x.fillStyle = (i + rad) % 3 ? '#1b3566' : '#21427a'; x.beginPath(); x.arc(c, c, rad + 19, a0, a1); x.arc(c, c, rad + 1, a1, a0, true); x.closePath(); x.fill(); } }
      x.strokeStyle = 'rgba(160,185,230,.35)'; x.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; x.beginPath(); x.moveTo(c + Math.cos(a) * 60, c + Math.sin(a) * 60); x.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c); x.stroke(); }
      x.fillStyle = '#59626e'; x.beginPath(); x.arc(c, c, 46, 0, 7); x.fill();
    }));
    capTex.anisotropy = 8;
    const capM = new THREE.MeshStandardMaterial({ map: capTex, roughness: .3, metalness: .6, envMap: env, envMapIntensity: .6 }), capSide = std(0x7d8794, .4, .7, { envMap: env });
    const steel = std(0xc9d0d8, .3, .85, { envMap: env }), dkSteel = std(0x59626e, .4, .7, { envMap: env });
    const radTex = canvasTex(makeCanvas(512, 64, (x, w, h) => { x.fillStyle = '#eef1f5'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(120,130,145,.45)'; x.lineWidth = 1.5; for (let i = 0; i < w; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } x.strokeStyle = 'rgba(160,170,185,.5)'; x.lineWidth = 2; for (const y of [16, 48]) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); } }));
    radTex.wrapS = THREE.RepeatWrapping; radTex.repeat.set(24, 1);
    const radMat = new THREE.MeshStandardMaterial({ map: radTex, roughness: .35, metalness: .7, envMap: env, side: THREE.DoubleSide });
    this.shields = []; this.navLights = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.z = s * (L / 2 + 34); G.add(e); this.shields.push(e);
      mesh(new THREE.CylinderGeometry(30, 34, 54, 40), dkSteel, 0, 0, -s * 4, e).rotation.x = Math.PI / 2;             // the neck and bearing between the turning cap and the still hub
      const cap = mesh(new THREE.CylinderGeometry(R + 2, R + 2, 6, 160, 1, false), [capSide, capM, capM], 0, 0, s * (L / 2 + 3), spin); cap.rotation.x = Math.PI / 2;
      mesh(new THREE.TorusGeometry(R + 3, 5, 10, 160), steel, 0, 0, s * (L / 2 + 3), spin);
      // ring radiator 76 m wide, on struts; it turns with the drum
      const ring = mesh(new THREE.RingGeometry(R + 8, R + 84, 160, 1), radMat, 0, 0, s * (L / 2 + 2), spin);
      { const uv = ring.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (i % 161) / 160, Math.floor(i / 161)); }
      const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(80, 2.4, 2.4), steel, 48); for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; m4.makeRotationZ(a).setPosition(Math.cos(a) * (R + 46), Math.sin(a) * (R + 46), s * (L / 2 + 1)); ribs.setMatrixAt(i, m4); } spin.add(ribs);
      // dock hub on the axis: collar, eight radial ports with nav lights, the axis port with its orange ring, antenna masts
      const hub = mesh(new THREE.CylinderGeometry(46, 64, 70, 40), steel, 0, 0, s * 58, e); hub.rotation.x = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(66, 66, 6, 40), dkSteel, 0, 0, s * 26, e).rotation.x = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(30, 30, 34, 32), dkSteel, 0, 0, s * 108, e).rotation.x = Math.PI / 2;
      mesh(new THREE.TorusGeometry(30, 3.4, 10, 48), basic(0xff9c3a), 0, 0, s * 126, e);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2; const pt = mesh(new THREE.CylinderGeometry(7, 7, 30, 12), steel, Math.cos(a) * 60, Math.sin(a) * 60, s * 60, e); pt.rotation.z = a - Math.PI / 2;
        { const pr = mesh(new THREE.TorusGeometry(7, .8, 6, 16), basic(0x9fe0ff), Math.cos(a) * 75.5, Math.sin(a) * 75.5, s * 60, e); pr.rotation.order = 'ZYX'; pr.rotation.set(0, Math.PI / 2, a); }
        const nl = mesh(new THREE.SphereGeometry(2.6, 8, 6), basic(i % 2 ? 0x7fe0a0 : 0xff5a4a), Math.cos(a) * 80, Math.sin(a) * 80, s * 60, e); this.navLights.push(nl);
        if (s > 0 && (i === 1 || i === 5)) { const f = makeFerry(env); f.scale.setScalar(1.3); f.position.set(Math.cos(a) * 96, Math.sin(a) * 96, s * 60); f.rotation.z = a; e.add(f); }   // ferries at two of the ports
      }
      for (const [x, y, h] of [[38, 38, 70], [-38, 38, 50], [0, -52, 90]]) { box(1.2, 1.2, h, steel, x, y, s * (93 + h / 2), e); mesh(new THREE.SphereGeometry(2, 8, 6), basic(0xff5a4a), x, y, s * (93 + h), e); }
      mesh(new THREE.CylinderGeometry(14, 3, 9, 20, 1, true), std(0xe9edf2, .4, .5, { side: THREE.DoubleSide }), -38, 38, s * 146, e).rotation.x = s * Math.PI / 2;
    }
    this.dockZ = L / 2 + 34 + 126;
    // ---- shipyard beside the dock: truss cradle with a ship fitting out, the 100 m fabrication sphere, a power satellite in build
    const yard = new THREE.Group(); yard.position.set(330, 120, L / 2 + 160); G.add(yard);
    const truss = std(0x8e98a4, .45, .7, { envMap: env }), hullW = std(0xe4e8ed, .3, .7, { envMap: env });
    for (const [x, y] of [[-70, -40], [70, -40], [-70, 40], [70, 40]]) box(5, 5, 300, truss, x, y, 0, yard);
    for (let z = -150; z <= 150; z += 50) { box(145, 4, 4, truss, 0, -40, z, yard); box(145, 4, 4, truss, 0, 40, z, yard); box(4, 84, 4, truss, -70, 0, z, yard); box(4, 84, 4, truss, 70, 0, z, yard); }
    const ship = mesh(new THREE.CapsuleGeometry(26, 150, 8, 24), hullW, 0, 0, 0, yard); ship.rotation.x = Math.PI / 2;
    mesh(new THREE.TorusGeometry(40, 5, 10, 32), hullW, 0, 0, 30, yard);
    mesh(new THREE.CylinderGeometry(10, 22, 30, 20), dkSteel, 0, 0, -115, yard).rotation.x = Math.PI / 2;
    for (let i = 0; i < 14; i++) mesh(new THREE.SphereGeometry(1.6, 6, 5), basic(0xfff1c4), (i % 2 ? 72 : -72), (i % 3 - 1) * 38, -150 + i * 22, yard);
    box(6, 6, 130, truss, 0, 0, -215, yard);
    mesh(new THREE.SphereGeometry(50, 32, 20), std(0xb9c2cc, .35, .8, { envMap: env }), -420, -330, L / 2 + 190, G); box(6, 6, 130, truss, -420, -330, L / 2 + 110, G);
    const sps = new THREE.Group(); sps.position.set(2400, 1500, L / 2 + 900); sps.rotation.set(.5, .3, .2); G.add(sps);
    const spsMat = new THREE.MeshStandardMaterial({ color: 0x1c3a6e, roughness: .3, metalness: .6, envMap: env }); for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if (i + j < 8) box(240, 3, 240, spsMat, (i - 2.5) * 250, 0, (j - 1.5) * 250, sps);
    box(1500, 8, 8, truss, 0, -8, 0, sps); box(8, 8, 1000, truss, 0, -8, 0, sps); mesh(new THREE.CylinderGeometry(60, 60, 6, 32), hullW, 0, -40, 0, sps);
    // ---- how the light gets in: sunlight falls on the side (the axis is square to the Sun)
    const rays = []; for (const zz of [-590, -350, -120, 120, 350, 590]) for (const yy of [-560, -280, 0, 280, 560]) { const xh = -Math.sqrt(R * R - yy * yy); rays.push(-5200, yy, zz, xh, yy, zz); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rays, 3));
    this.beams = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xffe7a6, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false })); G.add(this.beams);
    // ferries and tugs for scale
    this.craft = [];
    for (let i = 0; i < 5; i++) { const c = makeFerry(env); c.scale.setScalar(1.6); G.add(c); this.craft.push({ c, a: i * 1.3, r: 1300 + i * 170, z: L / 2 + 300 + i * 90, w: .05 + i * .012 }); }
    const lab = (lines, pos, acc, size = 150) => { const s = textSprite(lines, { size, accent: acc, w: 1080 }); s.position.copy(pos); s.material.depthTest = false; s.renderOrder = 20; G.add(s); return s; };   // labels are never cut by the hull
    this.mLabels = [
      lab(['48 light tunnels · 4 rows of 12', '4 m across, each under a 12 m collector · real sunbeams for 16 sun squares'], V3(-R - 1150, 380, -200), '#ffc760'),
      lab(['Solar skin', '99.9% of the outside · 840 MW · it powers the sky light'], V3(-R - 1050, -170, 250), '#7fa9e0'),
      lab(['End cap and dock hub', 'solar skin over bumpers, turns with the drum · only the hub does not spin'], V3(650, 620, L / 2 + 420), '#c9c2b6'),
      lab(['Ring radiator', '76 m wide, one round each end'], V3(-120, R + 420, L / 2 + 120), '#e9edf2'),
      lab(['Shipyard', 'ships and power satellites, built with lunar metal'], V3(900, -160, L / 2 + 360), '#9fe0ff'),
      lab(['Sunlight', 'axis parallel to the Earth’s · the Sun stays near the waist'], V3(1500, -R - 150, L / 2 + 150), '#fff3cf', 230),
    ];
    this.nameAt = V3(0, -R - 620, 0); this.labFn = lab; this.nameLabel = lab(['DAEDALUS · equatorial ring, 500 km', 'cylinder 1.66 km × 1.66 km · 1 rpm · 0.93 g · 10,000 people · 28 Mt', 'station design: Robert Kovacs (original)'], this.nameAt, '#ffc93c'); this.mLabels.push(this.nameLabel);

  }
  // INSIDE THE STATION (v7): you stand on the curved land; it rises on both sides and closes overhead 1.66 km away.
  // The land is continuous: towns, fields, woods and lakes. The light spine on the axis is the sky light, and a few
  // slim sunbeams come in through the light tunnels. The far end wall carries the oxygen works.
  _inside(env) {
    const I = new THREE.Group(); this.scene.add(I); this.inside = I; I.visible = false;
    const R = 825, L = 1660, RINGS = 14, PER = 60, r = mulberry32(88);
    const TW = 4096, TH = 2048, pxm = TW / (2 * Math.PI * R), pym = TH / L;
    // one plan of the land, used both for the painted ground and for the 3D houses and trees:
    // u = 0..1 round the hull (0 is under the arrivals hall), v = 0..1 along it (1 is the arrivals end)
    const towns = [[.0, .84, .085, .12, 'Harbour Town'], [1.0, .84, .085, .12, ''], [.30, .5, .07, .14, 'Scholars’ Town'], [.62, .2, .075, .13, 'Market Town']];
    const fieldsUV = [[.14, .24, .08, .92], [.40, .52, .5, .95], [.74, .9, .05, .6]], lakes = [[.52, .34, .05, .1], [.83, .78, .035, .07], [.2, .16, .03, .06]];
    const inTown = (u, v) => towns.some(([tu, tv, ru, rv]) => ((u - tu) / ru) ** 2 + ((v - tv) / rv) ** 2 < 1);
    const inLake = (u, v, m = 1) => lakes.some(([lu, lv, ru, rv]) => ((u - lu) / ru) ** 2 + ((v - lv) / rv) ** 2 < m);
    const wellAt = (u, v) => { const j = Math.floor(v * 4), cv = (j + .5) / 4, cu = Math.round(u * 12 - (j % 2) * .5) + (j % 2) * .5; return Math.abs(u * 12 - cu) * (2 * Math.PI * R / 12) < 14 && Math.abs(v - cv) * L < 14; };
    const landTex = canvasTex(makeCanvas(TW, TH, (x) => {
      x.fillStyle = '#62a04f'; x.fillRect(0, 0, TW, TH);
      const greens = ['#559649', '#6aa957', '#78b45f', '#5d9f52', '#86b962', '#4f8f55', '#71ad5a'];
      for (let i = 0; i < 5200; i++) { x.fillStyle = greens[Math.floor(r() * greens.length)]; x.globalAlpha = .35; x.beginPath(); x.ellipse(r() * TW, r() * TH, 14 + r() * 70, 10 + r() * 50, r() * 3, 0, 7); x.fill(); }
      x.globalAlpha = 1;
      // fields: striped plots (about 62 ha)
      for (const [u0, u1, v0, v1] of fieldsUV) for (let i = 0; i < 70; i++) {
        const px = (u0 + r() * (u1 - u0)) * TW, py = (v0 + r() * (v1 - v0)) * TH, w = 46 + r() * 70, h = 26 + r() * 44, c = ['#d9c56a', '#c9b455', '#b9c86a', '#e3d07d', '#a8c468', '#cdb85f'][i % 6];
        x.fillStyle = c; x.fillRect(px, py, w, h); x.strokeStyle = 'rgba(90,80,40,.25)'; x.lineWidth = 1; for (let s = 3; s < h; s += 4) { x.beginPath(); x.moveTo(px, py + s); x.lineTo(px + w, py + s); x.stroke(); }
      }
      // woodland: dark clusters of tree dots
      for (let i = 0; i < 26000; i++) { const u = r(), v = r(); if (inLake(u, v) || inTown(u, v)) continue; const d = Math.sin(u * 37 + v * 11) + Math.sin(u * 13 - v * 29); if (d < .7) continue; x.fillStyle = r() < .5 ? '#2f6d37' : '#3c7d3f'; x.beginPath(); x.arc(u * TW, v * TH, 1.6 + r() * 2.4, 0, 7); x.fill(); }
      // lakes with shores, and a stream
      for (const [lu, lv, ru, rv] of lakes) for (const ox of [0, -TW, TW]) { x.fillStyle = '#d9cfa4'; x.beginPath(); x.ellipse(lu * TW + ox, lv * TH, ru * TW + 6, rv * TH + 6, 0, 0, 7); x.fill(); const g = x.createRadialGradient(lu * TW + ox, lv * TH, 4, lu * TW + ox, lv * TH, ru * TW); g.addColorStop(0, '#3f8fbe'); g.addColorStop(1, '#63acd2'); x.fillStyle = g; x.beginPath(); x.ellipse(lu * TW + ox, lv * TH, ru * TW, rv * TH, 0, 0, 7); x.fill(); }
      x.strokeStyle = '#5aa9d0'; x.lineWidth = 7; x.beginPath(); x.moveTo(.52 * TW, .34 * TH); x.bezierCurveTo(.6 * TW, .5 * TH, .7 * TW, .6 * TH, .83 * TW, .78 * TH); x.stroke();
      // tram loops (one round each half) and lanes
      x.strokeStyle = 'rgba(238,232,215,.95)'; x.lineWidth = 5; for (const v of [.27, .73]) { x.beginPath(); x.moveTo(0, v * TH); x.lineTo(TW, v * TH); x.stroke(); }
      x.strokeStyle = 'rgba(230,224,205,.8)'; x.lineWidth = 2.5; for (let i = 0; i < 30; i++) { x.beginPath(); x.moveTo(i / 30 * TW, 0); x.bezierCurveTo(i / 30 * TW + 60, TH * .3, i / 30 * TW - 60, TH * .7, i / 30 * TW + 20, TH); x.stroke(); }
      // towns: streets, roofs with shadows
      for (const [tu, tv, ru, rv] of towns) {
        x.strokeStyle = 'rgba(225,220,205,.9)'; x.lineWidth = 2; for (let k = -4; k <= 4; k++) { x.beginPath(); x.moveTo((tu - ru) * TW, (tv + k / 5 * rv) * TH); x.lineTo((tu + ru) * TW, (tv + k / 5 * rv) * TH); x.stroke(); x.beginPath(); x.moveTo((tu + k / 5 * ru) * TW, (tv - rv) * TH); x.lineTo((tu + k / 5 * ru) * TW, (tv + rv) * TH); x.stroke(); }
        for (let i = 0; i < 900; i++) { const a = r() * 7, d = Math.sqrt(r()); const px = (tu + Math.cos(a) * d * ru) * TW, py = (tv + Math.sin(a) * d * rv) * TH, w = 5 + r() * 8, h = 5 + r() * 7; x.fillStyle = 'rgba(30,50,30,.35)'; x.fillRect(px + 2, py + 2, w, h); x.fillStyle = r() < .3 ? '#d98f70' : r() < .5 ? '#e9e2d0' : '#f6f2e8'; x.fillRect(px, py, w, h); }
      }
      // the 48 light tunnels open in the ground as small glass roundels inside a planted ring
      for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) for (const ox of [0, -TW, TW]) {
        const cx = ((i + (j % 2) * .5) / 12) * TW + ox, cy = (j + .5) / 4 * TH;
        x.fillStyle = 'rgba(236,230,214,.95)'; x.beginPath(); x.arc(cx, cy, 9, 0, 7); x.fill(); x.fillStyle = '#fffbe6'; x.beginPath(); x.arc(cx, cy, 3.5, 0, 7); x.fill();
      }
    }));
    landTex.wrapS = THREE.RepeatWrapping; landTex.anisotropy = 16;
    // plan (u, v) -> scene: u = 0 is at the bottom of the drum (under the arrivals hall), v = 1 is the arrivals end (+Z)
    const at = (u, v, h = 0) => { const a = -Math.PI / 2 + u * Math.PI * 2; return { a, pos: V3(Math.cos(a) * (R - h), Math.sin(a) * (R - h), -L / 2 + v * L) }; };
    { const N = 240, pos = [], uv = [], ix = []; for (let i = 0; i <= N; i++) for (const v of [0, 1]) { const w = at(i / N, v).pos; pos.push(w.x, w.y, w.z); uv.push(i / N, 1 - v); }
      for (let i = 0; i < N; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
      I.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: landTex, side: THREE.DoubleSide }))); }
    const uH = 0, vEnd = 1, P = (du, vFromEnd, h = 0) => at(du, 1 - vFromEnd, h);
    // ---- the light spine: frosted glass round a mirror core, ribbed, with a soft halo; tie rods to both end walls
    const spine = mesh(new THREE.CylinderGeometry(35, 35, L, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0xfffbea, fog: false }), 0, 0, 0, I); spine.rotation.x = Math.PI / 2;
    const ribs = new THREE.InstancedMesh(new THREE.TorusGeometry(35.7, .9, 6, 40), basic(0xd9d2b8), 57), m4 = new THREE.Matrix4(); for (let j = 0; j < 57; j++) { m4.makeTranslation(0, 0, -L / 2 + L * j / 56); ribs.setMatrixAt(j, m4); } I.add(ribs);
    for (const [rr, op] of [[50, .18], [74, .07]]) { const gl = mesh(new THREE.CylinderGeometry(rr, rr, L, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3c9, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), 0, 0, 0, I); gl.rotation.x = Math.PI / 2; }
    // The 48 sunbeams. Each rises from its tunnel to a fixed mirror on the spine, which sends it down to a sun square.
    // Three tunnels 120 degrees apart feed one square by turns, so each of the 16 squares is lit all through the orbital day.
    const beamM = new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: .17, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const shN = 48 + 16, shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), beamM, shN);
    const mirrors = new THREE.InstancedMesh(new THREE.CylinderGeometry(14.5, 14.5, 1.2, 20), new THREE.MeshBasicMaterial({ color: 0xfffdf2, fog: false }), 48);
    const sqM = new THREE.MeshBasicMaterial({ color: 0xfff6cf, fog: false }), squares = new THREE.InstancedMesh(new THREE.BoxGeometry(12, .3, 12), sqM, 16), rims = new THREE.InstancedMesh(new THREE.BoxGeometry(15, .2, 15), new THREE.MeshBasicMaterial({ color: 0xd9cfa4 }), 16);
    { let k = 0, kq = 0; const q = new THREE.Quaternion(), up = V3(0, 1, 0);
      const beam = (p0, p1, r0) => { const d = p1.clone().sub(p0), len = d.length(); q.setFromUnitVectors(up, d.normalize()); m4.compose(p0.clone().add(p1).multiplyScalar(.5), q, V3(r0, len, r0)); shafts.setMatrixAt(k++, m4); };
      for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) {
        const u = (i + (j % 2) * .5) / 12, v = (j + .5) / 4, w = at(u, v, 0), dir = w.pos.clone().setZ(0).normalize(), sp = V3(dir.x * 37, dir.y * 37, w.pos.z);
        beam(w.pos, sp, 2.4); q.setFromUnitVectors(up, dir); m4.compose(V3(dir.x * 36, dir.y * 36, w.pos.z), q, V3(1, 1, 1)); mirrors.setMatrixAt(i + j * 12, m4);
        if (i < 4) {                                                 // one sun square for tunnels i, i + 4 and i + 8 of this row
          const g = at(u + .045, v + .035, 0), gd = g.pos.clone().setZ(0).normalize(); beam(sp, g.pos, 4);
          q.setFromUnitVectors(up, gd.clone().negate()); m4.compose(g.pos.clone().addScaledVector(gd, -.5), q, V3(1, 1, 1)); squares.setMatrixAt(kq, m4); m4.compose(g.pos.clone().addScaledVector(gd, -.3), q, V3(1, 1, 1)); rims.setMatrixAt(kq++, m4);
        }
      } }
    I.add(mirrors, rims, squares);
    { const bN = 10, hullB = new THREE.InstancedMesh(new THREE.BoxGeometry(5, .8, 1.7), std(0xf2ede2, .6), bN), sail = new THREE.InstancedMesh(new THREE.ConeGeometry(1.9, 6, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), bN), q = new THREE.Quaternion(), up = V3(0, 1, 0), rb = mulberry32(7);
      for (let i = 0; i < bN; i++) { const [lu, lv, ru, rv] = lakes[i % lakes.length], a = rb() * 6.283, d = Math.sqrt(rb()) * .7, w = at(lu + Math.cos(a) * d * ru, lv + Math.sin(a) * d * rv, 0), inw = w.pos.clone().setZ(0).normalize().negate();
        q.setFromUnitVectors(up, inw); m4.compose(w.pos.clone().addScaledVector(inw, .5), q, V3(1, 1, 1)); hullB.setMatrixAt(i, m4); m4.compose(w.pos.clone().addScaledVector(inw, 4), q, V3(1, 1, .25)); sail.setMatrixAt(i, m4); }
      I.add(hullB, sail); }
    I.add(shafts);
    // ---- end walls: the oxygen works. Rings of algae tubes (dark, glassy) alternate with greenhouse decks (pale)
    const wallTex = canvasTex(makeCanvas(2048, 2048, (x, w) => {
      const c = w / 2; x.fillStyle = '#6aa457'; x.fillRect(0, 0, w, w);
      for (let i = 0; i < 44; i++) {
        const rad = c * (1 - i / 44), algae = i % 2 === 0;
        x.beginPath(); x.arc(c, c, rad, 0, 7); x.fillStyle = algae ? ['#4c9f64', '#47966a', '#55a862'][i % 3] : ['#a6d694', '#98cd8a', '#b3dda0'][i % 3]; x.fill();
        if (!algae) { x.strokeStyle = 'rgba(120,150,110,.5)'; x.lineWidth = 1; const n = Math.round(rad / 5); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; x.beginPath(); x.moveTo(c + Math.cos(a) * rad, c + Math.sin(a) * rad); x.lineTo(c + Math.cos(a) * (rad - c / 44), c + Math.sin(a) * (rad - c / 44)); x.stroke(); } }
        else { x.strokeStyle = 'rgba(150,230,190,.35)'; x.lineWidth = 2; x.beginPath(); x.arc(c, c, rad - c / 88, 0, 7); x.stroke(); }
      }
      x.strokeStyle = 'rgba(240,245,238,.8)'; x.lineWidth = 5; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; x.beginPath(); x.moveTo(c + Math.cos(a) * 70, c + Math.sin(a) * 70); x.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c); x.stroke(); }   // lifts
      x.fillStyle = '#e4e9e6'; x.beginPath(); x.arc(c, c, 86, 0, 7); x.fill(); x.fillStyle = '#b9c6c8'; x.beginPath(); x.arc(c, c, 60, 0, 7); x.fill(); x.fillStyle = '#fff6da'; x.beginPath(); x.arc(c, c, 44, 0, 7); x.fill();
    }));
    wallTex.anisotropy = 16;
    for (const s of [-1, 1]) {
      const wall = mesh(new THREE.CircleGeometry(R, 160), new THREE.MeshBasicMaterial({ map: wallTex }), 0, 0, s * L / 2, I); wall.rotation.y = s > 0 ? Math.PI : 0;
      const tor = new THREE.InstancedMesh(new THREE.TorusGeometry(1, .006, 6, 120), new THREE.MeshBasicMaterial({ color: 0xf2f6ee }), 22); for (let i = 0; i < 22; i++) { const rad = R * (1 - (i * 2 + 1) / 44); m4.makeScale(rad, rad, rad * 1.2).setPosition(0, 0, s * (L / 2 - 4)); tor.setMatrixAt(i, m4); } I.add(tor);
      mesh(new THREE.CylinderGeometry(40, 46, 30, 32), new THREE.MeshBasicMaterial({ color: 0xdfe5e2 }), 0, 0, s * (L / 2 - 15), I).rotation.x = Math.PI / 2;
    }
    // ---- houses and trees standing on the land round the whole drum near the arrivals end (shaded per face, so they
    // read correctly whichever way "up" points), placed from the same plan as the painted ground
    const shadeBox = (top, side, dark) => { const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), c = [], n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const ny = n.getY(i), col = ny > .5 ? top : (Math.abs(n.getX(i)) > .5 ? side : dark); c.push(...col); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
    const vcol = new THREE.MeshBasicMaterial({ vertexColors: true });
    const winTex = canvasTex(makeCanvas(64, 64, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#5d6f80'; for (let yy = 8; yy < 64; yy += 20) for (let xx = 6; xx < 64; xx += 15) x.fillRect(xx, yy, 8, 10); })), winMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: winTex });
    const shadeBall = () => asset('crown0');                       // tree crowns modelled and shaded in Blender
    const HN = 2600, walls = new THREE.InstancedMesh(shadeBox([1, 1, 1], [.78, .76, .72], [.58, .57, .55]), winMat, HN), roofs = new THREE.InstancedMesh(shadeBox([.95, .62, .48], [.72, .44, .34], [.6, .36, .28]), vcol, HN);
    const q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(); let hk = 0;
    const orient = (a) => q.setFromEuler(e.set(0, 0, a + Math.PI / 2));   // local +Y points to the axis
    for (let i = 0; i < 9000 && hk < HN; i++) {
      const u = r(), v = r(); if (!inTown(u, v) || wellAt(u, v) || inLake(u, v, 1.3)) continue;
      const w = at(u, v), dz = Math.abs(w.pos.z - (vEnd ? L / 2 : -L / 2)); if (dz > 980) continue;
      if (Math.abs(((u - uH + 1.5) % 1) - .5) * 2 * Math.PI * R < 14 && dz < 420) continue;                       // keep the avenue clear
      const bw = 9 + r() * 9, bd = 9 + r() * 9, bh = 3.4 + Math.floor(r() * 4) * 3.2; orient(w.a);
      m4.compose(at(u, v, bh / 2).pos, q, V3(bw, bh, bd)); walls.setMatrixAt(hk, m4); walls.setColorAt(hk, col.setHSL(.1, .15, .82 + r() * .14));
      m4.compose(at(u, v, bh + .5).pos, q, V3(bw + 1.2, 1, bd + 1.2)); roofs.setMatrixAt(hk, m4); roofs.setColorAt(hk, col.setHSL(r() < .35 ? .04 : .1, r() < .35 ? .5 : .1, r() < .35 ? .62 : .86)); hk++;
    }
    walls.count = roofs.count = hk; I.add(walls, roofs);
    const TN = 5200, crown = shadeBall(), trees = new THREE.InstancedMesh(crown, vcol, TN); let tk = 0;
    for (let i = 0; i < 30000 && tk < TN; i++) {
      const u = r(), v = r(); if (wellAt(u, v) || inLake(u, v, 1.1)) continue; const w = at(u, v), dz = Math.abs(w.pos.z - (vEnd ? L / 2 : -L / 2)); if (dz > 1100) continue;
      const town = inTown(u, v), d = Math.sin(u * 37 + v * 11) + Math.sin(u * 13 - v * 29); if (!town && d < .7 && r() > .12) continue; if (town && r() > .2) continue;
      if (Math.abs(((u - uH + 1.5) % 1) - .5) * 2 * Math.PI * R < 9 && dz < 420) continue;
      const s = 3 + r() * 4.5; orient(w.a); m4.compose(at(u, v, s * 1.05).pos, q, V3(s, s * 1.25, s)); trees.setMatrixAt(tk, m4); trees.setColorAt(tk, col.setHSL(.3 + r() * .06, .42, .24 + r() * .16)); tk++;
    }
    trees.count = tk; I.add(trees);
    // ---- the arrivals end, in detail: hall, lift shaft, avenue with blossom trees and lamps, people, a pond, the tram
    const town = new THREE.Group(); I.add(town); const up = V3(0, 1, 0), zE = L / 2, zin = -1;
    town.position.set(0, -R, zE);
    // inside `town`, +Y is up (towards the axis), -Z runs away from the end wall along the avenue
    const lit = (c) => new THREE.MeshBasicMaterial({ color: c });
    box(52, 13, 22, lit(0xf2f4f6), 0, 6.5, -14, town); box(54, 1, 24, lit(0xcfd6dc), 0, 13.4, -14, town); box(44, 6, .5, lit(0x9fd8f5), 0, 5, -25.4, town);
    for (let i = -3; i <= 3; i++) box(.6, 9, .6, lit(0xdfe5ea), i * 6.8, 4.5, -26.4, town);
    box(60, .5, 14, lit(0xe6e1d4), 0, .25, -34, town);
    mesh(new THREE.CylinderGeometry(3.2, 3.2, R - 60, 12), lit(0xe9eef2), 0, (R - 60) / 2 + 13, -6, town);
    this.liftCar = box(5.4, 6.5, 5.4, lit(0xffd27a), 0, 20, -9.5, town);
    const grassTex = canvasTex(makeCanvas(256, 256, (x) => { x.fillStyle = '#63a24f'; x.fillRect(0, 0, 256, 256); const q2 = mulberry32(2); for (let i = 0; i < 5000; i++) { x.fillStyle = ['#588f47', '#6fae58', '#7ab862', '#4f8a44'][i % 4]; x.fillRect(q2() * 256, q2() * 256, 2, 3); } for (let i = 0; i < 120; i++) { x.fillStyle = ['#f6f2e8', '#f1d9e4', '#ffe9a0'][i % 3]; x.fillRect(q2() * 256, q2() * 256, 2, 2); } })); grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping; grassTex.repeat.set(10, 60);
    const lawn = mesh(new THREE.PlaneGeometry(64, 520), new THREE.MeshBasicMaterial({ map: grassTex }), 0, .08, -300, town); lawn.rotation.x = -Math.PI / 2;
    const paveTex = canvasTex(makeCanvas(128, 128, (x) => { x.fillStyle = '#e6e0d0'; x.fillRect(0, 0, 128, 128); x.strokeStyle = 'rgba(150,140,120,.5)'; for (let i = 0; i <= 128; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); } })); paveTex.wrapS = paveTex.wrapT = THREE.RepeatWrapping; paveTex.repeat.set(3, 150);
    const ave = mesh(new THREE.PlaneGeometry(10, 520), new THREE.MeshBasicMaterial({ map: paveTex }), 0, .12, -300, town); ave.rotation.x = -Math.PI / 2;
    const pond = mesh(new THREE.CircleGeometry(26, 40), lit(0x5fa9d2), 46, .1, -120, town); pond.rotation.x = -Math.PI / 2; const shore = mesh(new THREE.RingGeometry(26, 28.5, 40), lit(0xd9cfa4), 46, .11, -120, town); shore.rotation.x = -Math.PI / 2;
    const bl = new THREE.InstancedMesh(crown, vcol, 120), bt = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .26, 1, 6), lit(0x6a4f3c), 120), lamp = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .09, 1, 6), lit(0x3a4046), 40), lampH = new THREE.InstancedMesh(new THREE.SphereGeometry(.35, 8, 6), lit(0xfff3c9), 40);
    for (let i = 0; i < 120; i++) { const sd = i % 2 ? 1 : -1, z = -44 - (i >> 1) * 8, s = 1.65 + (i * 7 % 5) * .1; m4.compose(V3(sd * 9.6, 4.3, z), q.identity(), V3(s, s * .95, s)); bl.setMatrixAt(i, m4); bl.setColorAt(i, col.setHSL(.94 + (i % 3) * .015, .7, .8 + (i % 4) * .025)); m4.compose(V3(sd * 9.6, 1.5, z), q, V3(1, 3, 1)); /* blossom trees on the lawns, clear of the lamps and the walkway */ bt.setMatrixAt(i, m4); }
    for (let i = 0; i < 40; i++) { const sd = i % 2 ? 1 : -1, z = -40 - (i >> 1) * 24; m4.compose(V3(sd * 5.4, 2.1, z), q, V3(1, 4.2, 1)); lamp.setMatrixAt(i, m4); m4.makeTranslation(sd * 5.4, 4.3, z); lampH.setMatrixAt(i, m4); }
    town.add(bl, bt, lamp, lampH);
    const pc = [0x2f4b6e, 0x8c3b3b, 0x3b6e4f, 0x6b5b8c, 0xc08a3e, 0x4a4f55, 0xd9d2c4]; this.walkers = [];
    for (let i = 0; i < 26; i++) { const g = new THREE.Group(); { const bm = lit(pc[i % pc.length]); bm.vertexColors = true; bm.color.multiplyScalar(1.5); const hm = lit(0xe6c3a0); hm.vertexColors = true; const b = mesh(asset('person1'), bm, 0, .85, 0, g), hd = mesh(asset('head'), hm, 0, 1.68, 0, g); if (i % 2 === 0) b.rotation.y = hd.rotation.y = Math.PI; } g.position.set((i % 5 - 2) * 1.5 + (i % 2 ? .4 : -.3), .1, -34 - i * 9.5); town.add(g); this.walkers.push({ g, v: (i % 2 ? 1 : -1) * (1.1 + (i % 3) * .2) }); }
    for (let i = 0; i < 10; i++) { box(2.2, .12, .5, lit(0x8a6a4a), (i % 2 ? 1 : -1) * 6.2, .5, -60 - (i >> 1) * 46, town); }
    this.tram = new THREE.Group(); town.add(this.tram);
    for (let c = 0; c < 3; c++) { const car = mesh(new THREE.CapsuleGeometry(1.5, 9, 6, 12), lit(0xf3f6f9), 0, 1.9, c * 13.5, this.tram); car.rotation.x = Math.PI / 2; box(3.05, .9, 9, lit(0x1b2a38), 0, 2.3, c * 13.5, this.tram); box(.3, .2, 40, lit(0x55c3ff), 0, .9, 13.5, this.tram); }
    box(.5, .12, 700, lit(0xcfd4d8), -20, .15, -330, town);
    this.inSign = textSprite(['Harbour Town', 'arrivals hall · the lift comes down the end wall from the dock'], { size: 4.2, accent: '#ffc93c', w: 1100 }); this.inSign.position.set(0, 19, -28); this.inSign.material.fog = false; town.add(this.inSign);
    this.townG = town; this.townUp = up; this.zin = zin;
    // light clouds near the axis
    const cloudTex = canvasTex(makeCanvas(256, 128, (x) => { for (let i = 0; i < 16; i++) { const cx = 40 + r() * 176, cy = 44 + r() * 40, rad = 22 + r() * 30, g = x.createRadialGradient(cx, cy, 2, cx, cy, rad); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); } }));
    this.clouds = []; for (let i = 0; i < 14; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: .55, depthWrite: false, fog: false })); const a = r() * 7, d = 150 + r() * 260; sp.position.set(Math.cos(a) * d, Math.sin(a) * d, -L / 2 + 150 + r() * (L - 300)); const s = 160 + r() * 200; sp.scale.set(s, s * .5, 1); I.add(sp); this.clouds.push({ sp, a, d, w: .01 + r() * .015 }); }
    const labs = [
      [['Sky light on the spine', 'sun-spectrum lamps · 10,000 lux at midday'], V3(-150, 60, zE + zin * 620), 46],
      [['Oxygen works on the end wall', 'algae rings and greenhouse decks · no homes there'], V3(up.x * -300 + 260, up.y * -300, -zE + zin * -40), 70],
      [['Sun squares', '48 tunnels of 4 m feed 16 squares of real sunshine, 12 m across'], P(.13, .22, 60).pos, 38],
      [['The land closes overhead', '1.66 km across · 0.93 g on the curved wall'], P(.5, .45, 120).pos, 64],
    ];
    // Night: the spine dims to moonlight, the sunbeams and sun squares go dark, the lamps on the avenue stay lit.
    { const seen = new Set([spine.material, beamM, sqM, lampH.material]); this.inMats = [];
      I.traverse((o) => { if (o.isSprite || !o.material) return; for (const m of [].concat(o.material)) if (m.color && !seen.has(m)) { seen.add(m); this.inMats.push([m, m.color.clone()]); } });
      this.inLight = { spine: spine.material, beam: beamM, sq: sqM, lamp: lampH.material, lampBase: lampH.material.color.clone() }; this.dayK = -1; }
    this.inLabels = labs.map(([lines, pos, size]) => { const s = textSprite(lines, { size, accent: '#ffc93c', w: 1100 }); s.position.copy(pos); s.material.fog = false; I.add(s); return s; });
  }
  /** The station keeps Universal Time: sky light from 07:00 to 21:00, dawn from 05:00, dusk to 23:00, moonlight in between. */
  setStationTime(utcMs) {
    const h = ((utcMs / 3600e3) % 24 + 24) % 24, k = smooth(clamp(Math.min((h - 5) / 2, (23 - h) / 2), 0, 1));
    this.clock = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
    if (this.kind !== 'inside-meridian' || Math.abs(k - this.dayK) < .003) return; this.dayK = k;
    const tr = lerp(.15, 1, k), tg = lerp(.2, 1, k), tb = lerp(.36, 1, k), dusk = 4 * k * (1 - k);
    for (const [m, c] of this.inMats) m.color.setRGB(c.r * tr * (1 + .25 * dusk), c.g * tg, c.b * tb);
    const L = this.inLight; L.spine.color.setRGB(lerp(.42, 1, k) + .1 * dusk, lerp(.5, .98, k), lerp(.74, .92, k) - .1 * dusk); L.beam.opacity = .17 * k; L.sq.color.setRGB(lerp(.2, 1, k), lerp(.24, .96, k), lerp(.36, .81, k));
    L.lamp.color.copy(L.lampBase).multiplyScalar(lerp(2.4, 1, k));
    if (this.inFog) this.inFog.color.setRGB(lerp(.035, .81, k), lerp(.06, .9, k), lerp(.13, .93, k)); this.scene.background.copy(this.inFog.color);
    for (const c of this.clouds) c.sp.material.color.setScalar(lerp(.28, 1, k));
  }
  warmExtra(renderer) { const f = this.scene.fog; this.scene.fog = new THREE.Fog(0xcfe6ee, 900, 5600); renderer.compile(this.scene, this.camera); this.scene.fog = f; }
  enter(leg, info) {
    this.leg = leg; this.info = info; this.kind = info.kind; this.t = 0; this.camInit = false; this.dayK = -1;
    const inside = this.kind === 'inside-meridian';
    this.l5.visible = !inside; this.inside.visible = inside; this.sp1o.visible = !inside;
    this.scene.fog = inside ? (this.inFog || (this.inFog = new THREE.Fog(0xcfe6ee, 900, 5600))) : null; this.scene.background.set(inside ? 0xcfe6ee : 0x01040a);
    this.camera.fov = inside ? 62 : 40; this.camera.near = inside ? .5 : 1;
    // the station's axis is square to the Sun: here the Sun is toward -X and the Earth is below
    const sd = V3(-1, .12, .06).normalize();
    this.sunL.position.copy(sd).multiplyScalar(5000); this.sunL.target.position.set(0, 0, 0);
    this.sunSpr.position.copy(sd).multiplyScalar(1.2e6); this.sunSpr.scale.setScalar(1.5e5); this.sunSpr.visible = !inside;
    if (info.stationName && info.stationName !== this.shownName) {      // all six stations are the same design; only the name changes
      this.shownName = info.stationName; const i = this.mLabels.indexOf(this.nameLabel); this.meridian.remove(this.nameLabel); this.nameLabel.material.map.dispose();
      this.nameLabel = this.labFn([`${info.stationName.toUpperCase()} · equatorial ring, 500 km`, 'cylinder 1.66 km × 1.66 km · 1 rpm · 0.93 g · 10,000 people · 28 Mt', 'station design: Robert Kovacs (original)'], this.nameAt, '#ffc93c'); this.mLabels[i] = this.nameLabel;
    }
  }
  setDaylight() { }
  update(dt, p) {
    this.t += dt;
    const k = this.kind; let want, look, phase = '', ref = null;
    this.mSpin.rotation.z += dt * 1 * 2 * Math.PI / 60 * 3;               // the drum and its end caps spin at 1 rpm (shown 3x); the dock hubs do not
    this.earth.rotation.x += dt * .004;                                    // the ground slides by below: one orbit takes 94.6 minutes
    for (const c of this.craft) { c.a += dt * c.w; c.c.position.set(Math.cos(c.a) * c.r, Math.sin(c.a * .7) * 300, c.z + Math.sin(c.a) * 200); c.c.rotation.y = -c.a; }
    for (let i = 0; i < this.navLights.length; i++) this.navLights[i].visible = ((this.t * 1.5 + i * .37) % 1) < .6;
    if (k === 'dock-station') {
      // the SP-1/O comes up along the station's axis and docks nose-first at the axis port on the dock hub
      const dockZ = this.dockZ, a = smooth(seg(p, 0, .8)), pos = V3(0, lerp(-900, 0, smooth(seg(p, 0, .5))), lerp(6200, dockZ + 42, a));
      this.sp1o.position.copy(pos); this.sp1o.quaternion.setFromUnitVectors(V3(1, 0, 0), V3(0, lerp(.14, 0, smooth(seg(p, 0, .5))), -1).normalize());
      phase = p < .55 ? 'SP-1/O climbing to the station · final approach along its axis' : p < .82 ? 'Docking at the axis port on the hub (the hub does not spin)' : 'Docked · the lift goes down the end wall to Harbour Town';
      const orbit = this.t * .09;
      if (p < .45) { const a2 = .8 + orbit * .4; want = V3(-4700 * Math.sin(a2), 2500, 4700 * Math.cos(a2) + 200); look = V3(0, -260, 60); }
      else if (p < .85) { want = V3(330, 430, pos.z + 360); look = V3(0, -40, (dockZ + pos.z) / 2); ref = pos; }   // the close shot rides with the spaceplane
      else { want = V3(-3300, 2500, 3500); look = V3(0, -200, 100); }
      this.beams.material.opacity = .09 + .03 * Math.sin(this.t * 2);
      for (const l of this.mLabels) l.visible = p < .45 || p > .85;
    } else if (k === 'inside-meridian') {
      // down the end-wall lift, out on to the avenue, then a slow rise to take in the whole drum
      const R = 825, L = 1660, d = smooth(seg(p, 0, .3)), walk = smooth(seg(p, .3, .66)), rise = smooth(seg(p, .66, 1));
      const night = this.dayK < .35;
      phase = p < .3 ? 'Lift down the end wall from the dock · weight builds to 0.93 g' : p < .66 ? (night ? 'Harbour Town at night · the spine dims to moonlight' : 'Harbour Town · daylight from the light spine') : (night ? 'The land closes overhead in the moonlight' : 'The land rises on both sides and closes overhead');
      this.liftCar.position.y = lerp(R - 90, 9, d);
      this.tram.position.set(-20, 0, -660 + ((this.t * 16) % 620));
      for (const w of this.walkers) { w.g.position.z += w.v * dt; if (w.g.position.z < -300) w.g.position.z = -34; if (w.g.position.z > -34) w.g.position.z = -300; w.g.position.y = .1 + Math.abs(Math.sin(this.t * 6 + w.g.position.z)) * .04; }
      for (const c of this.clouds) { c.a += dt * c.w; c.sp.position.x = Math.cos(c.a) * c.d; c.sp.position.y = Math.sin(c.a) * c.d; }
      want = V3(9 - 8.4 * d, lerp(-260, -R + 3.4, d) + rise * 170, L / 2 - 44 - 60 * walk - 170 * rise);
      look = V3(0, lerp(-120, -R + 250, d) + rise * 260, -L / 2);
      for (const l of this.inLabels) l.visible = p > .7;
    }
    // smoothing in the frame of what the shot follows (the spaceplane in the close docking shot, else the station), so a
    // moving subject never shudders on screen; when the frame changes, the camera does not move
    const R = ref || V3(), wOff = want.clone().sub(R), lOff = look.clone().sub(R);
    const rk = ref ? 'craft' : 'world';
    if (!this.camInit) { this.camOff = wOff.clone(); this.lookOff = lOff.clone(); this.camRef = R.clone(); this.refKind = rk; this.camInit = true; }
    if (this.refKind !== rk) { const d = this.camRef.clone().sub(R); this.camOff.add(d); this.lookOff.add(d); this.refKind = rk; }
    this.camRef.copy(R);
    this.camOff.lerp(wOff, 1 - Math.exp(-dt * 1.6)); this.lookOff.lerp(lOff, 1 - Math.exp(-dt * 2.2));
    this.camera.position.copy(R).add(this.camOff); this.lookS = R.clone().add(this.lookOff); this.camera.lookAt(this.lookS);
    this.st = { phase };
  }
  telemetry() { return { phase: this.st?.phase || '', clock: this.clock || '', night: this.dayK < .35 }; }
}
