// The globe: a dot-matrix Earth with real day/night shading, every place the player can choose, the Gates and hubs,
// the Moon, and the six stations (Daedalus, Destiny, Aurora, Apollo, Enterprise, Challenger) in 500 km orbits.
// Earth radius = 1 unit (6,371 km).
import * as THREE from 'three';
import { isLand, ISLANDS } from './geo.js';
import { V3, ll2v, v2ll, clamp, lerp, smooth, DEG, mulberry32, basic, makeCanvas, canvasTex } from './util.js';
import { MODE } from './modes.js';

const R_KM = 6371;
export const kmToU = (km) => km / R_KM;

// sub-solar point for a UTC date (simple solar position; good to a fraction of a degree)
export function sunDirection(date, out = V3()) {
  const d = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const g = (357.529 + .98560028 * d) * DEG, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .020 * Math.sin(2 * g)) * DEG, e = (23.439 - .00000036 * d) * DEG;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const utcH = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const eqT = (q * DEG - ra); // equation of time (radians of hour angle)
  let lon = -15 * (utcH - 12) - Math.atan2(Math.sin(eqT), Math.cos(eqT)) / DEG;
  return ll2v(dec / DEG, lon, 1, out);
}

const OCEAN_VS = `varying vec3 vN; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const OCEAN_FS = `uniform vec3 uSun; uniform vec3 uCam; uniform sampler2D uLand; varying vec3 vN; varying vec3 vW;
void main(){ vec3 n=normalize(vN); float d=dot(n,uSun); float day=smoothstep(-.12,.18,d);
  vec3 deep=vec3(.012,.035,.07), dayc=vec3(.03,.16,.30);
  float lat=asin(clamp(n.y,-1.,1.)), lon=atan(n.x,n.z);
  float land=texture2D(uLand,vec2(lon/6.2831853+.5,lat/3.1415926+.5)).r;
  float near=clamp(1.6-length(uCam-vW)*1.2,0.,1.);
  vec3 c=mix(deep,dayc,day);
  c=mix(c,mix(vec3(.04,.07,.09),vec3(.24,.36,.30),day),land*(.35+.55*near));
  vec3 v=normalize(uCam-vW); vec3 h=normalize(uSun+v); float sp=pow(max(dot(n,h),0.),70.)*day*.55; c+=vec3(1.,.93,.8)*sp;
  float term=exp(-pow(d/.09,2.))*.22; c+=vec3(1.,.45,.18)*term*.5;
  float rim=pow(1.-max(dot(n,v),0.),3.); c+=vec3(.18,.5,.9)*rim*(.25+.75*day);
  gl_FragColor=vec4(c,1.); }`;
const DOT_VS = `attribute float aRnd; attribute float aLit; uniform float uSize; uniform vec3 uSun; varying float vDay; varying float vRnd; varying float vLit; varying float vFace;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vec3 n=normalize(w.xyz); vDay=smoothstep(-.10,.16,dot(n,uSun)); vRnd=aRnd; vLit=aLit;
  vec4 mv=viewMatrix*w; vFace=dot(n,normalize(cameraPosition-w.xyz)); gl_PointSize=min(uSize*(1.+aLit*.6)/-mv.z, 9.); gl_Position=projectionMatrix*mv; }`;
const DOT_FS = `varying float vDay; varying float vRnd; varying float vLit; varying float vFace;
void main(){ vec2 p=gl_PointCoord-.5; float r=length(p); if(r>.5) discard; float a=smoothstep(.5,.32,r);
  if(vFace<0.) discard;
  vec3 day=mix(vec3(.55,.78,.70),vec3(.72,.86,.74),vRnd);
  vec3 night=vec3(.07,.12,.2);
  vec3 lights=vec3(1.,.72,.38)*vLit*(1.-vDay)*1.4;
  vec3 c=mix(night,day*1.05,vDay)+lights;
  gl_FragColor=vec4(c,a); }`;
const ATM_VS = `varying vec3 vN; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const ATM_FS = `uniform vec3 uSun; uniform vec3 uCam; varying vec3 vN; varying vec3 vW;
void main(){ vec3 n=normalize(vN); vec3 v=normalize(uCam-vW); float rim=pow(1.-abs(dot(n,v)),2.2); float day=smoothstep(-.35,.35,dot(normalize(vW),uSun));
  vec3 c=mix(vec3(.05,.12,.3),vec3(.3,.65,1.),day); gl_FragColor=vec4(c*rim*1.4,rim*(.25+.75*day)); }`;

