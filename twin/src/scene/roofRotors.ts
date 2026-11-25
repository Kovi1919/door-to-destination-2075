// v3 roof rotors (ROOF_ROTOR_DESIGN.md): two flush roof rails along the upper canopy edges, four rail doors, four
// carbon arms pivoting at the roof crest into an X (45° out, 35° up), and at each arm tip a coaxial pair of open rotors
// (2.3 m, 3 fan-folding blades each) on a motor pod that tilts forward in cruise. No duct rings, nothing on the sides.
// Built imperatively (Three.js) and posed every frame from the stage values in rotorAnimation.ts.
import * as THREE from 'three';
import { halfWidth, roofPointAt, type PodDims } from './podGeometry';
import type { RotorStages } from './rotorAnimation';

export interface RoofMaterials {
  rail: THREE.Material;
  door: THREE.Material;
  trough: THREE.Material;
  arm: THREE.Material;
  pod: THREE.Material;
  blade: THREE.Material;
  bladeTip: THREE.Material;
  disc: THREE.MeshBasicMaterial;
  light: THREE.Material;
  lock: THREE.MeshBasicMaterial;
}

interface Rotor {
  spinner: THREE.Group;
  bladePivots: THREE.Group[];
  disc: THREE.Mesh;
  dir: 1 | -1;
}

interface Arm {
  group: THREE.Group; // at the pivot; rotated from the stowed to the deployed direction
  pod: THREE.Group; // at the arm tip; vertical when deployed, tilts forward in cruise
  podBase: THREE.Quaternion; // q_deployed⁻¹, so the pod is upright when the arm is deployed
  qStowed: THREE.Quaternion;
  qDeployed: THREE.Quaternion;
  rotors: Rotor[]; // [lower, upper]
  foldAngle: number; // blade angle (pod frame) pointing back along the arm
  lockLight: THREE.Mesh;
  front: boolean;
  side: 1 | -1;
}

interface Door {
  group: THREE.Group;
  axis: THREE.Vector3;
  sign: number;
}

export interface RoofRig {
  root: THREE.Group;
  arms: Arm[];
  doors: Door[];
}

const OPEN_ANGLE = (110 * Math.PI) / 180;
const ARM_OUT = (45 * Math.PI) / 180;
const ARM_UP = (35 * Math.PI) / 180;
const BLADES = 3;

/** Rail centreline at station d: the design's ±0.62 m, pulled inward where the nose and tail narrow so it stays on the roof. */
export function railZ(dims: PodDims, d: number, zc: number): number {
  return Math.sign(zc) * Math.min(Math.abs(zc), 0.62 * halfWidth(dims, d));
}

