import { forwardRef, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { PodModel } from '../types';
import {
  CLEARANCE_ROAD,
  bodyGeometry,
  bottomY,
  canopyGeometry,
  flankGeometry,
  halfWidth,
  noseLine,
  sectionPoint,
  shoulderY,
  sillLine,
  tailFinGeometry,
  tailLight,
  topY,
  xOf,
} from './podGeometry';
import { buildRoofRig, type RoofMaterials, type RoofRig } from './roofRotors';

export interface PodMaterials {
  body: THREE.MeshPhysicalMaterial;
  flank: THREE.MeshPhysicalMaterial;
  canopy: THREE.MeshPhysicalMaterial;
  sill: THREE.MeshBasicMaterial;
  nose: THREE.MeshBasicMaterial;
  headlight: THREE.MeshBasicMaterial;
  tail: THREE.MeshBasicMaterial;
  seam: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  roof: RoofMaterials;
  blade: THREE.MeshStandardMaterial;
  motor: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
  cabinDark: THREE.MeshStandardMaterial;
  screen: THREE.MeshBasicMaterial;
  chute: THREE.MeshStandardMaterial;
}


export function makePodMaterials(): PodMaterials {
  return {
    body: new THREE.MeshPhysicalMaterial({ color: '#c9ced5', metalness: 0.92, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, transparent: true, opacity: 1, side: THREE.DoubleSide }),
    flank: new THREE.MeshPhysicalMaterial({ color: '#15191f', metalness: 0.6, roughness: 0.18, clearcoat: 1, transparent: true, opacity: 1, side: THREE.DoubleSide }),
    canopy: new THREE.MeshPhysicalMaterial({ color: '#05080c', metalness: 0.3, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.84, side: THREE.DoubleSide, depthWrite: false }),
    sill: new THREE.MeshBasicMaterial({ color: '#2f9bff', toneMapped: false }),
    nose: new THREE.MeshBasicMaterial({ color: '#5cc2ff', toneMapped: false }),
    headlight: new THREE.MeshBasicMaterial({ color: '#eef8ff', toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: '#ff2b3d', toneMapped: false }),
    seam: new THREE.MeshStandardMaterial({ color: '#2a3038', metalness: 0.5, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1b1f24', metalness: 0.4, roughness: 0.6 }),
    roof: {
      rail: new THREE.MeshPhysicalMaterial({ color: '#07090c', metalness: 0.5, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide }),
      door: new THREE.MeshPhysicalMaterial({ color: '#0a0d11', metalness: 0.5, roughness: 0.1, clearcoat: 1, side: THREE.DoubleSide }),
      trough: new THREE.MeshStandardMaterial({ color: '#030405', roughness: 1, side: THREE.DoubleSide }),
      arm: new THREE.MeshStandardMaterial({ color: '#2b2f35', metalness: 0.35, roughness: 0.55 }),
      pod: new THREE.MeshStandardMaterial({ color: '#16191d', metalness: 0.6, roughness: 0.35 }),
      blade: new THREE.MeshStandardMaterial({ color: '#0e1012', metalness: 0.1, roughness: 0.7, side: THREE.DoubleSide }),
      bladeTip: new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.6 }),
      disc: new THREE.MeshBasicMaterial({ color: '#9fb3c4', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      light: new THREE.MeshBasicMaterial({ color: '#2f9bff', toneMapped: false }),
      lock: new THREE.MeshBasicMaterial({ color: '#2f9bff', toneMapped: false }),
    },
    blade: new THREE.MeshStandardMaterial({ color: '#30363e', metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide }),
    motor: new THREE.MeshStandardMaterial({ color: '#59616b', metalness: 0.85, roughness: 0.3 }),
    tyre: new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: '#8d949c', metalness: 0.9, roughness: 0.3 }),
    seat: new THREE.MeshStandardMaterial({ color: '#e6e0d3', roughness: 0.75 }),
    cabinDark: new THREE.MeshStandardMaterial({ color: '#191d22', metalness: 0.3, roughness: 0.6 }),
    screen: new THREE.MeshBasicMaterial({ color: '#8fd6ff', toneMapped: false }),
    chute: new THREE.MeshStandardMaterial({ color: '#f08a24', roughness: 0.8, side: THREE.DoubleSide }),
  };
}

export const WHEEL_RADIUS = 0.33;

export interface PodGeometryInfo {
  dims: { L: number; W: number; H: number };
  wheelX: number[];
  wheelZ: number;
  centreY: number;
  rotorR: number;
  sillY: number;
}

export function podInfo(model: PodModel): PodGeometryInfo {
  const dims = { L: model.lengthM, W: model.widthM, H: model.heightM };
  const rotorR = (model.air?.rotorDiameterM ?? 1.6) / 2;
  return {
    dims,
    wheelX: [xOf(dims, 0.24), xOf(dims, 0.79)],
    wheelZ: dims.W / 2 - 0.34,
    centreY: (topY(dims, 0.5) + bottomY(0.5)) / 2,
    rotorR,
    sillY: shoulderY(dims, 0.5) - 0.12,
  };
}

interface PodProps {
  model: PodModel;
  materials: PodMaterials;
  /** Wheel meshes are collected here so the frame loop can spin them. */
  wheelRefs?: THREE.Object3D[];
  /** Receives the roof rotor rig so the frame loop can pose it (main pod only). */
  onRig?: (rig: RoofRig | null) => void;
  interiorRef?: React.MutableRefObject<THREE.Group | null>;
  showInterior?: boolean;
  /** Background traffic: body, glass and lights only (no cabin or small parts). */
  lite?: boolean;
}

/** One AERO X-75 pod. Local frame: origin on the ground under the body centre, nose toward +x. */
export const Pod = forwardRef<THREE.Group, PodProps>(function Pod({ model, materials, wheelRefs, onRig, interiorRef, showInterior, lite }, ref) {
  const info = useMemo(() => podInfo(model), [model]);
  const { dims } = info;
  const geo = useMemo(() => {
    const body = bodyGeometry(dims);
    const tubeAlong = (pts: THREE.Vector3[], r: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r, 5, false);
    const vertical = (dd: number, side: 1 | -1, a0: number, a1: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = a0 + ((a1 - a0) * i) / 12;
        pts.push(sectionPoint(dims, dd, side > 0 ? a : Math.PI - a, 1.006));
      }
      return tubeAlong(pts, 0.006);
    };
    const doorD = model.id === 'duo' ? [0.33, 0.6] : model.id === 'lounge' ? [0.3, 0.5, 0.7] : [0.33, 0.66];
    const seams = ([1, -1] as const).flatMap((s) => doorD.map((dd) => vertical(dd, s, -0.42, 0.5)));
    // slim white LED headlight strips just above the blue nose line
    const lamp = (side: 1 | -1) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) pts.push(sectionPoint(dims, 0.035 + (0.08 * i) / 10, side > 0 ? 0.22 : Math.PI - 0.22, 1.012));
      return tubeAlong(pts, 0.011);
    };
    // interior ambient light line along the beltline
    const ambient = (side: 1 | -1) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) pts.push(sectionPoint(dims, 0.26 + (0.5 * i) / 20, side > 0 ? 0.5 : Math.PI - 0.5, 0.93));
      return tubeAlong(pts, 0.008);
    };
    // charge-port flap outline on the right rear flank
    const flapPts: THREE.Vector3[] = [];
    for (const [dd, a] of [
      [0.8, 0.05],
      [0.86, 0.05],
      [0.86, 0.27],
      [0.8, 0.27],
      [0.8, 0.05],
    ] as [number, number][])
      flapPts.push(sectionPoint(dims, dd, a, 1.008));
    return {
      shell: body.shell,
      cap: body.cap,
      canopy: canopyGeometry(dims, model.id === 'access'),
      flankR: flankGeometry(dims, 1),
      flankL: flankGeometry(dims, -1),
      sillL: sillLine(dims, -1),
      sillR: sillLine(dims, 1),
      nose: noseLine(dims),
      tail: tailLight(dims),
      fin: tailFinGeometry(dims),
      seams,
      lampL: lamp(-1),
      lampR: lamp(1),
      ambL: ambient(-1),
      ambR: ambient(1),
      flap: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(flapPts, false, 'catmullrom', 0.05), 32, 0.005, 4, false),
    };
  }, [dims, model.id]);
  const floorY = bottomY(0.5) + 0.16;

  // v3 roof rotors (flying models only), built imperatively and handed to the frame loop
  const rig = useMemo(() => (onRig && model.air ? buildRoofRig(dims, model.air.rotorDiameterM, materials.roof) : null), [dims, model.air, materials, onRig]);
  useEffect(() => {
    onRig?.(rig);
  }, [rig, onRig]);

  const wheels = [];
  for (const x of info.wheelX)
    for (const side of [-1, 1])
      wheels.push(
        <group
          key={`${x}-${side}`}
          position={[x, WHEEL_RADIUS, side * info.wheelZ]}
          ref={(o) => {
            if (o && wheelRefs && !wheelRefs.includes(o)) wheelRefs.push(o);
          }}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.tyre}>
            <cylinderGeometry args={[WHEEL_RADIUS, WHEEL_RADIUS, 0.24, 28]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, side * 0.125]} material={materials.rim}>
            <cylinderGeometry args={[0.21, 0.21, 0.01, 7]} />
          </mesh>
          <mesh position={[0, 0, side * 0.132]} material={materials.sill}>
            <torusGeometry args={[0.215, 0.008, 6, 32]} />
          </mesh>
        </group>,
      );

  const tailX = xOf(dims, 1);
  const tailW = halfWidth(dims, 1);
  return (
    <group ref={ref}>
      <mesh geometry={geo.shell} material={materials.body} />
      <mesh geometry={geo.cap} material={materials.flank} />
      <mesh geometry={geo.flankR} material={materials.flank} />
      <mesh geometry={geo.flankL} material={materials.flank} />
      <mesh geometry={geo.canopy} material={materials.canopy} renderOrder={2} />
      <mesh geometry={geo.sillL} material={materials.sill} />
      <mesh geometry={geo.sillR} material={materials.sill} />
      <mesh geometry={geo.nose} material={materials.nose} />
      <mesh geometry={geo.lampL} material={materials.headlight} />
      <mesh geometry={geo.lampR} material={materials.headlight} />
      <mesh geometry={geo.tail} material={materials.tail} />
      <mesh geometry={geo.fin} material={materials.body} />
      <HalbachSkids dims={dims} materials={materials} />
      {!lite && <PodDetails geo={geo} materials={materials} dims={dims} tailX={tailX} tailW={tailW} />}
      {!lite && wheels}
      {rig && <primitive object={rig.root} />}
      {!lite && <Cabin model={model} floorY={floorY} dims={dims} materials={materials} />}
      {showInterior && (
        <group ref={interiorRef} visible={false}>
          <Systems model={model} floorY={floorY} dims={dims} wheelX={info.wheelX} />
        </group>
      )}
    </group>
  );
});

