import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PodModel, SimResult } from '../types';
import { PlaybackClock, sampleAt, sceneRef } from '../app/playback';
import { Parachute, Pod, makePodMaterials, podInfo, WHEEL_RADIUS } from './Pod';
import { demoPose, rotorStages } from './rotorAnimation';
import { poseRoofRig, type RoofRig } from './roofRotors';
import { MODELS } from '../data/models';
import { AIRBORNE_STATES } from '../simulation/stateMachine';

export type CameraMode = 'orbit' | 'follow' | 'close' | 'cutaway';

export interface Scene3DProps {
  result: SimResult;
  clock: PlaybackClock;
  model: PodModel;
  camera: CameraMode;
  night: boolean;
  showForces: boolean;
  alignDistM: number;
  /** Rotor pod tilt in cruise, degrees (rotorTilt 1 maps to this). */
  cruiseTiltDeg?: number;
  /** performance.now()/1000 when the rotor demo started, or null (visual only; the simulation is untouched). */
  demoStart?: number | null;
}

// ---- guideway set geometry (in "set" coordinates u: entry gate at 0, entry bay 0..80, ramp 80..380, deck beyond)
const BAY_END = 80;
const RAMP_END = 380;
const DECK_H = 6;
function deckHeight(u: number) {
  if (u <= BAY_END) return 0;
  if (u >= RAMP_END) return DECK_H;
  const x = (u - BAY_END) / (RAMP_END - BAY_END);
  return DECK_H * x * x * (3 - 2 * x);
}
function deckSlope(u: number) {
  if (u <= BAY_END || u >= RAMP_END) return 0;
  const x = (u - BAY_END) / (RAMP_END - BAY_END);
  return (DECK_H * 6 * x * (1 - x)) / (RAMP_END - BAY_END);
}
const hash = (k: number) => {
  const x = Math.sin(k * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const WIN_BACK = 450;
const WIN_FRONT = 750;
const SEG = 10;
const GAP_VIS = 0.06; // Halbach air gap drawn exaggerated (the real gap is about 20 mm)
// multi-lane maglev highway: lane 0 = speed-up / exit lane (from the entry gate), lanes 1 and 2 = full-speed lanes
const LANE_W = 3.6;
const LANE1_N = 11; // other pods drawn in the pod's lane (at the 2 s headway, or in the later-upgrade platoon)
const LANE2_N = 8; // pods in the next full-speed lane
const TRAFFIC_MODELS = [MODELS.five, MODELS.duo, MODELS.access, MODELS.five];

export function Scene3D(props: Scene3DProps) {
  return (
    <div className="scene-wrap" role="img" aria-label="3D view of the AERO X-75 three-mode pod: road, air on eight retractable roof rotors, and its own built-in maglev on a multi-lane elevated guideway. Simulated visualisation.">
      <Canvas camera={{ position: [-11, 4.2, 7.5], fov: 42, near: 0.1, far: 5000 }} dpr={[1, 2]} gl={{ antialias: true, preserveDrawingBuffer: true }}>
        <SceneContent {...props} />
      </Canvas>
    </div>
  );
}

function SceneContent({ result, clock, model, camera, night, showForces, alignDistM, cruiseTiltDeg = 11, demoStart = null }: Scene3DProps) {
  const { scene, gl } = useThree();
  const mats = useMemo(() => makePodMaterials(), []);
  const info = useMemo(() => podInfo(model), [model]);
  const podRef = useRef<THREE.Group>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const wheelList = useMemo<THREE.Object3D[]>(() => [], [model]);
  const rigRef = useRef<RoofRig | null>(null);
  const onRig = useCallback((r: RoofRig | null) => {
    rigRef.current = r;
  }, []);
  const interiorRef = useRef<THREE.Group | null>(null);
  const chuteRef = useRef<THREE.Group>(null);
  const portRef = useRef<THREE.Group>(null);
  const roadRef = useRef<THREE.Mesh>(null);
  const arrowRef = useRef<THREE.Group>(null);
  const padRefs = useRef<(THREE.Group | null)[]>([]);
  const podY = useRef(0);
  const laneRefs = useRef<(THREE.Group | null)[]>([]);
  // where the pod's slot in the full-speed lane is: it reaches the pod at MERGE and leaves it at EXIT, always at the cruise speed
  const traffic = useMemo(() => {
    const m = result.events.find((e) => e.to === 'MERGE');
    const x = result.events.find((e) => e.to === 'EXIT');
    const vC = (result.legs.find((l) => l.cruiseKmhUsed !== undefined)?.cruiseKmhUsed ?? 600) / 3.6;
    const gap = Math.max(0, ...result.records.map((r) => r.platoonGapM));
    if (!m) return null;
    return { tM: m.timeS, sM: m.positionM, tE: x?.timeS ?? Infinity, sE: x?.positionM ?? 0, vC, gap, n: result.platoonSize, headway: result.headwayM };
  }, [result]);
  const lastFrame = useRef(0);

  // instanced set pieces
  const inst = useMemo(() => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(0.6, 0.8, 1, 12);
    const cone = new THREE.ConeGeometry(1, 1, 7);
    const concrete = new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.85 });
    const concreteDark = new THREE.MeshStandardMaterial({ color: '#8f959c', roughness: 0.9 });
    const steel = new THREE.MeshStandardMaterial({ color: '#6c7681', metalness: 0.8, roughness: 0.35 });
    const stator = new THREE.MeshStandardMaterial({ color: '#1d2a3a', emissive: '#0b3d6b', emissiveIntensity: 0.6, roughness: 0.5 });
    const paint = new THREE.MeshBasicMaterial({ color: '#e9ecef' });
    const lampHead = new THREE.MeshBasicMaterial({ color: '#ffe9b0', toneMapped: false });
    const building = new THREE.MeshStandardMaterial({ color: '#7e8a99', roughness: 0.9 });
    const tree = new THREE.MeshStandardMaterial({ color: '#33503a', roughness: 1 });
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      m.count = 0;
      return m;
    };
    return {
      floor: mk(box, concreteDark, 140),
      wallL: mk(box, concrete, 140),
      wallR: mk(box, concrete, 140),
      lipL: mk(box, steel, 140),
      lipR: mk(box, steel, 140),
      stator: mk(box, stator, 140),
      pylon: mk(cyl, concrete, 120),
      floor2: mk(box, concreteDark, 140),
      wallFar: mk(box, concrete, 140),
      lip2: mk(box, steel, 560),
      stator2: mk(box, stator, 280),
      dash: mk(box, paint, 220),
      lamp: mk(box, steel, 80),
      lampHead: mk(box, lampHead, 80),
      building: mk(box, building, 90),
      tree: mk(cone, tree, 260),
      materials: { lampHead, stator },
    };
  }, []);

  // environment map for metallic body reflections
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    const bg = new THREE.Color(night ? '#060a12' : '#a9bfd3');
    scene.background = bg;
    scene.fog = new THREE.Fog(bg, 160, night ? 900 : 1600);
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = night ? 0.25 : 1;
  }, [night, scene]);

  useEffect(() => {
    const cut = camera === 'cutaway';
    for (const m of [mats.body, mats.flank]) {
      m.opacity = cut ? 0.2 : 1;
      m.depthWrite = !cut;
    }
    mats.canopy.opacity = cut ? 0.1 : 0.84;
    mats.canopy.depthWrite = !cut;
    if (interiorRef.current) interiorRef.current.visible = cut;
    inst.wallR.visible = !cut;
    inst.lipR.visible = !cut;
  }, [camera, mats, inst, model]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  // dev-only inspection handle for visual debugging (stripped from production builds)
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __debugRig?: () => RoofRig | null }).__debugRig = () => rigRef.current;
  }, []);

  useFrame((state) => {
    const now = state.clock.elapsedTime;
    const frameDt = Math.min(0.1, now - lastFrame.current);
    lastFrame.current = now;
    const smp = sampleAt(result, clock.t);
    const ref = sceneRef(result, smp, alignDistM);
    const sign = ref.flip ? -1 : 1;
    const podU = ref.podU;
    const rel = (u: number) => sign * (u - podU);
    const onGuidewaySet = ref.kind === 'guideway';
    const air = ref.kind === 'air';
    const cut = camera === 'cutaway';
    const Lp = info.dims.L;
    // the pod stays at z = 0; during MERGE / EXIT the lanes slide sideways under it
    const zs = onGuidewaySet ? LANE_W * smp.laneOffset : 0;

    // ---------------- pod pose: on the guideway the pod rides its own Halbach skids (no sled)
    const gap = smp.skidPadContact ? -0.01 : smp.liftFraction * GAP_VIS;
    let baseY = 0;
    let pitch = 0;
    if (air) {
      baseY = smp.h;
      pitch = AIRBORNE_STATES.includes(smp.mode) ? -0.012 * smp.a : 0;
    } else if (onGuidewaySet) {
      const deck = podU >= 0 ? deckHeight(podU) : 0;
      pitch = Math.atan(sign * deckSlope(podU));
      baseY = deck + gap;
    }
    podY.current = baseY;
    if (podRef.current) {
      podRef.current.position.set(0, baseY, 0);
      podRef.current.rotation.z = pitch;
    }
    if (chuteRef.current) {
      chuteRef.current.visible = smp.parachute && smp.h > 0.3;
      chuteRef.current.position.set(0, baseY, 0);
      chuteRef.current.rotation.z = podRef.current?.rotation.z ?? 0;
    }

    // wheels: roll only when the pod drives on its own wheels
    const rolling = !air && !(smp.onGuideway && smp.wheelRetract > 0.5);
    const spin = -smp.s / WHEEL_RADIUS;
    for (const w of wheelList) {
      // wheels fold up and inward into the fairings once the Halbach skids carry the pod
      const r = smp.wheelRetract;
      const z0 = (w.userData.z0 ??= w.position.z) as number;
      w.position.y = WHEEL_RADIUS + r * 0.1 - gap * (1 - r);
      w.position.z = z0 - Math.sign(z0) * r * 0.14;
      w.scale.setScalar(1 - 0.45 * r);
      if (rolling) w.rotation.z = spin;
    }

    // roof rotors: staged deploy (rail doors, arms, locks, blades), pods tilt forward in cruise, spin when powered
    let deploy = smp.rotorDeploy;
    let tilt = smp.rotorTilt;
    let spinning = AIRBORNE_STATES.includes(smp.mode) && smp.mode !== 'PARACHUTE';
    // blades turn only while the trace plays (a paused trace is a frozen moment)
    let spinRate = !clock.playing ? 0 : spinning ? 26 : smp.mode === 'ROTORS_OUT' && deploy > 0.9 ? (14 * (deploy - 0.9)) / 0.1 : 0;
    if (demoStart !== null && model.air) {
      const pose = demoPose(performance.now() / 1000 - demoStart);
      deploy = pose.deploy;
      tilt = pose.tilt;
      spinning = pose.spinning;
      spinRate = spinning ? 26 : 0;
    }
    const st = rotorStages(deploy);
    if (rigRef.current) poseRoofRig(rigRef.current, st, tilt * cruiseTiltDeg, spinRate * frameDt, demoStart !== null ? 8 : smp.rotorsOnline, demoStart !== null ? 4 : smp.armsOnline, cut, mats.roof);

    // traffic: individual pods on their own maglev in the full-speed lanes (nothing is coupled). Baseline: one pod every
    // headway (about 333 m at 2 s and 600 km/h). Only with the later-upgrade close-gap platoon (slider > 1) are they a few metres apart.
    const showTraffic = onGuidewaySet && traffic !== null && smp.legIndex === result.legs.findIndex((l) => l.kind === 'guideway') && clock.t > traffic.tM - 400 && clock.t < traffic.tE + 300;
    const slotS = traffic ? (clock.t <= traffic.tE ? traffic.sM + traffic.vC * (clock.t - traffic.tM) : traffic.sE + traffic.vC * (clock.t - traffic.tE)) : 0;
    const slotX = slotS - smp.s;
    const close = !!traffic && traffic.gap > 0;
    const unit = close ? 5.5 + traffic!.gap : (traffic?.headway ?? 333);
    const n1 = close ? Math.min(LANE1_N, traffic!.n - 1) : 4; // baseline: two pods ahead and two behind at the headway
    const ahead = Math.floor(n1 / 2);
    laneRefs.current.forEach((g, k) => {
      if (!g) return;
      let x: number;
      let z: number;
      if (k < LANE1_N) {
        if (k >= n1) {
          g.visible = false;
          return;
        }
        const j = k < ahead ? k + 1 : -(k - ahead + 1); // slots ahead (+) and behind (-) of the pod's slot
        x = slotX + j * unit + (Math.sign(j) * (Lp - 5.5)) / 2;
        z = -LANE_W + zs;
      } else {
        const j = k - LANE1_N;
        x = close ? slotX + 90 + j * 12 : slotX + unit / 2 + (j - 3) * unit; // lane 2, same speed: a second platoon, or pods at the headway
        z = -2 * LANE_W + zs;
      }
      g.visible = showTraffic && Math.abs(x) < 900;
      if (g.visible) g.position.set(x, DECK_H + GAP_VIS, z);
    });

    // drag arrow
    if (arrowRef.current) {
      arrowRef.current.visible = showForces && smp.v > 0.5 && !cut;
      const len = 0.3 + 1.3 * Math.log10(1 + smp.dragN / 50);
      arrowRef.current.scale.set(len, 1, 1);
      arrowRef.current.position.set(info.dims.L / 2 + 0.2 + len, baseY + info.centreY + 0.1, 0);
    }

    // static port group
    if (portRef.current) {
      portRef.current.visible = onGuidewaySet && Math.abs(podU) < 1500;
      portRef.current.position.set(rel(0), 0, zs);
      portRef.current.scale.set(sign, 1, 1);
    }

    // take-off and landing pads (clear circles)
    const padR = (model.air?.clearCircleM ?? 30) / 2;
    const pads: (number | undefined)[] = air ? [ref.padA, ref.padB ?? (['LANDING', 'ROTORS_STOWED'].includes(smp.mode) ? 0 : undefined)] : [undefined, undefined];
    padRefs.current.forEach((g, k) => {
      if (!g) return;
      const x = pads[k];
      g.visible = x !== undefined && Math.abs(x) < 2500;
      if (g.visible) {
        g.position.set(x!, 0.012, 0);
        g.scale.setScalar(padR / 15);
      }
    });

    const uMin = podU - (ref.flip ? WIN_FRONT : WIN_BACK);
    const uMax = podU + (ref.flip ? WIN_BACK : WIN_FRONT);
    // road strip (road zone is u < 0 in guideway sets, or everywhere on a road-only set; none in the air)
    if (roadRef.current) {
      const lo = uMin - 300;
      const hi = air ? lo : ref.roadOnly ? uMax + 300 : Math.min(0, uMax + 300);
      roadRef.current.visible = hi > lo;
      if (hi > lo) {
        roadRef.current.scale.set(hi - lo, 1, 1);
        roadRef.current.position.set(rel((lo + hi) / 2), 0.005, zs);
      }
    }
    // guideway segments
    let c = 0;
    if (onGuidewaySet) {
      for (let u0 = Math.max(0, Math.floor(uMin / SEG) * SEG); u0 < uMax && c < 140; u0 += SEG) {
        const mid = u0 + SEG / 2;
        const h = deckHeight(mid);
        const rot = Math.atan(sign * deckSlope(mid));
        const len = SEG / Math.cos(rot) + 0.02;
        const x = rel(mid);
        const set = (m: THREE.InstancedMesh, y: number, z: number, sy: number, sz: number) => {
          dummy.position.set(x, h + y, z + zs);
          dummy.rotation.set(0, 0, rot);
          dummy.scale.set(len, sy, sz);
          dummy.updateMatrix();
          m.setMatrixAt(c, dummy.matrix);
        };
        const flat = (m: THREE.InstancedMesh, idx: number, y: number, z: number, sy: number, sz: number) => {
          dummy.position.set(x, DECK_H + y, z + zs);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(SEG + 0.02, sy, sz);
          dummy.updateMatrix();
          m.setMatrixAt(idx, dummy.matrix);
        };
        set(inst.floor, -0.2, 0, 0.4, 2.9);
        // the wall between lane 0 and the full-speed lanes ends where the ramp reaches the deck (merge zone)
        set(inst.wallL, 0.275, -1.3, mid < RAMP_END ? 0.55 : 0.001, 0.3);
        // full-speed lanes 1 and 2: one wide elevated deck beside lane 0
        flat(inst.floor2, c, -0.2, -LANE_W - 1.45, 0.4, 2 * LANE_W + 0.1);
        flat(inst.wallFar, c, 0.275, -2 * LANE_W - 1.3, 0.55, 0.3);
        for (let k = 0; k < 2; k++) {
          const zc = -(k + 1) * LANE_W;
          flat(inst.lip2, 4 * c + 2 * k, 0.51, zc - 1.1, 0.08, 0.12);
          flat(inst.lip2, 4 * c + 2 * k + 1, 0.51, zc + 1.1, 0.08, 0.12);
          flat(inst.stator2, 2 * c + k, 0.012, zc, 0.025, 0.7);
        }
        set(inst.wallR, 0.275, 1.3, 0.55, 0.3);
        set(inst.lipL, 0.51, -1.1, 0.08, 0.12);
        set(inst.lipR, 0.51, 1.1, 0.08, 0.12);
        set(inst.stator, 0.012, 0, 0.025, 0.7);
        c++;
      }
    }
    inst.lip2.count = 4 * c;
    inst.stator2.count = 2 * c;
    inst.lip2.instanceMatrix.needsUpdate = true;
    inst.stator2.instanceMatrix.needsUpdate = true;
    for (const m of [inst.floor, inst.wallL, inst.wallR, inst.lipL, inst.lipR, inst.stator, inst.floor2, inst.wallFar]) {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
    }
    // pylons
    c = 0;
    if (onGuidewaySet) {
      for (let u = Math.max(120, Math.ceil(uMin / 30) * 30); u < uMax && c < 60; u += 30) {
        const h = deckHeight(u) - 0.4;
        if (h < 1.2) continue;
        dummy.position.set(rel(u), h / 2, zs);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        inst.pylon.setMatrixAt(c++, dummy.matrix);
      }
      // wide piers under the full-speed lanes
      for (let u = Math.ceil(uMin / 30) * 30; u < uMax && c < 120; u += 30) {
        dummy.position.set(rel(u), (DECK_H - 0.4) / 2, -1.5 * LANE_W + zs);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1.1, DECK_H - 0.4, 3.2);
        dummy.updateMatrix();
        inst.pylon.setMatrixAt(c++, dummy.matrix);
      }
    }
    inst.pylon.count = c;
    inst.pylon.instanceMatrix.needsUpdate = true;
    // road dashes and lamps
    const roadMax = air ? -Infinity : ref.roadOnly ? uMax : Math.min(uMax, 0);
    c = 0;
    for (let u = Math.floor(uMin / 12) * 12; u < roadMax - 4 && c < 216; u += 12) {
      for (const z of [-1.75, 1.75]) {
        dummy.position.set(rel(u + 2), 0.012, z + zs);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(4, 0.01, 0.13);
        dummy.updateMatrix();
        inst.dash.setMatrixAt(c++, dummy.matrix);
      }
    }
    inst.dash.count = c;
    inst.dash.instanceMatrix.needsUpdate = true;
    c = 0;
    for (let u = Math.floor(uMin / 40) * 40; u < roadMax && c < 78; u += 40) {
      for (const z of [-6, 6]) {
        dummy.position.set(rel(u), 3, z + zs);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.14, 6, 0.14);
        dummy.updateMatrix();
        inst.lamp.setMatrixAt(c, dummy.matrix);
        dummy.position.set(rel(u), 6, z * 0.86 + zs);
        dummy.scale.set(0.5, 0.12, 1.6);
        dummy.updateMatrix();
        inst.lampHead.setMatrixAt(c, dummy.matrix);
        c++;
      }
    }
    inst.lamp.count = c;
    inst.lampHead.count = c;
    inst.lamp.instanceMatrix.needsUpdate = true;
    inst.lampHead.instanceMatrix.needsUpdate = true;
    // distant buildings for parallax (road and guideway sets)
    c = 0;
    if (!air) {
      for (let k = Math.floor(uMin / 45); k * 45 < uMax && c < 90; k++) {
        const r1 = hash(k);
        const r2 = hash(k + 1000);
        const side = r1 > 0.5 ? 1 : -1;
        const hgt = 6 + r2 * 34;
        dummy.position.set(rel(k * 45), hgt / 2, side * (35 + r2 * 60) + zs);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(14 + r1 * 16, hgt, 12 + r2 * 10);
        dummy.updateMatrix();
        inst.building.setMatrixAt(c++, dummy.matrix);
      }
    }
    inst.building.count = c;
    inst.building.instanceMatrix.needsUpdate = true;
    // countryside trees under an air hop (wider window, kept clear of the pads)
    c = 0;
    if (air) {
      const back = 900;
      const front = 1500;
      for (let k = Math.floor((podU - back) / 22); k * 22 < podU + front && c < 260; k++) {
        const r1 = hash(k + 7);
        const r2 = hash(k + 3000);
        const z = (r1 > 0.5 ? 1 : -1) * (padR + 8 + r2 * 420);
        const x = rel(k * 22);
        const nearPad = pads.some((px) => px !== undefined && Math.abs(x - px) < padR + 10 && Math.abs(z) < padR + 10);
        if (nearPad) continue;
        const hgt = 7 + r1 * 9;
        dummy.position.set(x, hgt / 2, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(2.2 + r2 * 2, hgt, 2.2 + r2 * 2);
        dummy.updateMatrix();
        inst.tree.setMatrixAt(c++, dummy.matrix);
      }
    }
    inst.tree.count = c;
    inst.tree.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <hemisphereLight args={[night ? '#3a4a6a' : '#dfeaf5', night ? '#0a0c10' : '#5a6152', night ? 0.35 : 1.1]} />
      <directionalLight position={[-40, 60, 30]} intensity={night ? 0.25 : 1.6} />
      <CameraRig mode={camera} podY={podY} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[8000, 8000]} />
        <meshStandardMaterial color={night ? '#121712' : '#6f7d63'} roughness={1} />
      </mesh>
      <mesh ref={roadRef} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1, 11]} />
        <meshStandardMaterial color={night ? '#1b1d21' : '#3b3f45'} roughness={0.95} />
      </mesh>
      <group>
        {Object.entries(inst).map(([k, m]) => (k === 'materials' ? null : <primitive key={k} object={m as THREE.InstancedMesh} />))}
      </group>
      <group ref={portRef}>
        <Port night={night} cut={camera === 'cutaway'} />
      </group>
      {[0, 1].map((k) => (
        <group key={`pad${k}`} ref={(g) => (padRefs.current[k] = g)} visible={false}>
          <Pad night={night} />
        </group>
      ))}
      <Pod ref={podRef} model={model} materials={mats} wheelRefs={wheelList} onRig={onRig} interiorRef={interiorRef} showInterior />
      <group ref={chuteRef} visible={false}>
        <Parachute materials={mats} dims={info.dims} />
      </group>
      {Array.from({ length: LANE1_N + LANE2_N }, (_, k) => {
        const tm = TRAFFIC_MODELS[k % TRAFFIC_MODELS.length];
        return (
          <group key={`traffic-${k}`} ref={(g) => (laneRefs.current[k] = g)} visible={false}>
            <Pod model={tm} materials={mats} lite />
          </group>
        );
      })}
      <group ref={arrowRef} visible={false}>
        {/* drag force arrow, pointing rearward; length grows with log(drag) */}
        <mesh position={[-0.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.035, 0.035, 1, 8]} />
          <meshBasicMaterial color="#ff8a4c" toneMapped={false} />
        </mesh>
        <mesh position={[-1.0, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <coneGeometry args={[0.1, 0.25, 12]} />
          <meshBasicMaterial color="#ff8a4c" toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

/** A surveyed take-off / landing pad: a 30 m clear circle (scaled per model) with a blue edge ring. */
function Pad({ night }: { night: boolean }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[15, 64]} />
        <meshStandardMaterial color={night ? '#2a2e33' : '#c9ccd0'} roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[14.4, 15, 64]} />
        <meshBasicMaterial color="#2f9bff" toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[5.6, 6, 48]} />
        <meshBasicMaterial color="#eef1f4" />
      </mesh>
    </group>
  );
}