/** Lofted strip on the roof between lateral offsets z0..z1 over d0..d1 (points relative to `origin`). */
function roofStrip(dims: PodDims, d0: number, d1: number, zc: number, halfW: number, inflate: number, origin: THREE.Vector3, taper: boolean) {
  const nd = 24;
  const nw = 3;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= nd; i++) {
    const u = i / nd;
    const d = d0 + (d1 - d0) * u;
    const hw = taper ? halfW * Math.pow(Math.max(0.02, Math.sin(Math.PI * u)), 0.35) : halfW;
    const zd = railZ(dims, d, zc);
    for (let j = 0; j <= nw; j++) {
      const z = zd - hw + (2 * hw * j) / nw;
      const pnt = roofPointAt(dims, d, z, inflate).sub(origin);
      pos.push(pnt.x, pnt.y, pnt.z);
    }
  }
  for (let i = 0; i < nd; i++)
    for (let j = 0; j < nw; j++) {
      const a = i * (nw + 1) + j;
      idx.push(a, a + nw + 1, a + 1, a + 1, a + nw + 1, a + nw + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildRoofRig(dims: PodDims, rotorDiameterM: number, m: RoofMaterials): RoofRig {
  const root = new THREE.Group();
  const s = dims.L / 5.5; // the design is drawn on the 5.5 m Five
  const zc = 0.62 * (dims.W / 2.05); // rail centreline
  const railHalf = 0.13 * (dims.W / 2.05);
  const dRail0 = 0.85 / 5.5;
  const dRail1 = 4.95 / 5.5;
  const dPivF = 2.5 / 5.5;
  const dPivR = 3.3 / 5.5;
  const R = rotorDiameterM / 2;
  const armLen = 1.5 * (rotorDiameterM / 2.3) * Math.max(0.85, s);
  const zero = new THREE.Vector3();

  const doors: Door[] = [];
  const arms: Arm[] = [];
  for (const side of [1, -1] as const) {
    const z = side * zc;
    // the crest section of the rail between the two pivots, plus a blue hairline along the outer edge
    root.add(new THREE.Mesh(roofStrip(dims, dPivF - 0.01, dPivR + 0.01, z, railHalf, 1.009, zero, false), m.rail));
    const line: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const d = dRail0 + (dRail1 - dRail0) * u;
      const hw = railHalf * Math.pow(Math.max(0.02, Math.sin(Math.PI * u)), 0.35);
      line.push(roofPointAt(dims, d, railZ(dims, d, z) + side * hw * 0.92, 1.015));
    }
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 80, 0.006, 4, false), m.light));

    for (const front of [true, false]) {
      const [d0, d1] = front ? [dRail0, dPivF] : [dPivR, dRail1];
      // the open trough under each door (dark), seen when the door swings open
      root.add(new THREE.Mesh(roofStrip(dims, d0, d1, z, railHalf * 0.95, 1.004, zero, false), m.trough));
      // the door: a strip of the rail hinged on its inboard edge, opening 110° inward
      const inner0 = roofPointAt(dims, d0, railZ(dims, d0, z) - side * railHalf, 1.012);
      const inner1 = roofPointAt(dims, d1, railZ(dims, d1, z) - side * railHalf, 1.012);
      const hinge = inner0.clone().add(inner1).multiplyScalar(0.5);
      const axis = inner1.clone().sub(inner0).normalize();
      const g = new THREE.Group();
      g.position.copy(hinge);
      const taper = false;
      g.add(new THREE.Mesh(roofStrip(dims, d0, d1, z, railHalf, 1.012, hinge, taper), m.door));
      root.add(g);
      // pick the turning direction that lifts the outboard edge first
      const dm = (d0 + d1) / 2;
      const outer = roofPointAt(dims, dm, railZ(dims, dm, z) + side * railHalf, 1.012).sub(hinge);
      const test = outer.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, 0.2));
      const sign = test.y > outer.y ? 1 : -1;
      doors.push({ group: g, axis, sign });

      // the arm, pivoting near the crest
      const dPiv = front ? dPivF : dPivR;
      const pivot = roofPointAt(dims, dPiv, z, 1.0);
      const fwd = front ? 1 : -1;
      const dStow = dPiv - (fwd * armLen) / dims.L;
      const stowTo = roofPointAt(dims, dStow, railZ(dims, dStow, z), 0.985);
      const dirS = stowTo.sub(pivot).normalize();
      const dirD = new THREE.Vector3(fwd * Math.cos(ARM_UP) * Math.cos(ARM_OUT), Math.sin(ARM_UP), side * Math.cos(ARM_UP) * Math.sin(ARM_OUT)).normalize();
      const X = new THREE.Vector3(1, 0, 0);
      const qStowed = new THREE.Quaternion().setFromUnitVectors(X, dirS);
      const qDeployed = new THREE.Quaternion().setFromUnitVectors(X, dirD);
      const group = new THREE.Group();
      group.position.copy(pivot);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.1, 0.16), m.arm);
      beam.position.x = armLen / 2;
      group.add(beam);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(armLen * 0.9, 0.012, 0.165), m.light);
      stripe.position.set(armLen / 2, 0.03, 0);
      group.add(stripe);
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8), m.rail);
      shoe.scale.set(1.6, 0.6, 1);
      group.add(shoe);
      const lockLight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.17), m.lock);
      lockLight.position.set(0.18, 0.06, 0);
      group.add(lockLight);

      const podBase = qDeployed.clone().invert();
      const pod = new THREE.Group();
      pod.position.x = armLen;
      group.add(pod);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.4, 20), m.pod);
      can.position.y = 0.15;
      pod.add(can);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.pod);
      nose.position.y = 0.35;
      pod.add(nose);
      // blades fold back along the arm: in the pod frame (upright when deployed) that is −dirD, flattened
      const back = new THREE.Vector3(-dirD.x, 0, -dirD.z).normalize();
      const foldAngle = Math.atan2(-back.z, back.x);
      const rotors: Rotor[] = [];
      for (const [k, y] of [0, 0.3].entries()) {
        const spinner = new THREE.Group();
        spinner.position.y = y;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 16), m.pod);
        spinner.add(hub);
        const bladeLen = R - 0.08;
        const bg = new THREE.BoxGeometry(bladeLen, 0.022, 0.245 * (rotorDiameterM / 2.3));
        bg.translate(0.08 + bladeLen / 2, 0, 0);
        const tg = new THREE.BoxGeometry(0.16, 0.024, 0.2 * (rotorDiameterM / 2.3));
        tg.translate(0.08 + bladeLen - 0.08, 0, 0);
        const bladePivots: THREE.Group[] = [];
        for (let b = 0; b < BLADES; b++) {
          const pivotB = new THREE.Group();
          pivotB.rotation.order = 'YZX'; // yaw about the pin, then droop along the arm when folded
          const blade = new THREE.Mesh(bg, m.blade);
          blade.rotation.x = 0.18 * (k === 0 ? 1 : -1);
          const tip = new THREE.Mesh(tg, m.bladeTip);
          tip.rotation.x = blade.rotation.x;
          pivotB.add(blade, tip);
          spinner.add(pivotB);
          bladePivots.push(pivotB);
        }
        const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 48), m.disc);
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = y + 0.012;
        disc.visible = false;
        pod.add(spinner, disc);
        rotors.push({ spinner, bladePivots, disc, dir: k === 0 ? 1 : -1 });
      }
      root.add(group);
      arms.push({ group, pod, podBase, qStowed, qDeployed, rotors, foldAngle, lockLight, front, side });
    }
  }
  return { root, arms, doors };
}