type PodGeo = { seams: THREE.BufferGeometry[]; flap: THREE.BufferGeometry; ambL: THREE.BufferGeometry; ambR: THREE.BufferGeometry };

/** Small parts: seams, charge flap, underbody, diffuser, camera pods, interior ambient line. */
function PodDetails({ geo, materials, dims, tailX, tailW }: { geo: PodGeo; materials: PodMaterials; dims: { L: number; W: number; H: number }; tailX: number; tailW: number }) {
  return (
    <group>
      <mesh geometry={geo.flap} material={materials.seam} />
      {geo.seams.map((g, i) => (
        <mesh key={i} geometry={g} material={materials.seam} />
      ))}
      {/* underbody: dark floor pan and a rear diffuser */}
      <mesh position={[0, CLEARANCE_ROAD - 0.004, 0]} material={materials.dark}>
        <boxGeometry args={[dims.L * 0.62, 0.012, dims.W * 0.62]} />
      </mesh>
      {[-0.42, -0.14, 0.14, 0.42].map((z) => (
        <mesh key={z} position={[tailX + 0.32, bottomY(0.95) + 0.06, z * tailW * 1.6]} material={materials.dark}>
          <boxGeometry args={[0.5, 0.12, 0.02]} />
        </mesh>
      ))}
      {/* side camera pods instead of mirrors */}
      {[1, -1].map((s) => {
        const p = sectionPoint(dims, 0.2, s > 0 ? 0.55 : Math.PI - 0.55, 1.03);
        return (
          <mesh key={`cam${s}`} position={p} scale={[0.09, 0.035, 0.03]} material={materials.flank}>
            <sphereGeometry args={[1, 16, 8]} />
          </mesh>
        );
      })}
      <mesh geometry={geo.ambL} material={materials.sill} />
      <mesh geometry={geo.ambR} material={materials.sill} />
    </group>
  );
}

