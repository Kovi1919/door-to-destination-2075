// Procedural, original AERO X-75 body matched to the project's concept image (PROJECT_BIBLE §3):
// a long, low limousine teardrop with a sharp low nose, a continuous dark glass canopy, a silver body with dark
// sculpted flanks, a swept tail fin, a slim red tail light, blue sill lines and hidden wheels.
// The body is lofted from superelliptic cross-sections. No external models, no brand references.
import * as THREE from 'three';

export interface PodDims {
  L: number;
  W: number;
  H: number;
}

export const CLEARANCE_ROAD = 0.16; // m, ride height of the body skirt

/** x position (nose at +L/2) for distance-from-nose d in 0..1. */
export const xOf = (dims: PodDims, d: number) => dims.L / 2 - d * dims.L;

/** Half-width of the body at distance-from-nose d: a sharp plan-view nose, a broad cabin, a truncated tail. */
export function halfWidth(dims: PodDims, d: number): number {
  const W = dims.W / 2;
  if (d < 0.34) return Math.max(0.03, W * Math.pow(Math.sin((Math.PI / 2) * (d / 0.34)), 0.62));
  const x = (d - 0.34) / 0.66;
  return W * (1 - 0.22 * x * x);
}

/** Underside height: low skirt with small upsweeps at the nose and the tail. */
export function bottomY(d: number): number {
  let y = CLEARANCE_ROAD;
  if (d < 0.1) y += 0.1 * ((0.1 - d) / 0.1) ** 2;
  if (d > 0.86) y += 0.22 * ((d - 0.86) / 0.14) ** 2;
  return y;
}

/** Roof height: a very low nose (about 0.42 m), a long rising canopy, highest behind mid-length, falling to the tail. */
export function topY(dims: PodDims, d: number): number {
  const nose = 0.4;
  const tail = 0.64 * dims.H;
  const peakD = 0.58;
  if (d <= peakD) return nose + (dims.H - nose) * Math.pow(Math.sin((Math.PI / 2) * (d / peakD)), 2.1);
  const x = (d - peakD) / (1 - peakD);
  return dims.H - (dims.H - tail) * Math.pow(x, 1.7);
}

/** Height of the widest line (shoulder) of the section. */
export function shoulderY(dims: PodDims, d: number): number {
  const b = bottomY(d);
  return b + 0.36 * (topY(dims, d) - b);
}

const N_UP = 2.3; // upper superellipse exponent (rounded glasshouse)
const N_LO = 4.0; // lower exponent (flat floor, near-vertical skirts)

/** Point on the section at distance-from-nose d and angle th (0 = right side at the shoulder, π/2 = roof, -π/2 = floor). */
export function sectionPoint(dims: PodDims, d: number, th: number, inflate = 1): THREE.Vector3 {
  const w = halfWidth(dims, d) * inflate;
  const ys = shoulderY(dims, d);
  const c = Math.cos(th);
  const s = Math.sin(th);
  const z = Math.sign(c) * Math.pow(Math.abs(c), 2 / (s >= 0 ? N_UP : N_LO)) * w;
  const span = s >= 0 ? topY(dims, d) - ys : ys - bottomY(d);
  const y = ys + Math.sign(s) * Math.pow(Math.abs(s), 2 / (s >= 0 ? N_UP : N_LO)) * span * (s >= 0 ? inflate : 1);
  return new THREE.Vector3(xOf(dims, d), y, z);
}

