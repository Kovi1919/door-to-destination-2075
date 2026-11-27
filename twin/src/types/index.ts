// Shared types. All physical quantities inside the engine are SI (m, s, kg, N, W, J).
// Parameter names carry their unit as a suffix; conversion happens at the engine/UI boundary.

export type Mode =
  // road
  | 'PARKED'
  | 'ROAD_READY'
  | 'ROAD_DRIVE'
  // high-speed mode: the pod's OWN built-in maglev (passive Halbach skids) on a multi-lane maglev highway
  | 'PORT_APPROACH'
  | 'GUIDEWAY_ENTRY'
  | 'MERGE'
  | 'MAGLEV_ACCEL'
  | 'MAGLEV_CRUISE'
  | 'EXIT'
  | 'MAGLEV_BRAKE'
  | 'GUIDEWAY_EXIT'
  // air mode: v3 roof rotors (4 arms in an X, 8 rotors in coaxial pairs)
  | 'AIR_CLEARANCE'
  | 'ROTORS_OUT'
  | 'VERTICAL_CLIMB'
  | 'TRANSITION'
  | 'AIR_CRUISE'
  | 'APPROACH'
  | 'LANDING'
  | 'ROTORS_STOWED'
  | 'PARACHUTE'
  // emergencies
  | 'ABORT'
  | 'SAFE_STOP'
  | 'MAINTENANCE';

export type ModelId = 'duo' | 'five' | 'lounge' | 'access';

export interface Params {
  // vehicle
  massKg: number;
  cdA_m2: number;
  batteryNominalKWh: number;
  batteryUsableFraction: number;
  roadCrr: number;
  roadDrivetrainEff: number;
  roadRegenEff: number;
  roadMaxPowerKW: number;
  roadMaxAccelG: number;
  roadComfortDecelG: number;
  auxPowerKW: number;
  minSocToStart: number;
  // air mode (vehicle)
  maxTakeoffKg: number;
  rotorDiameterM: number;
  rotorCount: number;
  figureOfMerit: number;
  coaxialFactor: number;
  downloadFraction: number;
  airDriveEff: number;
  liftSpanM: number;
  cruiseInducedFactor: number;
  flightCdAAdd_m2: number;
  rotorProfileHoverKW: number;
  rotorProfileFactor: number;
  tipSpeedMps: number;
  cruiseTiltDeg: number;
  motorRatingKW: number;
  oneRotorOutFactor: number;
  worstMotorFactor: number;
  propulsiveEff: number;
  descentPowerFactor: number;
  clearCircleRequiredM: number;
  // environment
  airDensityKgM3: number;
  windSteadyMps: number;
  windGustMps: number;
  icing: number;
  // limits
  roadServiceKmh: number;
  restrictedRoadKmh: number;
  maglevCruiseKmh: number;
  maglevMaxKmh: number;
  soloMaxKmh: number;
  researchMaxKmh: number;
  maglevComfortG: number;
  emergencyBrakeG: number;
  eddyBrakeG: number;
  // air operations
  airCruiseKmh: number;
  /** J105 two-speed rule: hops from airFastMinKm up to the fast band's battery range (about 105 km, derived) fly at airFastCruiseKmh. */
  airFastCruiseKmh: number;
  airFastMinKm: number;
  /** Energy per km in the fast band against the 250 km/h figure (arm-fairing wings, slowed rotors). */
  airFastEnergyFactor: number;
  liftColumnM: number;
  airCruiseAltM: number;
  climbRateMps: number;
  descentRateMps: number;
  transitionAccelG: number;
  approachDecelG: number;
  clearanceTimeS: number;
  rotorDeployTimeS: number;
  rotorStowTimeS: number;
  airReserveFraction: number;
  windLimitMps: number;
  gustLimitMps: number;
  parachuteMinAltM: number;
  parachuteSinkMps: number;
  // guideway entry
  approachDistM: number;
  approachSpeedKmh: number;
  transitionMaxKmh: number;
  alignDistM: number;
  alignToleranceMm: number;
  alignRetries: number;
  alignRetryTimeS: number;
  laneChangeTimeS: number;
  liftoffKmh: number;
  wheelRetractTimeS: number;
  abortTimeS: number;
  nominalGapMm: number;
  // guideway
  halbachLD550: number;
  inductiveChargeKW: number;
  inductiveEff: number;
  waysideMotorEff: number;
  guidewayLossN: number;
  levitationKWPerT: number;
  maglevRegenEff: number;
  trailingCdAIncrement_m2: number;
  podLengthM: number;
  /** BASELINE spacing in the full-speed lane (bible 14, 26 Nov 2026): headway in seconds, block braking. */
  headwayS: number;
  platoonGapM: number;
  platoonMaxGapM: number;
  reactionTimeS: number;
  gapMarginM: number;
  followerBrakeG: number;
  draftCoupledRatio: number;
  draftDecayLengths: number;
  cruiseFaultDelayS: number;
  // simulation
  stepSeconds: number;
  seed: number;
}