function glowTexture(c0 = 'rgba(255,255,255,1)') {
  return canvasTex(makeCanvas(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, c0); g.addColorStop(.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }));
}

export class Globe {
  constructor(data, labelLayer) {
    this.data = data;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02060c);
    this.camera = new THREE.PerspectiveCamera(38, 1, .002, 2000);
    this.sun = V3(1, 0, 0);
    this.labels = [];
    this.layer = labelLayer;
    this.root = new THREE.Group(); this.scene.add(this.root);
    this._stars(); this._earth(); this._markers(); this._space();
    this.cam = { lat: 25, lon: 10, dist: 3.4, tLat: 25, tLon: 10, tDist: 3.4, script: null };
    this.camPos = V3(0, 0, 3.4); this.camLook = V3();
    this.routeGroup = new THREE.Group(); this.root.add(this.routeGroup);
    this.vehicle = this._vehicleMarker(); this.root.add(this.vehicle); this.vehicle.visible = false;
  }
  _stars() {
    const n = 2600, p = new Float32Array(n * 3), rnd = mulberry32(7);
    for (let i = 0; i < n; i++) { const v = V3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(900); p.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9fb8d8, size: 1.4, sizeAttenuation: false, transparent: true, opacity: .7, depthWrite: false })); this.scene.add(this.stars);
  }
  _earth() {
    // equirectangular land mask from the same coastlines, so the ground reads as land close up
    const LW = 720, LH = 360, lc = document.createElement('canvas'); lc.width = LW; lc.height = LH; const lx = lc.getContext('2d'), img = lx.createImageData(LW, LH);
    for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) { const v = isLand(90 - (j + .5) / LH * 180, (i + .5) / LW * 360 - 180) ? 255 : 0, k = (j * LW + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = v; img.data[k + 3] = 255; }
    lx.putImageData(img, 0, 0); const lc2 = document.createElement('canvas'); lc2.width = LW * 2; lc2.height = LH * 2; const l2 = lc2.getContext('2d'); l2.filter = 'blur(2.5px)'; l2.drawImage(lc, 0, 0, LW * 2, LH * 2); const landTex = new THREE.CanvasTexture(lc2); landTex.flipY = true; landTex.minFilter = THREE.LinearFilter; landTex.wrapS = THREE.RepeatWrapping;
    this.uni = { uSun: { value: this.sun }, uCam: { value: V3() }, uSize: { value: 26 }, uLand: { value: landTex } };
    this.ocean = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: OCEAN_VS, fragmentShader: OCEAN_FS }));
    this.root.add(this.ocean);
    // land dots on a Fibonacci sphere
    const N = 52000, pos = [], rnd = [], lit = [], r = mulberry32(11), ga = Math.PI * (3 - Math.sqrt(5));
    const cities = [...this.data.places.map((p) => [p.lat, p.lon, 1]), ...this.data.hubs.map((h) => [h.lat, h.lon, .6])];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i + .5) / N * 2, rr = Math.sqrt(1 - y * y), th = ga * i;
      const v = V3(Math.cos(th) * rr, y, Math.sin(th) * rr); const [lat, lon] = v2ll(v);
      if (!isLand(lat, lon)) continue;
      v.multiplyScalar(1.0015); pos.push(v.x, v.y, v.z); rnd.push(r());
      let L = 0; for (const [cl, co, w] of cities) { const d = Math.hypot(lat - cl, (lon - co) * Math.cos(lat * DEG)); if (d < 2.2) L = Math.max(L, w * (1 - d / 2.2)); }
      if (L === 0 && lat > -45 && lat < 62 && r() < .045) L = .35 + r() * .3;
      lit.push(L);
    }
    // small islands get a little ring of dots
    for (const s of ISLANDS) for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, v = ll2v(s.lat + Math.sin(a) * s.r * .6, s.lon + Math.cos(a) * s.r * .6, 1.0015); pos.push(v.x, v.y, v.z); rnd.push(r()); lit.push(.6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aRnd', new THREE.Float32BufferAttribute(rnd, 1)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 1));
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: DOT_VS, fragmentShader: DOT_FS, transparent: true, depthWrite: false }));
    this.root.add(this.dots);
    this.atm = new THREE.Mesh(new THREE.SphereGeometry(1.035, 96, 64), new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: ATM_VS, fragmentShader: ATM_FS, transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.root.add(this.atm);
    // clouds: a slowly turning shell of soft cloud bands
    const cr = mulberry32(23), cloudTex = canvasTex(makeCanvas(1024, 512, (x, w, h) => {
      for (let i = 0; i < 520; i++) { const lat = (cr() + cr() + cr()) / 3, cx = cr() * w, cy = lat * h, rw = 14 + cr() * 60, rh = 5 + cr() * 14, g = x.createRadialGradient(cx, cy, 1, cx, cy, rw); g.addColorStop(0, `rgba(255,255,255,${.1 + cr() * .16})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.save(); x.translate(cx, cy); x.scale(1, rh / rw * 2); x.translate(-cx, -cy); x.fillRect(cx - rw, cy - rw, rw * 2, rw * 2); x.restore(); }
    }));
    cloudTex.wrapS = THREE.RepeatWrapping;
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(1.006, 96, 64), new THREE.MeshLambertMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: .9 })); this.root.add(this.clouds);
    // faint graticule
    const gp = [];
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 3) { gp.push(...ll2v(lat, lon, 1.001).toArray(), ...ll2v(lat, lon + 3, 1.001).toArray()); }
    for (let lon = -180; lon < 180; lon += 30) for (let lat = -84; lat < 84; lat += 3) { gp.push(...ll2v(lat, lon, 1.001).toArray(), ...ll2v(lat + 3, lon, 1.001).toArray()); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    this.root.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x2a5a80, transparent: true, opacity: .16, depthWrite: false })));
  }
  _markers() {
    this.markerGroup = new THREE.Group(); this.root.add(this.markerGroup);
    const tex = glowTexture();
    this.glowTex = tex;
    const mk = (lat, lon, color, size, h = 1.004) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      s.position.copy(ll2v(lat, lon, h)); s.scale.setScalar(size); this.markerGroup.add(s); return s;
    };
    this.placeMarkers = {};
    for (const p of this.data.places) {
      const home = p.id === 'orseg', s = mk(p.lat, p.lon, home ? 0x7fe0a0 : 0xffffff, home ? .06 : p.major ? .045 : .032); this.placeMarkers[p.id] = s;
      const L = this.addLabel(home ? 'Home · Őrség village' : p.name, ll2v(p.lat, p.lon, 1.006), 'place' + (p.major ? ' featured' : ' minor') + (home ? ' home' : ''), p.id); L.minor = !p.major;
    }
    for (const h of this.data.hubs) {
      if (h.kind === 'gate') { mk(h.lat, h.lon, h.equatorial ? 0xffc93c : 0x38d6ff, .03); }
      else if (h.kind === 'hx_hub') mk(h.lat, h.lon, 0xff8a6b, .02);
    }
  }
  _space() {
    // the Moon at its mean distance (60.3 Earth radii)
    const moonTex = canvasTex(makeCanvas(256, 128, (x) => {
      x.fillStyle = '#9c9a96'; x.fillRect(0, 0, 256, 128); const r = mulberry32(3);
      for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${60 + r() * 40},${60 + r() * 40},${62 + r() * 40},${.15 + r() * .35})`; x.beginPath(); x.arc(r() * 256, r() * 128, 1 + r() * 9, 0, 7); x.fill(); }
    }));
    this.moonOrbitR = 384400 / R_KM;
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(1737 / R_KM, 48, 32), new THREE.MeshStandardMaterial({ map: moonTex, roughness: 1 }));
    this.root.add(this.moon);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2.2); this.scene.add(this.sunLight); this.scene.add(new THREE.AmbientLight(0x223344, .25));
    this.moonLabel = this.addLabel('Moon', V3(), 'space dim');
    // SIX STATIONS in one ring over the equator (confirmed by the user, 2026-11-24): identical cylinder stations
    // 500 km up, 60 degrees apart, their spin axes parallel to the Earth's. A station passes over a Gate on the
    // equator every 17 minutes, so a spaceplane from such a Gate can fly straight up to one.
    this.leoR = 1 + 500 / R_KM; this.INC = this.data.station_inclination_deg ?? 0;
    this.stG = new THREE.Group(); this.root.add(this.stG);
    const tex = this.glowTex, dotTex = canvasTex(makeCanvas(480, 140, (x) => { x.fillStyle = '#1b3566'; x.fillRect(0, 0, 480, 140); x.strokeStyle = 'rgba(150,180,230,.35)'; for (let i = 0; i < 480; i += 20) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 140); x.stroke(); } for (let j = 0; j < 140; j += 20) { x.beginPath(); x.moveTo(0, j); x.lineTo(480, j); x.stroke(); } x.fillStyle = '#ffd98a'; for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) x.fillRect((i + (j % 2) * .5) * 40 + 8, j * 35 + 15, 5, 5); }));   // solar skin with the 48 light tunnels
    const hullM = new THREE.MeshStandardMaterial({ map: dotTex, emissive: 0xffffff, emissiveMap: dotTex, emissiveIntensity: .6, roughness: .5, metalness: .4 }), capM = new THREE.MeshStandardMaterial({ color: 0x24457f, roughness: .4, metalness: .5 });
    this.stations = this.data.stations.map((st, j) => {
      const pts = []; for (let i = 0; i <= 180; i++) pts.push(this.orb(i * 2, st.raan, this.leoR));
      const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: j ? 0 : .32, depthWrite: false })); this.stG.add(ring);
      const g = new THREE.Group(); this.stG.add(g);                                // an icon of the station, drawn about 90 times too big so it can be seen
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .024, 24), hullM); g.add(cyl);
      for (const s of [-1, 1]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(.0135, .0135, .0012, 24), capM); cap.position.y = s * .0126; g.add(cap); }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); glow.scale.setScalar(.07); g.add(glow);
      const label = this.addLabel(st.name, V3(), 'space', st.id);
      return { ...st, j, ring, g, glow, label, pos: V3() };
    });
    this.stAlign = { theta0: 0, tRef: 0, uRef: 0, k: 0 };
    // other flights of the day: points of light moving along great circles between the airports (illustrative traffic, not a schedule)
    { const hubs = this.data.hubs.filter((h) => h.kind === 'gate' || h.kind === 'hx_hub'), r = mulberry32(404), N = 54, fl = [];
      for (let k = 0; k < 4000 && fl.length < N; k++) { const a = hubs[Math.floor(r() * hubs.length)], b = hubs[Math.floor(r() * hubs.length)]; if (a === b) continue; const va = ll2v(a.lat, a.lon), vb = ll2v(b.lat, b.lon), om = va.angleTo(vb); if (om < .35 || om > 2.6) continue; fl.push({ va, vb, om, ax: V3().crossVectors(va, vb).normalize(), t: r(), w: (.02 + r() * .02) / om, sp: r() < .4 }); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); const col = new Float32Array(N * 3); fl.forEach((f, i) => col.set(f.sp ? [1, .82, .35] : [1, .5, .42], i * 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.flights = fl; this.flightPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 3.2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending })); this.flightPts.frustumCulled = false; this.root.add(this.flightPts); this._fv = V3(); }
  }
  // a point on an orbit inclined INC degrees: u is the angle along the orbit from its ascending node, raan the node's longitude
  orb(u, raan, r = 1, out = V3()) {
    const i = this.INC * DEG, U = u * DEG, lat = Math.asin(Math.sin(i) * Math.sin(U)) / DEG, lon = raan + Math.atan2(Math.cos(i) * Math.sin(U), Math.cos(U)) / DEG;
    return ll2v(lat, lon, r, out);
  }
  // Time the trip to a station pass: station k comes over the Gate's meridian at take-off, and the station is a
  // little downrange when the spaceplane arrives. Returns where the station is, over the Earth, at arrival.
  alignStation(id, gateLat, gateLon, launchMs, arriveMs) {
    const k = Math.max(0, this.stations.findIndex((s) => s.id === id)), st = this.stations[k], i = this.INC * DEG, mins = (arriveMs - launchMs) / 6e4;
    const ring = Math.abs(Math.sin(i)) < 1e-6;                                  // an equatorial ring: the station is over the Gate's meridian
    const ug = ring ? 0 : Math.asin(clamp(Math.sin(gateLat * DEG) / Math.sin(i), -1, 1)) / DEG, lam = st.raan + (ring ? 0 : Math.atan2(Math.cos(i) * Math.sin(ug * DEG), Math.cos(ug * DEG)) / DEG);
    this.stAlign = { theta0: gateLon - lam - .25068 * mins, tRef: arriveMs / 6e4, uRef: ug + 34, k };
    const v = this.orb(ug + 34, st.raan, 1).applyAxisAngle(V3(0, 1, 0), this.stAlign.theta0 * DEG);
    return v2ll(v).map((x) => +x.toFixed(3));
  }
  stationLatLon(id) { const st = this.stations.find((s) => s.id === id) || this.stations[0]; return v2ll(st.pos); }
  _vehicleMarker() {
    const g = new THREE.Group();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    s.scale.setScalar(.05); g.add(s); g.userData.glow = s;
    // a small dart so the direction of travel reads (not to scale)
    const shape = new THREE.Shape(); shape.moveTo(0, .008); shape.lineTo(.003, -.005); shape.lineTo(0, -.0025); shape.lineTo(-.003, -.005); shape.closePath();
    const dart = new THREE.Mesh(new THREE.ShapeGeometry(shape), basic(0xffffff, { side: THREE.DoubleSide })); dart.rotation.x = -Math.PI / 2; g.add(dart);
    g.userData.dart = dart;
    return g;
  }
  // mark the chosen start and destination on the globe
  setSelected(o, d) { for (const L of this.labels) { if (!L.id) continue; L.sel = L.id === o || L.id === d; L.el.classList.toggle('from', L.id === o); L.el.classList.toggle('to', L.id === d); } }
  setPlaceLabels(v) { for (const L of this.labels) if (L.cls && L.cls.startsWith('place')) L.hidden = !v; }
  addLabel(text, pos, cls, id) {
    const el = document.createElement('div'); el.className = 'glabel ' + (cls || ''); el.textContent = text; if (id) el.dataset.id = id;
    this.layer.appendChild(el); const L = { el, pos: pos.clone(), cls, id, hidden: false }; this.labels.push(L); return L;
  }
  setTime(date) {
    this.date = date;
    sunDirection(date, this.sun); this.sunLight.position.copy(this.sun).multiplyScalar(100);
    // Moon: mean motion from a reference epoch (sidereal period 27.32 d); good enough to place it on screen
    const days = (date.getTime() - Date.UTC(2075, 0, 1)) / 864e5;
    const sid = (280.46 + 360.9856474 * days) % 360; // Earth rotation angle (to move inertial things into the Earth-fixed frame)
    this.moonAng = ((218.3 + 13.176396 * days) - sid) * DEG;
    this.moon.position.copy(V3(Math.sin(this.moonAng) * this.moonOrbitR, 0, Math.cos(this.moonAng) * this.moonOrbitR).applyAxisAngle(V3(1, 0, 0), 5.1 * DEG));
    this.moonLabel.pos.copy(this.moon.position).add(V3(0, 1.2, 0));
    { const P = this.flightPts.geometry.attributes.position, dtF = Math.min(.1, Math.abs(date.getTime() - (this._ft ?? date.getTime())) / 6e4 * .02 + .0006); this._ft = date.getTime();   // they move with the clock, and drift when it is still
      this.flights.forEach((f, i) => { f.t = (f.t + f.w * dtF * 12) % 1; const h = 1 + (f.sp ? .012 + .02 * Math.sin(Math.PI * f.t) : .005); this._fv.copy(f.va).applyAxisAngle(f.ax, f.om * f.t).multiplyScalar(h); P.setXYZ(i, this._fv.x, this._fv.y, this._fv.z); }); P.needsUpdate = true; }
    // the stations: 94.6 min round their ring, while the Earth turns under them
    const A = this.stAlign, mins = date.getTime() / 6e4 - A.tRef, theta = (A.theta0 - .25068 * mins) * DEG, ph0 = this.stations[A.k].phase;
    this.stG.rotation.y = theta;
    for (const st of this.stations) {
      const u = A.uRef + 360 / 94.6 * mins + (st.phase - ph0);
      this.orb(u, st.raan, this.leoR, st.g.position); st.g.lookAt(0, 0, 0);                         // the spin axis stays parallel to the Earth's axis
      st.pos.copy(st.g.position).applyAxisAngle(V3(0, 1, 0), theta); st.label.pos.copy(st.pos).multiplyScalar(1.035);
    }
  }

  // ---------------------------------------------------------------- routes
  clearRoute() { while (this.routeGroup.children.length) { const c = this.routeGroup.children.pop(); c.geometry?.dispose(); } this.vehicle.visible = false; }
  drawRoute(legs) {
    this.clearRoute();
    this.legPaths = legs.map((l) => this.legPath(l));
    legs.forEach((l, i) => {
      const P = this.legPaths[i]; if (!P) return;
      const pts = []; for (let k = 0; k <= 96; k++) pts.push(P(k / 96));
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const col = new THREE.Color(MODE[l.mode]?.color || '#ffffff');
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: .9, depthWrite: false, toneMapped: false }));
      line.userData.leg = i; this.routeGroup.add(line);
    });
  }
  // returns f(s) -> Vector3 for a leg, or null for legs without a place on Earth (orbital legs)
  legPath(l) {
    if (!l.from || !l.to) return null;
    const a = ll2v(l.from[0], l.from[1]), b = ll2v(l.to[0], l.to[1]);
    const prof = altitudeProfile(l);
    let wps = null;
    if (l.flight && l.flight.routing === 'waypoints') wps = [l.from, ...l.flight.waypoints, l.to].map((p) => ll2v(p[0], p[1]));
    const longWay = l.flight && l.flight.routing === 'long_way';
    const om = a.angleTo(b), axis = V3().crossVectors(a, b).normalize();
    if (axis.lengthSq() < 1e-9) axis.set(0, 1, 0);
    let segs = null;
    if (wps) { segs = []; let tot = 0; for (let i = 0; i < wps.length - 1; i++) { const w = wps[i].angleTo(wps[i + 1]); segs.push([wps[i], wps[i + 1], tot, w]); tot += w; } segs.tot = tot; }
    return (s, out = V3()) => {
      let p;
      if (segs) {
        const t = s * segs.tot; let k = segs.find((q) => t <= q[2] + q[3] + 1e-9) || segs[segs.length - 1];
        p = slerp(k[0], k[1], k[3] > 0 ? (t - k[2]) / k[3] : 0);
      } else if (longWay) p = a.clone().applyAxisAngle(axis, -s * (Math.PI * 2 - om));
      else p = om < 1e-6 ? a.clone() : a.clone().applyAxisAngle(axis, s * om);
      return out.copy(p).normalize().multiplyScalar(1 + kmToU(prof(s)) + .0016);
    };
  }
  // ---------------------------------------------------------------- camera
  frameRoute(legs) {
    // look at the midpoint of the whole route from a distance that shows it
    const pts = []; legs.forEach((l) => { if (l.from) pts.push(ll2v(l.from[0], l.from[1])); if (l.to) pts.push(ll2v(l.to[0], l.to[1])); });
    if (!pts.length) return;
    const c = V3(); pts.forEach((p) => c.add(p)); if (c.length() < .2) c.copy(pts[0]); c.normalize();
    let spread = 0; pts.forEach((p) => { spread = Math.max(spread, p.angleTo(c)); });
    const [lat, lon] = v2ll(c); this.flyTo(lat, lon, clamp(2.2 + spread * 1.6, 2.3, 4.2));
  }
  flyTo(lat, lon, dist) { this.cam.script = null; this.cam.tLat = lat; this.cam.tLon = lon; this.cam.tDist = dist; }
  setScript(pos, look) { this.cam.script = { pos: pos.clone(), look: look.clone() }; }
  orbitDrag(dx, dy) { this.cam.script = null; this.cam.tLon -= dx * .25 * this.cam.dist / 3; this.cam.tLat = clamp(this.cam.tLat + dy * .25 * this.cam.dist / 3, -80, 80); }
  zoom(k) { this.cam.script = null; this.cam.tDist = clamp(this.cam.tDist * k, 1.25, 260); }
  update(dt, aspect) {
    const c = this.cam, k = 1 - Math.exp(-Math.max(0, dt) * 3.2);
    if (!Number.isFinite(this.camPos.x + this.camPos.y + this.camPos.z + c.lat + c.lon + c.dist + c.tLat + c.tLon + c.tDist)) {   // never let a bad frame poison the camera
      Object.assign(c, { lat: 25, lon: 10, dist: 3.4, tLat: 25, tLon: 10, tDist: 3.4 }); this.camPos.set(0, 0, 3.4); this.camLook.set(0, 0, 0);
    }
    this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
    if (c.script) {
      this.camPos.lerp(c.script.pos, k); this.camLook.lerp(c.script.look, k);
      const v = v2ll(this.camPos); c.lat = c.tLat = v[0]; c.lon = c.tLon = v[1]; c.dist = c.tDist = this.camPos.length();
    } else {
      let dl = c.tLon - c.lon; dl = ((dl + 540) % 360) - 180;
      c.lon += dl * k; c.lat = lerp(c.lat, c.tLat, k); c.dist = Math.exp(lerp(Math.log(c.dist), Math.log(c.tDist), k));
      const want = ll2v(c.lat, c.lon, c.dist); this.camPos.lerp(want, Math.min(1, k * 2.5)).setLength(c.dist);
      this.camLook.lerp(V3(), k);
    }
    if (this.clouds) this.clouds.rotation.y += dt * .004;
    this.camera.position.copy(this.camPos);
    this.camera.up.set(0, 1, 0); this.camera.lookAt(this.camLook);
    this.uni.uCam.value.copy(this.camPos);
    this.uni.uSize.value = 17 * Math.min(2, window.devicePixelRatio) * (this.camera.aspect < 1.2 ? .8 : 1);
  }
  updateLabels(w, h, visible = true) {
    const cam = this.camera, v = V3(), cp = this.camera.position, show = visible;
    for (const L of this.labels) {
      if (!show || L.hidden || (L.minor && !L.sel && this.cam.dist > 2.75)) { L.el.style.display = 'none'; continue; }
      v.copy(L.pos);
      // hide labels behind the Earth
      const occluded = L.pos.length() < 1.2 ? v.clone().normalize().dot(cp.clone().sub(L.pos).normalize()) < .08 : rayHitsEarth(cp, L.pos);
      v.project(cam);
      if (occluded || v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { L.el.style.display = 'none'; continue; }
      L.el.style.display = 'block';
      L.el.style.transform = `translate(${(v.x * .5 + .5) * w}px, ${(-v.y * .5 + .5) * h}px)`;
    }
  }
}