/**
 * The pod's own built-in maglev: two passive Halbach-array skids under the floor (bible §3). Each skid is a slim rail of
 * magnet blocks in a rotating pattern; they lift the pod over the track's coils above about 50 km/h. Local frame as Pod.
 */
function HalbachSkids({ dims, materials }: { dims: { L: number; W: number; H: number }; materials: PodMaterials }) {
  const len = dims.L * 0.62;
  const n = 14;
  const blockL = len / n;
  const y = CLEARANCE_ROAD - 0.035;
  return (
    <group>
      {[1, -1].map((side) => (
        <group key={side} position={[0, y, side * (dims.W / 2 - 0.42)]}>
          <mesh material={materials.dark}>
            <boxGeometry args={[len, 0.05, 0.2]} />
          </mesh>
          {Array.from({ length: n }, (_, k) => (
            <mesh key={k} position={[-len / 2 + blockL * (k + 0.5), -0.027, 0]} material={k % 2 === 0 ? materials.motor : materials.blade}>
              <boxGeometry args={[blockL * 0.92, 0.008, 0.18]} />
            </mesh>
          ))}
          <mesh position={[0, 0.0, side * 0.102]} material={materials.sill}>
            <boxGeometry args={[len * 0.96, 0.012, 0.004]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Whole-pod parachute (ROOF_ROTOR_DESIGN.md §4.3): fired from the tail deck, aft and up between the rear rotor discs.
 * Three canopies (about 530 m² in all for a Five Air) on a riser, and four straps to the roof cage (two at the crest hoop,
 * two at the tail hoop). Local frame as Pod.
 */
export function Parachute({ materials, dims }: { materials: PodMaterials; dims: { L: number; W: number; H: number } }) {
  const parts = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    const confl = new THREE.Vector3(-0.6, dims.H + 5.5, 0);
    const line = (a: THREE.Vector3, b: THREE.Vector3) => {
      const dir = b.clone().sub(a);
      return { mid: a.clone().add(b).multiplyScalar(0.5), q: new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()), len: dir.length() };
    };
    const canopies = [
      new THREE.Vector3(-1.2, dims.H + 15, -5.2),
      new THREE.Vector3(-1.2, dims.H + 15, 5.2),
      new THREE.Vector3(-2.2, dims.H + 16.5, 0),
    ];
    const r = 7.5;
    const lines = canopies.flatMap((c) =>
      [0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k * Math.PI) / 3;
        return line(confl, new THREE.Vector3(c.x + Math.cos(a) * r * 0.95, c.y, c.z + Math.sin(a) * r * 0.95));
      }),
    );
    const straps = [
      new THREE.Vector3(0, dims.H * 0.98, 0.6),
      new THREE.Vector3(0, dims.H * 0.98, -0.6),
      new THREE.Vector3(-dims.L / 2 + 0.8, dims.H * 0.75, 0.45),
      new THREE.Vector3(-dims.L / 2 + 0.8, dims.H * 0.75, -0.45),
    ].map((pt) => line(pt, confl));
    return { canopies, r, lines, straps };
  }, [dims]);
  return (
    <group>
      {parts.canopies.map((c, k) => (
        <mesh key={k} position={c} material={materials.chute}>
          <sphereGeometry args={[parts.r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2.4]} />
        </mesh>
      ))}
      {[...parts.lines, ...parts.straps].map((l, k) => (
        <mesh key={k} material={materials.dark} position={l.mid} quaternion={l.q}>
          <cylinderGeometry args={[0.015, 0.015, l.len, 4]} />
        </mesh>
      ))}
    </group>
  );
}

/** Seats with headrest light bars, a slim dashboard with a glowing screen strip, and the cabin floor. */
function Cabin({ model, floorY, dims, materials }: { model: PodModel; floorY: number; dims: { L: number; W: number; H: number }; materials: PodMaterials }) {
  const X = (d: number) => xOf(dims, d);
  // each seat is scaled to fit under the local roof line of this low body
  const seat = (x: number, z: number, facing: 1 | -1, key: string, w = 0.5) => {
    const dLoc = (dims.L / 2 - x) / dims.L;
    const room = topY(dims, dLoc) - 0.14 - floorY;
    const k = Math.min(1, Math.max(0.6, room / 1.1));
    return (
    <group key={key} position={[x, floorY, z]} rotation={[0, facing > 0 ? 0 : Math.PI, 0]} scale={[1, k, 1]}>
      <mesh position={[0, 0.24, 0]} material={materials.seat}>
        <boxGeometry args={[0.52, 0.14, w]} />
      </mesh>
      <mesh position={[-0.25, 0.55, 0]} rotation={[0, 0, 0.18]} material={materials.seat}>
        <boxGeometry args={[0.12, 0.62, w * 0.96]} />
      </mesh>
      <mesh position={[-0.33, 0.95, 0]} rotation={[0, 0, 0.18]} material={materials.seat}>
        <boxGeometry args={[0.1, 0.2, w * 0.6]} />
      </mesh>
      <mesh position={[-0.285, 1.06, 0]} rotation={[0, 0, 0.18]} material={materials.sill}>
        <boxGeometry args={[0.02, 0.02, w * 0.5]} />
      </mesh>
      <mesh position={[0, 0.1, 0]} material={materials.cabinDark}>
        <boxGeometry args={[0.36, 0.16, w * 0.7]} />
      </mesh>
    </group>
    );
  };
  const seats: JSX.Element[] = [];
  if (model.id === 'duo') {
    seats.push(seat(X(0.45), -0.38, 1, 'a'), seat(X(0.45), 0.38, 1, 'b'));
  } else if (model.id === 'five') {
    seats.push(seat(X(0.44), -0.42, 1, 'a'), seat(X(0.44), 0.42, 1, 'b'));
    for (const z of [-0.58, 0, 0.58]) seats.push(seat(X(0.64), z, 1, `r${z}`, 0.48));
  } else if (model.id === 'lounge') {
    for (const [d, f] of [
      [0.36, -1],
      [0.47, 1],
      [0.6, -1],
      [0.71, 1],
    ] as [number, 1 | -1][])
      for (const z of [-0.45, 0.45]) seats.push(seat(X(d), z, f, `${d}${z}`));
  } else {
    seats.push(seat(X(0.44), -0.42, 1, 'a'), seat(X(0.44), 0.42, 1, 'b'));
    seats.push(
      <group key="wc">
        {/* wheelchair bay: floor docking plate and two clamps */}
        <mesh position={[X(0.62), floorY + 0.02, 0]} material={materials.cabinDark}>
          <boxGeometry args={[1.0, 0.03, 0.85]} />
        </mesh>
        {[-0.3, 0.3].map((z) => (
          <mesh key={z} position={[X(0.62), floorY + 0.07, z]} material={materials.sill}>
            <boxGeometry args={[0.16, 0.06, 0.05]} />
          </mesh>
        ))}
      </group>,
    );
  }
  const dashD = 0.31;
  const dashW = halfWidth(dims, dashD) * 1.3;
  const dashY = floorY + Math.min(0.42, topY(dims, dashD) - floorY - 0.22);
  return (
    <group>
      <mesh position={[X(0.5), floorY, 0]} material={materials.cabinDark}>
        <boxGeometry args={[dims.L * 0.5, 0.02, halfWidth(dims, 0.5) * 1.6]} />
      </mesh>
      {/* slim dashboard (no steering wheel: the pod drives itself) */}
      <mesh position={[X(dashD), dashY, 0]} rotation={[0, 0, -0.35]} material={materials.cabinDark}>
        <boxGeometry args={[0.3, 0.05, dashW]} />
      </mesh>
      <mesh position={[X(dashD) - 0.03, dashY + 0.035, 0]} rotation={[0, 0, -0.35]} material={materials.screen}>
        <boxGeometry args={[0.1, 0.004, dashW * 0.7]} />
      </mesh>
      {seats}
    </group>
  );
}

/** Cutaway-only systems: four battery strings, road motors, luggage cassette. */
function Systems({ model, floorY, dims, wheelX }: { model: PodModel; floorY: number; dims: { L: number; W: number; H: number }; wheelX: number[] }) {
  const X = (d: number) => xOf(dims, d);
  const cassetteLen = model.cassette === 'half' ? 0.65 : 1.0;
  const w = halfWidth(dims, 0.5);
  return (
    <group>
      {/* type X battery under the floor: four isolated strings */}
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} position={[X(0.32 + k * 0.1), floorY - 0.08, 0]}>
          <boxGeometry args={[dims.L * 0.095, 0.1, w * 1.2]} />
          <meshStandardMaterial color="#e0a526" emissive="#4a3000" />
        </mesh>
      ))}
      {/* road traction motors on both axles */}
      {wheelX.map((x) => (
        <mesh key={x} position={[x, 0.33, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.13, 0.13, dims.W * 0.42, 16]} />
          <meshStandardMaterial color="#3aa86b" />
        </mesh>
      ))}
      {/* luggage cassette in the tail */}
      <mesh position={[X(0.85), floorY + 0.28, 0]}>
        <boxGeometry args={[Math.min(cassetteLen, dims.L * 0.16), 0.5, 0.9]} />
        <meshStandardMaterial color="#9b7bd8" />
      </mesh>
    </group>
  );
}
