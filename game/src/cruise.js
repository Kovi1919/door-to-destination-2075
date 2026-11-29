// IN FLIGHT: the aircraft itself, seen from alongside at its cruise height. It fills the gap between the take-off at
// the airport and the arc drawn on the globe. The Earth is at true size below (6,371 km radius), with a cloud deck
// 11 km up, so the curve of the horizon and the colour of the sky are right for the height: deep blue at 17 km
// (QSA-2075), near black at 26 km (HX-5), black with stars on the SP-1's arc and on the climb to the stations.
// The ground speed is slowed for the eye; the clock in the corner is the real one. Units: metres.
import * as THREE from 'three';
import { V3, clamp, lerp, smooth, mulberry32, makeCanvas, canvasTex, DEG } from './util.js';
import { makeHX5, makeQSA, makeSP1 } from './vehicles.js';
import { earthTexture } from './space.js';

const RE = 6.371e6;
const SKY_VS = `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const SKY_FS = `uniform vec3 uTop; uniform vec3 uHor; uniform float uDip; uniform float uBand; uniform vec3 uSun; uniform float uDay; varying vec3 vD;
void main(){ vec3 d = normalize(vD); float e = asin(clamp(d.y, -1., 1.)) + uDip;
  vec3 c = mix(uHor, uTop, pow(smoothstep(0., uBand, e), .55));
  float s = max(dot(d, normalize(uSun)), 0.); c += vec3(1., .95, .85) * uDay * (smoothstep(.9994, .9998, s) * 7. + pow(s, 300.) * .8 + pow(s, 14.) * .1);
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const dirOf = (lat, lon) => V3(Math.cos(lat * DEG) * Math.cos(lon * DEG), Math.sin(lat * DEG), -Math.cos(lat * DEG) * Math.sin(lon * DEG));   // where (lat, lon) sits on a three.js sphere with an equirectangular map

export class CruiseScene {
  constructor(ctx) {
    this.ctx = ctx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(38, 1, 2, 3e7);
    const S = this.scene, env = ctx.env, r = mulberry32(19);
    S.background = new THREE.Color(0x000004);
    this.sunDir = V3(-.42, .62, .66).normalize();
    this.skyU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uDip: { value: 0 }, uBand: { value: .4 }, uSun: { value: this.sunDir.clone() }, uDay: { value: 1 } };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1.2e7, 48, 24), new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false }));
    this.sky.renderOrder = -10; this.sky.frustumCulled = false; S.add(this.sky);
    { const n = 1600, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const v = V3(r() - .5, r() - .5, r() - .5).normalize().multiplyScalar(1.1e7); p.set([v.x, v.y, v.z], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfdcf2, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, depthTest: false })); this.stars.renderOrder = -9; this.stars.frustumCulled = false; S.add(this.stars); }
    this.sunL = new THREE.DirectionalLight(0xfff6e6, 3); this.sunL.position.copy(this.sunDir).multiplyScalar(1000); S.add(this.sunL);
    this.hemi = new THREE.HemisphereLight(0x6f9fe0, 0xa9c4e8, .9); S.add(this.hemi);              // sky above, earthshine from below
    // ---- the Earth below, at true size: the map, a fine ground grain so nearby ground is not a flat colour, a cloud deck, the air's glow
    this.earthG = new THREE.Group(); S.add(this.earthG);
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(RE, 256, 128), new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: .85 })); this.earthG.add(this.earth);
    const grain = canvasTex(makeCanvas(512, 512, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { x.fillStyle = r() < .5 ? `rgba(10,24,30,${.05 + r() * .12})` : `rgba(235,240,225,${.04 + r() * .1})`; x.beginPath(); x.ellipse(r() * w, r() * h, 3 + r() * 26, 2 + r() * 12, r() * 3, 0, 7); x.fill(); } }));
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(360, 180);
    this.earth.add(new THREE.Mesh(new THREE.SphereGeometry(RE + 150, 192, 96), new THREE.MeshStandardMaterial({ map: grain, transparent: true, depthWrite: false, roughness: 1 })));
    // weather systems: clumps of soft puffs, drawn sharp and then softened in one pass (a blur per puff would stall the graphics card)
    const puffs = makeCanvas(1024, 512, (x, w, h) => {
      x.clearRect(0, 0, w, h);
      for (let c = 0; c < 150; c++) { const cx = r() * w, cy = r() * h, n = 6 + Math.floor(r() * 26), sp = 10 + r() * 55;
        for (let i = 0; i < n; i++) { const px = cx + (r() - .5) * sp * 2.4, py = cy + (r() - .5) * sp, s = 2.5 + r() * 13, a = .25 + r() * .5, e = 1 + r(), ro = r() * 3;
          for (const ox of (px < 60 ? [0, w] : px > w - 60 ? [0, -w] : [0])) for (const oy of (py < 40 ? [0, h] : py > h - 40 ? [0, -h] : [0])) { x.fillStyle = `rgba(255,255,255,${a})`; x.beginPath(); x.ellipse(px + ox, py + oy, s * e, s * .6, ro, 0, 7); x.fill(); } } }
    });
    const cloudTex = canvasTex(makeCanvas(1024, 512, (x, w, h) => { x.clearRect(0, 0, w, h); x.filter = 'blur(1.6px)'; x.drawImage(puffs, 0, 0); }));
    cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping; cloudTex.repeat.set(52, 26); cloudTex.anisotropy = 8;
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(RE + 11000, 256, 128), new THREE.MeshStandardMaterial({ map: cloudTex, transparent: true, depthWrite: false, roughness: 1, emissive: 0xffffff, emissiveIntensity: .06 })); this.earth.add(this.clouds);
    this.air = new THREE.Mesh(new THREE.SphereGeometry(RE + 9e4, 128, 64), new THREE.MeshBasicMaterial({ color: 0x5fb6ff, transparent: true, opacity: .15, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })); this.earthG.add(this.air);
    // ---- the aircraft, gear up, with an engine plume
    this.vehicles = { HX5: makeHX5(env), QSA: makeQSA(env), SP1: makeSP1(env, false), SP1O: makeSP1(env, true) };
    this.craft = new THREE.Group(); S.add(this.craft);
    for (const v of Object.values(this.vehicles)) { v.userData.gear.visible = false; this.craft.add(v); }
    // the glow of hot air round the nose and the wing edges at Mach 5
    const gt = canvasTex(makeCanvas(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,200,150,.9)'); g.addColorStop(.35, 'rgba(255,120,70,.3)'); g.addColorStop(1, 'rgba(255,90,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }));
    this.heat = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.craft.add(this.heat);
    this.q0 = new THREE.Quaternion(); this.theta = 0; this.t = 0; this.pitch = 0; this.alt = 26; this.enter({ mode: 'HX5' }, { lat: 45, lon: 14, lat2: 44, lon2: 16 });
    for (const v of Object.values(this.vehicles)) v.visible = true;                                   // all four are compiled when the scene is warmed
  }
  /** leg: the flight leg. o: where the aircraft is (lat, lon) and a point a little ahead on its path (lat2, lon2). */
  enter(leg, o) {
    this.mode = leg.mode; this.t = 0; this.theta = 0; this.camInit = false;
    for (const [k, v] of Object.entries(this.vehicles)) v.visible = k === leg.mode;
    this.vehicle = this.vehicles[leg.mode] || this.vehicles.HX5; this.vehicle.visible = true;
    const L = this.vehicle.userData.len; this.heat.position.set(L / 2 - 2, 3.5, 0); this.heat.scale.setScalar(L * .5);
    // turn the Earth so that the place we are over is straight below, and the way we are going is +x
    const n = dirOf(o.lat, o.lon), a = dirOf(o.lat2, o.lon2), up = V3(0, 1, 0);
    this.q0.setFromUnitVectors(n, up); a.applyQuaternion(this.q0); a.y = 0;
    if (a.lengthSq() > 1e-12) this.q0.premultiply(new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(a.z, a.x)));
  }
  /** o.alt: height in km. o.climb: -1..1, how steeply the path rises. o.day: 0 night .. 1 day. */
  update(dt, o) {
    this.t += dt; const alt = Math.max(8, o.alt), day = clamp(o.day, 0, 1), f = clamp((alt - 10) / 36, 0, 1), sp = /^SP1/.test(this.mode);
    this.alt = alt;
    this.theta += dt * clamp(alt * 220, 4500, 42000) / RE;                 // the ground slides back under the aircraft
    this.earthG.position.set(0, -(RE + alt * 1000), 0);
    this.earth.quaternion.setFromAxisAngle(V3(0, 0, 1), this.theta).multiply(this.q0);
    this.clouds.rotation.y = this.t * .0006;
    const dl = lerp(.035, 1, day), U = this.skyU;
    U.uTop.value.setRGB(lerp(.01, 0, f) * dl, lerp(.055, 0, f) * dl, lerp(.21, .004, f) * dl); U.uHor.value.setRGB(lerp(.5, .16, f) * dl, lerp(.72, .42, f) * dl, lerp(.98, .95, f) * dl);
    U.uDip.value = Math.acos(RE / (RE + alt * 1000)); U.uBand.value = lerp(.5, .05, smooth(f)); U.uDay.value = day;
    this.stars.material.opacity = clamp(f * 1.3 + (1 - day), 0, 1);
    this.sunL.intensity = lerp(.06, 3, day); this.hemi.intensity = lerp(.1, .9, day); this.air.material.opacity = (alt < 90 ? .07 : .15) * dl;
    this.pitch = lerp(this.pitch, .32 * clamp(o.climb, -1, 1), 1 - Math.exp(-dt * 2)); this.craft.rotation.set(Math.sin(this.t * .5) * .02, 0, this.pitch);
    const thrust = this.mode === 'SP1' ? clamp(o.climb * 2, 0, 1) : this.mode === 'SP1O' ? clamp(.35 + o.climb, 0, 1) : .55;
    this.vehicle.userData.setThrust(thrust, this.t, alt > 40);
    this.heat.material.opacity = this.mode === 'HX5' ? .5 * (1 - (o.slow || 0)) : sp && alt < 90 ? .35 * (1 - alt / 90) : 0;
    // camera: a slow arc from behind the wing round to the nose, high enough to see the horizon curve
    const L = this.vehicle.userData.len, a = 2.25 - this.t * .085, d = L * 1.75;
    const want = V3(Math.cos(a) * d, L * (.26 + .06 * Math.sin(this.t * .2)), Math.sin(a) * d), look = V3(L * .04, 2 + L * .02, 0);
    if (!this.camInit) { this.camera.position.copy(want); this.camInit = true; }
    this.camera.position.lerp(want, 1 - Math.exp(-dt * 2.5)); this.camera.lookAt(look);
    this.sky.position.copy(this.camera.position); this.stars.position.copy(this.camera.position);
    this.st = { alt, phase: sp ? (o.slow > .5 ? 'Over land · subsonic at 12 km, no sonic boom on the ground · the rockets light over the sea' : alt > 90 ? 'Above the air · black sky, the Earth’s curve below' : 'Climbing out of the air') : this.mode === 'HX5' ? (o.slow > .5 ? 'Over land · subsonic at 12 km, no sonic boom on the ground · Mach 5 again at the coast' : 'Cruise at 26 km · Mach 5 · the sky above is deep indigo') : 'Cruise at 17 km · Mach 1.7 · far above the weather' };
  }
  telemetry() { return this.st || {}; }
}