export type ParamKey = keyof Params;

export type AssumptionClass = 'constant' | 'brief' | 'spec' | 'bible' | 'assumed' | 'scenario';

export interface ParamMeta {
  key: ParamKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  group: 'Vehicle' | 'Air vehicle' | 'Environment' | 'Limits' | 'Air operations' | 'Guideway entry' | 'Guideway' | 'Platoon' | 'Simulation';
  assumption: AssumptionClass;
  source?: string;
  readOnly?: boolean;
}

export interface AirSpec {
  maxTakeoffKg: number;
  /** Diameter of each of the 8 roof rotors (4 coaxial pairs), m. */
  rotorDiameterM: number;
  /** Deployed span across the outer rotor tips, m (the lifting "wing" in cruise). */
  liftSpanM: number;
  /** Profile power of all 8 rotors in hover, kW (scaled by disc area). */
  profileHoverKW: number;
  /** Drag area added by arms, rotor pods and roots in flight, m². */
  flightCdAAdd_m2: number;
  /** Motor and inverter rating (2 minutes), kW: must cover the worst motor with one rotor out. */
  motorRatingKW: number;
  clearCircleM: number;
  /** Expected air range band with a 20 % reserve (bible), km. */
  rangeBandKm: [number, number];
}

export interface PodModel {
  id: ModelId;
  name: string;
  seats: string;
  lengthM: number;
  widthM: number;
  heightM: number;
  massKg: number;
  batteryNominalKWh: number;
  batteryUsableKWh: number;
  batteryType: string;
  cdA_m2: number;
  cassette: 'full' | 'half';
  /** Undefined: the model has no rotors and cannot fly (the Lounge). */
  air?: AirSpec;
}

export interface RoadLeg {
  kind: 'road';
  label: string;
  lengthM: number;
  limitKmh: number;
  gradePercent?: number;
  stopAtEnd?: boolean;
}

export interface GuidewayLeg {
  kind: 'guideway';
  label: string;
  lengthM: number;
  /** Requested cruise speed; if omitted the parameter maglevCruiseKmh is used. */
  cruiseKmh?: number;
}

/** Where a take-off is requested from. Trunks, guideway and moving traffic are never allowed. */
export type TakeoffSite = 'doorstep' | 'village-pad' | 'port-pad' | 'lay-by' | 'street' | 'trunk' | 'guideway' | 'traffic';

export interface AirLeg {
  kind: 'air';
  label: string;
  /** Straight-line ground distance, m. */
  lengthM: number;
  takeoffFrom: TakeoffSite;
  /** Diameter of the surveyed clear circle at the take-off spot, m. */
  clearCircleM: number;
  landingAt: string;
}

export type Leg = RoadLeg | GuidewayLeg | AirLeg;

export interface RoutePreset {
  id: string;
  name: string;
  description: string;
  legs: Leg[];
  defaultPlatoonSize: number;
  research?: boolean;
  paramOverrides?: Partial<Params>;
  /** Suggested model for this preset. */
  defaultModel?: ModelId;
}

export interface FaultSpec {
  enabled: boolean;
  /** Fault becomes active at the first opportunity at or after this simulated time. */
  atTimeS?: number;
}

export interface FaultConfig {
  reservationCancelled: FaultSpec;
  misalignment: FaultSpec;
  lossOfLift: FaultSpec;
  guidewayPowerLoss: FaultSpec;
  rotorOut: FaultSpec;
  armLost: FaultSpec;
  batteryString: FaultSpec;
  hiveLinkLost: FaultSpec;
}

export type FaultKey = keyof FaultConfig;

export interface SimConfig {
  params: Params;
  route: RoutePreset;
  /** Pods in the virtual platoon the pod joins in the full-speed lane (1 = solo). */
  platoonSize: number;
  faults: FaultConfig;
  modelId: ModelId;
}

