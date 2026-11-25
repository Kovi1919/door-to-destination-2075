import type { RoutePreset, FaultConfig } from '../types';

export const ROUTES: RoutePreset[] = [
  {
    id: 'orseg',
    name: 'Village → port by air → maglev (Őrség: 32 km air + 367 km)',
    description:
      'Global plan §5a, first legs: lift off from the meadow beside a farmhouse in Őriszentpéter, fly 32 km to the Zalaegerszeg high-speed road port, enter the maglev highway on its own built-in maglev, speed up in the merge lane, join a 12-pod virtual platoon in the full-speed lane and ride 367 km at 550 km/h, then leave by the exit lane at the Adriatic Gate terminal near Pula.',
    defaultPlatoonSize: 12,
    defaultModel: 'five',
    legs: [
      { kind: 'air', label: 'Air: meadow at Őriszentpéter → Zalaegerszeg port pad deck', lengthM: 32000, takeoffFrom: 'doorstep', clearCircleM: 40, landingAt: 'Zalaegerszeg port pad deck' },
      { kind: 'road', label: 'Pad deck to the highway on-ramp', lengthM: 600, limitKmh: 30 },
      { kind: 'guideway', label: 'Guideway 367 km via Slovenia to Pula', lengthM: 367000 },
      { kind: 'road', label: 'Off-ramp to the Gate terminal kerb', lengthM: 2500, limitKmh: 60 },
    ],
  },
  {
    id: 'airhop30',
    name: 'Air hop 30 km (doorstep → district port pad)',
    description: 'Door-to-pad flight: Hive clearance, roof rotors out (rail doors, arms, blades), vertical climb to 150 m, transition, 250 km/h cruise, approach, vertical landing, rotors stowed in the roof rails, then a short drive.',
    defaultPlatoonSize: 1,
    defaultModel: 'five',
    legs: [
      { kind: 'air', label: 'Air: garden clear circle → district port pad', lengthM: 30000, takeoffFrom: 'doorstep', clearCircleM: 36, landingAt: 'district port pad' },
      { kind: 'road', label: 'Pad to destination door', lengthM: 800, limitKmh: 40 },
    ],
  },
  {
    id: 'trafficRequest',
    name: 'Mid-journey air request from moving traffic (refused)',
    description: 'The passenger asks to fly while the pod is rolling in traffic. A pod never lifts out of moving traffic: the request is refused and the trip continues by road.',
    defaultPlatoonSize: 1,
    defaultModel: 'five',
    legs: [
      { kind: 'road', label: 'Avenue in traffic', lengthM: 3000, limitKmh: 50 },
      { kind: 'air', label: 'Air request from moving traffic', lengthM: 12000, takeoffFrom: 'traffic', clearCircleM: 0, landingAt: 'regional pad' },
      { kind: 'road', label: 'To the door', lengthM: 1500, limitKmh: 50 },
    ],
  },
  {
    id: 'urban',
    name: 'Urban road only (14 km)',
    description: 'City streets with stops and a 2 % climb. Battery and road drag only.',
    defaultPlatoonSize: 1,
    legs: [
      { kind: 'road', label: 'Depot to avenue', lengthM: 2500, limitKmh: 50, stopAtEnd: true },
      { kind: 'road', label: 'Avenue (2 % climb)', lengthM: 5000, limitKmh: 70, gradePercent: 2 },
      { kind: 'road', label: 'Ring road', lengthM: 4000, limitKmh: 90, stopAtEnd: true },
      { kind: 'road', label: 'Downtown to door', lengthM: 2500, limitKmh: 50, gradePercent: -1 },
    ],
  },
  {
    id: 'mixed',
    name: 'Road + 60 km solo on the maglev highway (no platoon) + road',
    description: 'Short hop on the maglev highway with no platoon to join: the pod runs alone at 550 km/h (no solo cap since J35) and pays the full solo drag.',
    defaultPlatoonSize: 1,
    legs: [
      { kind: 'road', label: 'Door to port', lengthM: 5000, limitKmh: 80 },
      { kind: 'guideway', label: 'Guideway 60 km', lengthM: 60000 },
      { kind: 'road', label: 'Port to door', lengthM: 4000, limitKmh: 50 },
    ],
  },
  {
    id: 'intercity',
    name: 'Intercity 500 km (multi-lane highway, platoon of 12)',
    description: 'City pair on the multi-lane maglev highway: the pod runs on its own built-in maglev, speeds up in the merge lane, drafts in a 12-pod virtual platoon (uncoupled, a few metres apart) in the full-speed lane at 550 km/h, and leaves by the exit lane.',
    defaultPlatoonSize: 12,
    legs: [
      { kind: 'road', label: 'Door to port (motorway)', lengthM: 12000, limitKmh: 130 },
      { kind: 'guideway', label: 'Guideway 500 km', lengthM: 500000 },
      { kind: 'road', label: 'Port to door', lengthM: 8000, limitKmh: 80 },
    ],
  },
  {
    id: 'research800',
    name: '800 km/h research scenario (UNVALIDATED)',
    description: 'Sensitivity case only. Drag, noise, energy, guideway geometry and stopping distance at 800 km/h are unvalidated.',
    defaultPlatoonSize: 12,
    research: true,
    paramOverrides: { maglevComfortG: 0.15 },
    legs: [
      { kind: 'road', label: 'Door to port', lengthM: 10000, limitKmh: 130 },
      { kind: 'guideway', label: 'Research guideway 400 km', lengthM: 400000, cruiseKmh: 800 },
      { kind: 'road', label: 'Port to door', lengthM: 5000, limitKmh: 80 },
    ],
  },
];

export const NO_FAULTS: FaultConfig = {
  reservationCancelled: { enabled: false },
  misalignment: { enabled: false },
  lossOfLift: { enabled: false },
  guidewayPowerLoss: { enabled: false },
  rotorOut: { enabled: false },
  armLost: { enabled: false },
  batteryString: { enabled: false },
  hiveLinkLost: { enabled: false },
};

export function routeById(id: string): RoutePreset {
  return ROUTES.find((r) => r.id === id) ?? ROUTES[0];
}
