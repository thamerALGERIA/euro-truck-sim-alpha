export type Language = 'ar' | 'en';
export type ControlMode = 'buttons' | 'wheel' | 'tilt';
export type CameraMode = 'chase' | 'interior' | 'hood' | 'topdown';
export type PlayerMode = 'title' | 'driving' | 'exiting' | 'on_foot' | 'entering';
export type DriverCameraMode = 'third_person' | 'first_person';
export type TransmissionMode = 'auto' | 'manual';
export type SurfaceType = 'asphalt' | 'concrete' | 'gravel' | 'grass' | 'bump';
export type QualityTier = 'low' | 'medium' | 'high';
export type WeatherMode = 'clear' | 'wet';

export interface TruckSpecs {
  massKg: number;              // Empty tractor mass (4x2 European cab-over)
  wheelbaseM: number;          // Front axle to rear drive axle
  trackWidthM: number;         // Left-right tire center distance
  wheelRadiusM: number;        // 315/80 R22.5 heavy truck tire radius
  cgHeightM: number;           // Center of gravity height above ground
  fifthWheelOffsetZ: number;   // Distance forward(+)/back(-) from truck origin (rear axle center is -wheelbase/2)
  maxSteerAngleRad: number;    // ~42 deg inner avg
  dragCoeff: number;           // Aerodynamic drag Cd
  frontalAreaM2: number;       // Cab-over frontal area
  rollingResistance: number;   // Base asphalt rolling resistance
  fuelCapacityL: number;
}

export interface TrailerSpecs {
  emptyMassKg: number;
  cargoMassKg: number;         // Loaded European freight
  lengthM: number;
  widthM: number;
  kingpinToAxleM: number;      // Kingpin to center of tandem axles
  kingpinOffsetFromFrontM: number;
  trackWidthM: number;
  wheelRadiusM: number;
  cgHeightM: number;
  maxArticulationRad: number;  // Physical cab-corner bumper limit
  jackknifeWarnRad: number;    // Cockpit warning threshold
}

export const EUROPEAN_TRUCK_SPECS: TruckSpecs = {
  massKg: 7850,
  wheelbaseM: 3.85,
  trackWidthM: 2.08,
  wheelRadiusM: 0.525,
  cgHeightM: 1.18,
  fifthWheelOffsetZ: -1.35, // Placed ahead of rear axle (-1.925) by ~0.575m for authentic load transfer
  maxSteerAngleRad: 0.72,   // ~41.2 deg
  dragCoeff: 0.62,
  frontalAreaM2: 9.2,
  rollingResistance: 0.0085,
  fuelCapacityL: 800,
};

export const EUROPEAN_TRAILER_SPECS: TrailerSpecs = {
  emptyMassKg: 7200,
  cargoMassKg: 14500,
  lengthM: 13.6,
  widthM: 2.55,
  kingpinToAxleM: 7.75,
  kingpinOffsetFromFrontM: 1.65,
  trackWidthM: 2.08,
  wheelRadiusM: 0.525,
  cgHeightM: 1.62,
  maxArticulationRad: 1.48, // ~85 deg
  jackknifeWarnRad: 1.05,   // ~60 deg
};

export interface InputState {
  throttle: number;       // 0..1
  brake: number;          // 0..1
  steer: number;          // -1 (left) .. +1 (right)
  handbrake: boolean;
  horn: boolean;
  // On-foot driver inputs
  moveX: number;          // -1..1 strafe
  moveZ: number;          // -1..1 forward/back
  sprint: boolean;
}

export interface LightingState {
  headlights: 0 | 1 | 2;  // 0 off, 1 low beam, 2 high beam
  indicatorLeft: boolean;
  indicatorRight: boolean;
  hazard: boolean;
  wipers: boolean;
  interiorLight: boolean;
}

export interface WheelTelemetry {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  compression: number;    // 0..1
  suspensionForce: number;
  slipRatio: number;
  spinAngle: number;
  steerAngle: number;
  groundY: number;
  surface: SurfaceType;
}

export interface TruckTelemetry {
  // Motion
  x: number;
  y: number;
  z: number;
  yaw: number;            // 0 faces +Z, +yaw turns LEFT (right-handed Y-up)
  pitch: number;          // +nose down / -nose up
  roll: number;           // +lean right / -lean left
  cabPitch: number;       // Independent air-suspended cab pitch
  cabRoll: number;        // Independent air-suspended cab roll
  cabBounceY: number;
  speedMs: number;
  speedKmh: number;
  longitudinalG: number;
  lateralG: number;
  steerAngleRad: number;
  slopePercent: number;
  surface: SurfaceType;
  wheels: WheelTelemetry[];
  rearWheelSpin: number;

  // Drivetrain
  engineRunning: boolean;
  rpm: number;
  idleRpm: number;
  redlineRpm: number;
  torqueNm: number;
  turboBoostBar: number;  // 0..2.2 bar
  gearIndex: number;      // -2=R2, -1=R1, 0=N, 1..12=gears
  gearLabel: string;      // "R2","R1","N","1".."12"
  transmissionMode: TransmissionMode;
  shifting: boolean;
  fuelLiters: number;
  fuelCapacityL: number;
  fuelConsumptionL100km: number;
  coolantTempC: number;
  odometerKm: number;

  // Air brakes & retarder
  airPressureBar: number;
  lowAirWarning: boolean;
  parkingBrake: boolean;
  serviceBrakeActive: boolean;
  reverseLightActive: boolean;
  retarderStage: 0 | 1 | 2 | 3;
  absActive: boolean;

  // Trailer & 5th wheel
  trailerCoupled: boolean;
  trailerX: number;
  trailerY: number;
  trailerZ: number;
  trailerYaw: number;
  trailerPitch: number;
  trailerRoll: number;
  trailerWheelSpin: number;
  trailerLandingGear: number; // 0 = retracted (up), 1 = deployed (down)
  articulationRad: number;
  jackknifeWarning: boolean;
  canCouple: boolean;
  coupleDistanceM: number;
  coupleAngleDeg: number;
  cargoLoaded: boolean;
  totalMassKg: number;
}

export interface GameEventMap {
  'gear:shift': { from: string; to: string };
  'engine:start': Record<string, never>;
  'engine:stop': Record<string, never>;
  'brake:release': { strength: number };
  'brake:park': { engaged: boolean };
  'trailer:couple': Record<string, never>;
  'trailer:uncouple': Record<string, never>;
  'suspension:bump': { intensity: number };
  'door:open': Record<string, never>;
  'door:close': Record<string, never>;
  'driver:step': { surface: SurfaceType };
  'toast': { textAr: string; textEn: string };
  'jackknife:warn': { active: boolean };
  'beacon:docked': Record<string, never>;
}

export interface GameSettings {
  language: Language;
  controlMode: ControlMode;
  weather: WeatherMode;
  quality: QualityTier;
  timeOfDay: number;      // 0..24 hours
  autoTimeCycle: boolean;
  muted: boolean;
  cargoLoaded: boolean;
  driverCamera: DriverCameraMode;
}