export type Surface = 'road' | 'port' | 'guideway' | 'air';
export type EventType = 'transition' | 'refusal' | 'fault' | 'warning' | 'info' | 'invalid';

export interface SimEvent {
  timeS: number;
  positionM: number;
  type: EventType;
  mode: Mode;
  from?: Mode;
  to?: Mode;
  message: string;
}

export interface TelemetryRecord {
  timeS: number;
  mode: Mode;
  legIndex: number;
  surface: Surface;
  positionM: number;
  legPositionM: number;
  speedMps: number;
  accelMps2: number;
  altitudeM: number;
  verticalSpeedMps: number;
  dragN: number;
  tractionPowerKW: number;
  onboardPowerKW: number;
  waysidePowerKW: number;
  batterySOC: number;
  batteryNetKWh: number;
  waysideGridKWh: number;
  recoveredKWh: number;
  dissipatedKWh: number;
  /** Halbach lift as a share of the pod's weight 0..1 (passive: it grows with speed). */
  liftFraction: number;
  gapMm: number;
  /** Share of the pod's weight on its wheels (1 = rolling, 0 = levitating). */
  wheelLoad: number;
  /** Wheels retracted into the fairings 0..1. */
  wheelRetract: number;
  /** Pod is in a maglev highway lane (its own built-in maglev; no sled). */
  onGuideway: boolean;
  /** Cumulative energy put into the battery by the track's induction charging, kWh. */
  trackChargeKWh: number;
  /** Pods in the pod's virtual platoon (1 in the speed-up and exit lanes or when solo). */
  platoonSize: number;
  /** 0 = speed-up / exit lane, 1 = full-speed lane (fractions during MERGE and EXIT). */
  laneOffset: number;
  /** Gap to the pod ahead in the platoon, m (0 when not in a platoon). */
  platoonGapM: number;
  /** Pod sliding on the emergency glide pads of its skids (loss of lift). */
  skidPadContact: boolean;
  /** Roof rotor system deployed 0..1 (rail doors, arms, blades; see rotorAnimation.ts). */
  rotorDeploy: number;
  /** Rotor pod tilt 0 = axis vertical (hover), 1 = cruise tilt (about 11° forward). */
  rotorTilt: number;
  /** Rotors turning (8; 7 after one rotor out; 6 after an arm is lost; 0 once braked for the parachute). */
  rotorsOnline: number;
  /** Arms attached (4, or 3 after an arm is lost). */
  armsOnline: number;
  parachute: boolean;
  warnings: string[];
}

export interface LegSummary {
  index: number;
  kind: Leg['kind'];
  label: string;
  startM: number;
  endM: number;
  /** Set if a guideway or air leg was driven on the road after a refusal, abort or diversion. */
  fallbackAtS?: number;
  /** Position where an air leg diverted to land (motor or battery fault). */
  divertAtM?: number;
  cruiseKmhUsed?: number;
}

export interface EnergyTotals {
  batteryDrawnKWh: number;
  batteryRegenKWh: number;
  batteryNetKWh: number;
  waysideGridKWh: number;
  waysideRecoveredKWh: number;
  drivetrainLossKWh: number;
  motorLossKWh: number;
  brakeDissipatedKWh: number;
  levitationKWh: number;
  aeroWorkKWh: number;
  /** Battery energy spent in air mode (lift, transition and cruise). */
  airKWh: number;
  /** Energy put into the battery by the maglev track's induction charging while cruising, kWh. */
  trackChargeKWh: number;
  /** Kinetic energy released during decelerations (upper bound for any regeneration). */
  kineticReleasedKWh: number;
}

export interface SimResult {
  scenarioId: string;
  paramSetVersion: string;
  modelId: ModelId;
  platoonSize: number;
  /** Baseline spacing in the full-speed lane, m (the set headway at cruise speed; about 333 m at 2 s and 600 km/h). */
  headwayM: number;
  seed: number;
  stepSeconds: number;
  records: TelemetryRecord[];
  events: SimEvent[];
  legs: LegSummary[];
  outcome: string;
  finalMode: Mode;
  valid: boolean;
  warnings: string[];
  totalTimeS: number;
  totalDistanceM: number;
  energy: EnergyTotals;
  steps: number;
  invariantViolations: string[];
}