/** Lofted surface over d in [d0, d1] and angles [a0, a1]. `taper` shrinks the angular span toward both ends. */
function loft(dims: PodDims, d0: number, d1: number, nd: number, a0: number, a1: number, na: number, inflate: number, taper = 0) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= nd; i++) {
    const u = i / nd;
    const d = d0 + (d1 - d0) * u;
    const k = taper > 0 ? Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0.0001, u))), taper) : 1;
    const mid = (a0 + a1) / 2;
    const half = ((a1 - a0) / 2) * k;
    for (let j = 0; j <= na; j++) {
      const th = mid - half + (2 * half * j) / na;
      const p = sectionPoint(dims, d, th, inflate);
      pos.push(p.x, p.y, p.z);
    }
  }
  const row = na + 1;
  for (let i = 0; i < nd; i++)
    for (let j = 0; j < na; j++) {
      const a = i * row + j;
      const b = a + row;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Closed silver body shell (nose tip to the truncated tail, with a tail cap). */
export function bodyGeometry(dims: PodDims) {
  const shell = loft(dims, 0.002, 1, 140, -Math.PI, Math.PI, 72, 1);
  // tail cap: fan from the tail centre
  const pos: number[] = [];
  const idx: number[] = [];
  const cy = (topY(dims, 1) + bottomY(1)) / 2;
  pos.push(xOf(dims, 1), cy, 0);
  for (let j = 0; j <= 72; j++) {
    const p = sectionPoint(dims, 1, -Math.PI + (2 * Math.PI * j) / 72);
    pos.push(p.x, p.y, p.z);
  }
  for (let j = 1; j <= 72; j++) idx.push(0, j + 1, j);
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cap.setIndex(idx);
  cap.computeVertexNormals();
  return { shell, cap };
}

/** Continuous dark-tinted glass canopy: covers the roof from the low hood to the rear deck, tapering to points. */
export function canopyGeometry(dims: PodDims, tall = false) {
  const a = tall ? 0.42 : 0.55; // lower edge of the glass (radians above the shoulder)
  return loft(dims, 0.15, 0.86, 110, a, Math.PI - a, 40, 1.008, 0.4);
}

/** Dark sculpted flank: a gloss band along each side, below the glass, sweeping up toward the tail. */
export function flankGeometry(dims: PodDims, side: 1 | -1) {
  const [a0, a1] = side > 0 ? [-0.32, 0.3] : [Math.PI - 0.3, Math.PI + 0.32];
  return loft(dims, 0.2, 0.93, 90, a0, a1, 10, 1.006, 0.55);
}

function tube(points: THREE.Vector3[], r: number) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 120, r, 6, false);
}

/** Thin blue light line along the lower sill. */
export function sillLine(dims: PodDims, side: 1 | -1) {
  const pts: THREE.Vector3[] = [];
  const th = side > 0 ? -0.5 : Math.PI + 0.5;
  for (let i = 0; i <= 50; i++) pts.push(sectionPoint(dims, 0.1 + (0.8 * i) / 50, th, 1.012));
  return tube(pts, 0.014);
}

/** Thin blue light line wrapping the sharp, low nose. */
export function noseLine(dims: PodDims) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) pts.push(sectionPoint(dims, 0.13 * (1 - i / 24) + 0.006, Math.PI + 0.08, 1.014));
  for (let i = 1; i <= 24; i++) pts.push(sectionPoint(dims, 0.006 + (0.13 * i) / 24, -0.08, 1.014));
  return tube(pts, 0.012);
}

/** Slim red tail-light bar across the truncated tail. */
export function tailLight(dims: PodDims) {
  const pts: THREE.Vector3[] = [];
  const y = shoulderY(dims, 1) + 0.55 * (topY(dims, 1) - shoulderY(dims, 1));
  const w = halfWidth(dims, 1) * 0.86;
  for (let i = 0; i <= 20; i++) {
    const z = -w + (2 * w * i) / 20;
    pts.push(new THREE.Vector3(xOf(dims, 1) - 0.012 - 0.05 * (1 - (z / w) ** 2), y, z));
  }
  return tube(pts, 0.016);
}

/** Swept tail fin on the rear deck, raking back past the tail. Extruded thin plate in the x-y plane. */
export function tailFinGeometry(dims: PodDims) {
  const xb0 = xOf(dims, 0.7);
  const xb1 = xOf(dims, 0.97);
  const yb0 = topY(dims, 0.7) - 0.03;
  const yb1 = topY(dims, 0.97) - 0.03;
  const tipX = xOf(dims, 1.06);
  const tipY = topY(dims, 0.97) + 0.34;
  const s = new THREE.Shape();
  s.moveTo(xb0, yb0);
  s.quadraticCurveTo(xOf(dims, 0.86), topY(dims, 0.8) + 0.06, tipX, tipY);
  s.lineTo(tipX - 0.16, tipY - 0.05);
  s.lineTo(xb1, yb1);
  s.lineTo(xb0, yb0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 });
  g.translate(0, 0, -0.0175);
  g.computeVertexNormals();
  return g;
}

/**
 * Point on the UPPER body surface at distance-from-nose d and lateral offset z (|z| < half-width), used for the roof rails.
 * Inverts the upper superellipse: z = w·cos(θ)^(2/n) → θ = acos((|z|/w)^(n/2)).
 */
export function roofPointAt(dims: PodDims, d: number, z: number, inflate = 1): THREE.Vector3 {
  const w = halfWidth(dims, d) * inflate;
  const zz = Math.min(Math.abs(z), 0.97 * w);
  const th = Math.acos(Math.pow(zz / w, N_UP / 2));
  const p = sectionPoint(dims, d, z >= 0 ? th : Math.PI - th, inflate);
  return p;
}