function rayHitsEarth(o, p) { // segment o->p passes through the unit sphere?
  const d = p.clone().sub(o), L = d.length(); d.divideScalar(L);
  const b = o.dot(d), c = o.lengthSq() - 1, disc = b * b - c; if (disc < 0) return false;
  const t = -b - Math.sqrt(disc); return t > 0 && t < L;
}
export function slerp(a, b, t) { const om = a.angleTo(b); if (om < 1e-7) return a.clone(); const ax = V3().crossVectors(a, b).normalize(); return a.clone().applyAxisAngle(ax, om * t); }

// altitude (km) along a leg, s = 0..1 of its ground track
/** The share of an SP-1/O leg's time spent in the hypersonic cruise to the equator (0 for a runway on the equator). */
export const SP1O_CRUISE_KMH = 8700;
export function sp1oCruiseShare(l) { return l.mode === 'SP1O' && l.km > 700 && l.min > 0 ? clamp(l.km / SP1O_CRUISE_KMH * 60 / l.min, 0, .8) : 0; }
export function altitudeProfile(l) {
  const km = Math.max(l.km || 1, 1), m = l.mode;
  const ramp = (s, climbKm, descKm, top) => { const a = clamp(climbKm / km, .02, .45), b = clamp(descKm / km, .02, .45); return top * Math.min(smooth(s / a), smooth((1 - s) / b)); };
  if (m === 'HX5') return (s) => ramp(s, 450, 400, 26);
  if (m === 'QSA') return (s) => ramp(s, 250, 220, 17);
  if (m === 'SP1') { const ap = clamp(100 + km / 200, 120, 220); return (s) => ap * Math.pow(Math.sin(Math.PI * clamp(s, 0, 1)), .8); }
  if (m === 'SP1O') {   // one flight in two phases: an air-breathing cruise at about Mach 8 and 32 km to the equator, then the rocket climb to 500 km
    const c = sp1oCruiseShare(l); if (c < .02) return (s) => 500 * smooth(Math.pow(s, .7));
    return (s) => s < c ? 32 * smooth(s / Math.min(.3 * c, .06)) : 32 + 468 * smooth(Math.pow((s - c) / (1 - c), .7)); }
  if (m === 'A') return (s) => ramp(s, 3, 3, km < 50 ? .45 : 1.0);
  return () => 0;
}