const tmpQ = new THREE.Quaternion();
const tiltQ = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

/**
 * Poses the rig: doors, arm swing, down-lock lights, blade fold and spin, cruise tilt.
 * `rotorsOnline`: 8 normal, 7 = front-left lower rotor stopped, 0 = all braked (parachute). `armsOnline` 3 = front-left arm lost.
 */
export function poseRoofRig(rig: RoofRig, st: RotorStages, tiltDeg: number, spinDelta: number, rotorsOnline: number, armsOnline: number, showAll: boolean, m: RoofMaterials) {
  for (const d of rig.doors) d.group.quaternion.setFromAxisAngle(d.axis, d.sign * OPEN_ANGLE * st.doors);
  const spinning = spinDelta !== 0 && st.blades > 0.98;
  m.disc.opacity = spinning ? 0.13 : 0;
  m.lock.color.setRGB(0.1 + 0.1 * (1 - st.locks), 0.4 + 0.5 * st.locks, 0.9 - 0.5 * st.locks);
  tiltQ.setFromAxisAngle(Z, (-tiltDeg * Math.PI) / 180);
  for (const a of rig.arms) {
    const lostArm = armsOnline < 4 && a.front && a.side < 0;
    a.group.visible = !lostArm && (showAll || st.doors > 0.02 || st.arms > 0.001);
    a.group.quaternion.copy(a.qStowed).slerp(a.qDeployed, st.arms);
    // pod upright when deployed, then tilted forward about the body's lateral axis in cruise
    a.pod.quaternion.copy(a.podBase).multiply(tmpQ.copy(tiltQ));
    a.rotors.forEach((r, k) => {
      const stopped = rotorsOnline === 0 || (rotorsOnline === 7 && a.front && a.side < 0 && k === 0);
      r.bladePivots.forEach((p, b) => {
        p.rotation.y = a.foldAngle + b * ((2 * Math.PI) / BLADES) * st.blades + b * 0.05 * (1 - st.blades) * (k === 0 ? 1 : -1);
        // folded blades lie back along the arm, which rises 35° from the rotor plane: droop them to match
        p.rotation.z = -ARM_UP * (1 - st.blades);
      });
      if (spinning && !stopped) r.spinner.rotation.y += spinDelta * r.dir * (k === 0 ? 1 : 1.08);
      else if (!spinning) r.spinner.rotation.y = 0; // indexed: three blades are symmetric, so the fold lines up again
      r.disc.visible = spinning && !stopped;
    });
  }
}