function Port({ night, cut }: { night: boolean; cut: boolean }) {
  const white = <meshStandardMaterial color="#eef1f4" roughness={0.6} />;
  return (
    <group>
      {/* platforms either side of the at-grade entry bay */}
      {(cut ? [-1] : [-1, 1]).map((s) => (
        <mesh key={s} position={[BAY_END / 2, 0.275, s * 3.3]}>
          <boxGeometry args={[BAY_END - 6, 0.55, 3.4]} />
          <meshStandardMaterial color="#cfd4da" roughness={0.8} />
        </mesh>
      ))}
      {/* canopy roof and columns */}
      <mesh position={[BAY_END / 2, 5.0, 2.6]}>
        <boxGeometry args={[BAY_END + 4, 0.25, 8.6]} />
        {white}
      </mesh>
      <mesh position={[BAY_END / 2, 4.85, 0]}>
        <boxGeometry args={[BAY_END, 0.04, 0.12]} />
        <meshBasicMaterial color="#2f9bff" toneMapped={false} />
      </mesh>
      {[4, BAY_END / 2, BAY_END - 4].flatMap((x) =>
        [-1, 1].map((s) => (
          <mesh key={`${x}${s}`} position={[x, 2.5, s > 0 ? 6.4 : -1.2]}>
            <cylinderGeometry args={[0.18, 0.18, 5.0, 12]} />
            {white}
          </mesh>
        )),
      )}
      {/* entry gate with guided-entry flare */}
      {[-1, 1].map((s) => (
        <group key={`g${s}`}>
          <mesh position={[0, 2, s * 2.1]}>
            <boxGeometry args={[0.3, 4, 0.3]} />
            {white}
          </mesh>
          <mesh position={[-4, 0.275, s * 1.9]} rotation={[0, s * 0.18, 0]}>
            <boxGeometry args={[8, 0.55, 0.25]} />
            <meshStandardMaterial color="#b9bec4" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 4.1, 0]}>
        <boxGeometry args={[0.3, 0.3, 4.5]} />
        {white}
      </mesh>
      <mesh position={[0.17, 4.1, 0]}>
        <boxGeometry args={[0.02, 0.08, 4.0]} />
        <meshBasicMaterial color={night ? '#4fb3ff' : '#2f9bff'} toneMapped={false} />
      </mesh>
    </group>
  );
}

function CameraRig({ mode, podY }: { mode: CameraMode; podY: React.MutableRefObject<number> }) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.maxDistance = 160;
    c.minDistance = 3;
    c.target.set(0, podY.current + 1, 0);
    controlsRef.current = c;
    return () => {
      c.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, podY]);
  const lastY = useRef(0);
  const reduced = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => {
    const controls = controlsRef.current;
    if (mode === 'orbit' && controls) {
      controls.target.set(0, podY.current + 1, 0);
      camera.position.set(-10, podY.current + 4.5, 8);
    }
  }, [mode, camera, podY]);

  useFrame((state) => {
    const controls = controlsRef.current;
    if (!controls) return;
    // shift the image so the pod sits right of the HUD overlay on wide viewports
    const cam = camera as THREE.PerspectiveCamera;
    const offset = state.size.width > 640 ? -4 : 0;
    if (cam.filmOffset !== offset) {
      cam.filmOffset = offset;
      cam.updateProjectionMatrix();
    }
    const y = podY.current;
    if (mode === 'orbit') {
      controls.enabled = true;
      const dy = y - lastY.current;
      controls.target.y += dy;
      camera.position.y += dy;
      controls.update();
    } else {
      controls.enabled = false;
      // back off on narrow (portrait) viewports so the whole pod (and its rotors) stays in frame
      const k = Math.max(1, 1.3 / (state.size.width / Math.max(1, state.size.height)));
      const want =
        mode === 'follow'
          ? new THREE.Vector3(9.5 * k, y + 3.4 * k, 9.0 * k)
          : mode === 'close'
            ? new THREE.Vector3(5.2 * k, y + 2.6 * k, 5.4 * k)
            : new THREE.Vector3(0.3, y + 2.0 * k, 9.2 * k);
      if (reduced) camera.position.copy(want);
      else {
        camera.position.x += (want.x - camera.position.x) * 0.12;
        camera.position.z += (want.z - camera.position.z) * 0.12;
        // track the pod's height exactly (it climbs to 450 m) and ease only the relative camera offset
        const relY = camera.position.y - lastY.current;
        camera.position.y = y + relY + (want.y - y - relY) * 0.12;
      }
      if (mode === 'close') camera.lookAt(0.6, y + 0.55, 0.9);
      else camera.lookAt(mode === 'follow' ? -1.8 : 0, y + (mode === 'follow' ? 0.9 : 0.6), 0);
    }
    lastY.current = y;
  });
  return null;
}
