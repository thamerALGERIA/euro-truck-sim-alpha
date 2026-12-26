import { clamp, expDamp, moveToward, radToDeg, wrapAngle } from '../core/math';
import {
  EUROPEAN_TRAILER_SPECS,
  EUROPEAN_TRUCK_SPECS,
  type InputState,
  type TruckSpecs,
  type TrailerSpecs,
  type TruckTelemetry,
} from '../core/types';
import {
  DOCK_BAYS,
  INITIAL_TRUCK_SPAWN,
  STATIC_COLLIDERS,
  WORLD_HALF_SIZE,
  getHeightAt,
  sampleSurface,
} from '../world/WorldLayout';
import { AirBrakeSystem } from './AirBrakes';
import { Drivetrain, IDLE_RPM, REDLINE_RPM } from './Drivetrain';
import { ChassisSuspension } from './Suspension';

const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;

export interface TruckPhysicsCallbacks {
  onShift?: (from: string, to: string) => void;
  onEngineToggle?: (running: boolean) => void;
  onAirRelease?: (strength: number) => void;
  onParkToggle?: (engaged: boolean) => void;
  onTrailerCouple?: (coupled: boolean) => void;
  onBump?: (intensity: number) => void;
  onJackknife?: (active: boolean) => void;
  onDockSuccess?: () => void;
}

/**
 * Core deterministic 120 Hz rigidbody + articulated 5th-wheel trailer physics solver.
 * Decoupled completely from Three.js rendering so it can be unit-tested in Node.js
 * and ported directly to any mobile engine later.
 */
export class TruckPhysics {
  readonly specs: TruckSpecs = EUROPEAN_TRUCK_SPECS;
  readonly trailerSpecs: TrailerSpecs = EUROPEAN_TRAILER_SPECS;
  readonly drivetrain: Drivetrain;
  readonly airBrakes: AirBrakeSystem;
  readonly suspension: ChassisSuspension;

  // Tractor kinematics
  x = INITIAL_TRUCK_SPAWN.x;
  y = 0;
  z = INITIAL_TRUCK_SPAWN.z;
  yaw = INITIAL_TRUCK_SPAWN.yaw; // 0 faces +Z, +yaw turns LEFT
  vx = 0;
  vz = 0;
  yawRate = 0;
  steerAngleRad = 0;
  longitudinalG = 0;
  lateralG = 0;
  speedMs = 0;

  // Trailer kinematics (separate rigidbody!)
  trailerCoupled = true;
  cargoLoaded = true;
  trailerX = 0;
  trailerY = 0;
  trailerZ = 0;
  trailerYaw = 0;
  trailerPitch = 0;
  trailerRoll = 0;
  trailerWheelSpin = 0;
  trailerLandingGear = 0; // 0 retracted (up), 1 deployed (down)
  articulationRad = 0;
  jackknifeWarning = false;
  private prevJackknife = false;
  private dockedAnnounced = false;

  // Cached latest telemetry
  telemetry!: TruckTelemetry;

  private bumpCooldown = 0;
  private wet = false;
  private callbacks: TruckPhysicsCallbacks;

  constructor(callbacks: TruckPhysicsCallbacks = {}) {
    this.callbacks = callbacks;
    this.drivetrain = new Drivetrain(this.specs.fuelCapacityL);
    this.airBrakes = new AirBrakeSystem();
    this.suspension = new ChassisSuspension();

    this.drivetrain.onShift = (from, to) => this.callbacks.onShift?.(from, to);
    this.drivetrain.onEngineToggle = (running) => this.callbacks.onEngineToggle?.(running);
    this.airBrakes.onAirRelease = (strength) => this.callbacks.onAirRelease?.(strength);
    this.airBrakes.onParkToggle = (engaged) => this.callbacks.onParkToggle?.(engaged);

    this.reset(true);
  }

  setWetSurface(wet: boolean): void {
    this.wet = wet;
  }

  setCargoLoaded(loaded: boolean): void {
    this.cargoLoaded = loaded;
  }

  /** Reset truck (and optionally re-couple trailer) back to the depot apron spawn */
  reset(coupled = true): void {
    this.x = INITIAL_TRUCK_SPAWN.x;
    this.z = INITIAL_TRUCK_SPAWN.z;
    this.yaw = INITIAL_TRUCK_SPAWN.yaw;
    this.y = getHeightAt(this.x, this.z);
    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;
    this.steerAngleRad = 0;
    this.speedMs = 0;
    this.longitudinalG = 0;
    this.lateralG = 0;

    this.trailerCoupled = coupled;
    this.trailerYaw = this.yaw;
    this.trailerLandingGear = coupled ? 0 : 1;
    this.syncTrailerFromFifthWheel();

    this.drivetrain.gearIndex = 1;
    this.drivetrain.rpm = this.drivetrain.engineRunning ? IDLE_RPM : 0;
    this.airBrakes.pressureBar = 8.9;
    this.airBrakes.setParkingBrake(true);
    this.airBrakes.retarderStage = 0;
    this.suspension.reset();
    this.dockedAnnounced = false;

    this.telemetry = this.buildTelemetry(
      this.suspension.step(1 / 60, this.x, this.z, this.yaw, this.specs.wheelbaseM, this.specs.trackWidthM, this.specs.wheelRadiusM, 0, 0, 0, 0, this.wet),
      false,
      false,
      0,
      0,
    );
  }

  /** Compute world position of the tractor's 5th-wheel kingpin saddle */
  getFifthWheelPos(): { x: number; z: number } {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    return {
      x: this.x + sinY * this.specs.fifthWheelOffsetZ,
      z: this.z + cosY * this.specs.fifthWheelOffsetZ,
    };
  }

  /** Compute world position of the trailer's kingpin under the front nose */
  getTrailerKingpinPos(): { x: number; z: number } {
    const sinT = Math.sin(this.trailerYaw);
    const cosT = Math.cos(this.trailerYaw);
    // Trailer origin sits at center of trailer body; kingpin is forward toward front nose
    const kpLocalZ = this.trailerSpecs.lengthM * 0.5 - this.trailerSpecs.kingpinOffsetFromFrontM;
    return {
      x: this.trailerX + sinT * kpLocalZ,
      z: this.trailerZ + cosT * kpLocalZ,
    };
  }

  /** Distance & angle check for coupling the trailer */
  getCouplingStatus(): { canCouple: boolean; distM: number; angleDeg: number } {
    const fw = this.getFifthWheelPos();
    const kp = this.getTrailerKingpinPos();
    const distM = Math.hypot(kp.x - fw.x, kp.z - fw.z);
    const angleDeg = Math.abs(radToDeg(wrapAngle(this.yaw - this.trailerYaw)));
    const canCouple = !this.trailerCoupled && distM <= 1.85 && angleDeg <= 55 && Math.abs(this.speedMs) < 3.5;
    return { canCouple, distM, angleDeg };
  }

  /** Couple or uncouple trailer at the 5th wheel */
  toggleCoupling(): boolean {
    if (this.trailerCoupled) {
      if (Math.abs(this.speedMs) > 2.2) return false;
      this.trailerCoupled = false;
      this.callbacks.onTrailerCouple?.(false);
      return true;
    }
    const status = this.getCouplingStatus();
    if (!status.canCouple) return false;
    this.trailerCoupled = true;
    this.syncTrailerFromFifthWheel();
    this.callbacks.onTrailerCouple?.(true);
    return true;
  }

  private syncTrailerFromFifthWheel(): void {
    const fw = this.getFifthWheelPos();
    const sinT = Math.sin(this.trailerYaw);
    const cosT = Math.cos(this.trailerYaw);
    const kpLocalZ = this.trailerSpecs.lengthM * 0.5 - this.trailerSpecs.kingpinOffsetFromFrontM;
    this.trailerX = fw.x - sinT * kpLocalZ;
    this.trailerZ = fw.z - cosT * kpLocalZ;
    this.trailerY = getHeightAt(this.trailerX, this.trailerZ);
  }

  /** Advance physics by a single fixed timestep dt (recommended 1/120 s) */
  step(dt: number, input: InputState): TruckTelemetry {
    if (this.bumpCooldown > 0) this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fwdX = sinY;
    const fwdZ = cosY;
    // Right vector in right-handed Y-up when forward=(sinY,0,cosY) is (-cosY,0,sinY)
    const rightX = -cosY;
    const rightZ = sinY;

    // Decompose current tractor velocity into local forward & lateral speeds
    const prevForwardMs = this.vx * fwdX + this.vz * fwdZ;
    const prevLateralMs = this.vx * rightX + this.vz * rightZ;

    // Smooth steering wheel speed-sensitive response (positive input = steer RIGHT)
    const absSpd = Math.abs(prevForwardMs);
    const speedSteerScale = clamp(1 - (absSpd - 6) * 0.022, 0.34, 1.0);
    const targetSteerRad = clamp(input.steer, -1, 1) * this.specs.maxSteerAngleRad * speedSteerScale;
    const steerRate = absSpd > 8 ? 1.85 : 2.5;
    this.steerAngleRad = moveToward(this.steerAngleRad, targetSteerRad, steerRate * dt);

    // Total mass coupled vs bobtail
    const trailerMass = this.trailerCoupled
      ? this.trailerSpecs.emptyMassKg + (this.cargoLoaded ? this.trailerSpecs.cargoMassKg : 0)
      : 0;
    const totalMass = this.specs.massKg + trailerMass;

    // Sample terrain & suspension
    const susp = this.suspension.step(
      dt,
      this.x,
      this.z,
      this.yaw,
      this.specs.wheelbaseM,
      this.specs.trackWidthM,
      this.specs.wheelRadiusM,
      this.steerAngleRad,
      prevForwardMs,
      this.longitudinalG,
      this.lateralG,
      this.wet,
    );

    if (susp.bumpImpulse > 0.25 && this.bumpCooldown <= 0) {
      this.bumpCooldown = 0.22;
      this.callbacks.onBump?.(susp.bumpImpulse);
    }

    // In auto mode, pressing brake when stopped shifts to R1 and smoothly acts as reverse throttle
    const brakeAsReverse =
      this.drivetrain.transmissionMode === 'auto' &&
      this.drivetrain.gearIndex < 0 &&
      input.throttle < 0.05;

    const useServiceBrake = !brakeAsReverse && input.brake > 0.01;
    const drivetrainDriveForce = this.drivetrain.step(
      dt,
      input.throttle,
      input.brake,
      prevForwardMs,
      this.specs.wheelRadiusM,
      this.airBrakes.parkingBrake,
    );

    // Max service brake force scales realistically with vehicle weight
    const maxServiceForceN = totalMass * GRAVITY * 0.68;
    const brakes = this.airBrakes.step(
      dt,
      input.brake,
      this.drivetrain.engineRunning,
      this.drivetrain.rpm,
      prevForwardMs,
      maxServiceForceN,
      susp.avgGrip,
      useServiceBrake,
    );

    // Longitudinal gravity component along tractor forward axis (using ground surface normal!)
    // Since normal points uphill-opposite, dot(gravity(0,-g,0), slope) = -g * slopeSin
    const frontSample = sampleSurface(this.x + fwdX * 1.9, this.z + fwdZ * 1.9, this.wet);
    const rearSample = sampleSurface(this.x - fwdX * 1.9, this.z - fwdZ * 1.9, this.wet);
    const gradeSin = clamp((frontSample.height - rearSample.height) / 3.8, -0.35, 0.35);
    const gravityForceN = -totalMass * GRAVITY * gradeSin;

    // Aerodynamic drag & rolling resistance
    const aeroDragN =
      -0.5 * AIR_DENSITY * this.specs.dragCoeff * this.specs.frontalAreaM2 * prevForwardMs * absSpd;
    const rrForceN =
      -Math.sign(prevForwardMs) *
      totalMass *
      GRAVITY *
      (this.specs.rollingResistance + susp.avgRollingResistance * 0.5) *
      clamp(absSpd * 3, 0, 1);

    // Clamp drive force by rear tire traction limit (wet asphalt & grass slip!)
    const rearAxleNormalN = (this.specs.massKg * 0.48 + trailerMass * 0.34) * GRAVITY;
    const maxTractionN = rearAxleNormalN * susp.avgGrip * 1.15;
    const clampedDriveN = clamp(drivetrainDriveForce, -maxTractionN, maxTractionN);

    let netLongForce = clampedDriveN + gravityForceN + aeroDragN + rrForceN;

    // Apply brake / retarder / parking forces opposing velocity
    const totalBrakeMag = brakes.serviceForceN + brakes.retarderForceN + brakes.parkForceN;
    let newForwardMs: number;
    if (absSpd < 0.12 && totalBrakeMag > Math.abs(netLongForce)) {
      newForwardMs = 0;
    } else {
      const brakeSign = absSpd > 0.04 ? -Math.sign(prevForwardMs) : 0;
      netLongForce += brakeSign * totalBrakeMag;
      const accel = netLongForce / totalMass;
      newForwardMs = prevForwardMs + accel * dt;
      // Prevent brake from flipping motion direction
      if (absSpd > 0.04 && Math.sign(newForwardMs) !== Math.sign(prevForwardMs) && Math.abs(clampedDriveN) < totalBrakeMag) {
        newForwardMs = 0;
      }
    }

    // Soft European truck speed limiter (~92 km/h = 25.6 m/s)
    newForwardMs = clamp(newForwardMs, -9.5, 27.5);

    // Smooth lateral grip (tire cornering stiffness)
    const latDamp = clamp(susp.avgGrip * 8.5, 2.2, 10.5);
    const newLateralMs = expDamp(prevLateralMs, 0, latDamp, dt);

    // Bicycle-model Ackermann yaw rate (right steer > 0 => negative yawRate in right-handed Y-up)
    const targetYawRate =
      Math.abs(newForwardMs) > 0.05
        ? (-Math.tan(this.steerAngleRad) * newForwardMs) / this.specs.wheelbaseM
        : 0;
    // Heavy truck rotational inertia prevents instant twitchy yaw changes
    const yawInertiaLambda = this.trailerCoupled ? 6.2 : 8.5;
    this.yawRate = expDamp(this.yawRate, targetYawRate, yawInertiaLambda, dt);

    // Subtle jackknife push-out destabilization when braking hard in reverse or extreme cornering
    if (this.trailerCoupled) {
      this.articulationRad = wrapAngle(this.yaw - this.trailerYaw);
      const absArt = Math.abs(this.articulationRad);
      if (newForwardMs < -0.4 && absArt > 0.15) {
        // Reversing naturally amplifies trailer angle unless counter-steered (classic real truck physics!)
        this.yawRate += Math.sign(this.articulationRad) * 0.06 * clamp(absArt, 0, 1);
      }
      if (absArt > this.trailerSpecs.maxArticulationRad) {
        // Physical cab-corner bumper prevents trailer passing through cab
        const sign = Math.sign(this.articulationRad);
        this.trailerYaw = wrapAngle(this.yaw - sign * this.trailerSpecs.maxArticulationRad);
        this.articulationRad = wrapAngle(this.yaw - this.trailerYaw);
      }
    } else {
      this.articulationRad = 0;
    }

    // Update tractor kinematics
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);
    const nSin = Math.sin(this.yaw);
    const nCos = Math.cos(this.yaw);
    const nRightX = -nCos;
    const nRightZ = nSin;

    this.vx = nSin * newForwardMs + nRightX * newLateralMs;
    this.vz = nCos * newForwardMs + nRightZ * newLateralMs;

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // World boundary guard
    const maxBound = WORLD_HALF_SIZE - 45;
    if (Math.abs(this.x) > maxBound) {
      this.x = Math.sign(this.x) * maxBound;
      this.vx *= -0.2;
    }
    if (Math.abs(this.z) > maxBound) {
      this.z = Math.sign(this.z) * maxBound;
      this.vz *= -0.2;
    }

    // Static warehouse collision (simple AABB push-out with cushioned bounce)
    const truckRadius = 2.6;
    for (const box of STATIC_COLLIDERS) {
      const cx = clamp(this.x, box.minX, box.maxX);
      const cz = clamp(this.z, box.minZ, box.maxZ);
      const dx = this.x - cx;
      const dz = this.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < truckRadius) {
        const pushX = d > 0.001 ? dx / d : 1;
        const pushZ = d > 0.001 ? dz / d : 0;
        const pen = truckRadius - d;
        this.x += pushX * pen;
        this.z += pushZ * pen;
        const vn = this.vx * pushX + this.vz * pushZ;
        if (vn < 0) {
          this.vx -= 1.25 * vn * pushX;
          this.vz -= 1.25 * vn * pushZ;
          newForwardMs *= 0.25;
        }
      }
    }

    this.y = susp.rideHeightY;

    // Compute G-forces for cab/chassis pitch & roll + cockpit realism
    const rawLongG = (newForwardMs - prevForwardMs) / (dt * GRAVITY);
    const rawLatG = (newForwardMs * this.yawRate) / GRAVITY;
    this.longitudinalG = expDamp(this.longitudinalG, clamp(rawLongG, -1.2, 1.2), 10, dt);
    this.lateralG = expDamp(this.lateralG, clamp(rawLatG, -1.0, 1.0), 9, dt);
    this.speedMs = newForwardMs;

    // Step articulated trailer rigidbody constraint
    this.stepTrailer(dt, newForwardMs);

    // Jackknife warning threshold
    this.jackknifeWarning =
      this.trailerCoupled && Math.abs(this.articulationRad) > this.trailerSpecs.jackknifeWarnRad;
    if (this.jackknifeWarning !== this.prevJackknife) {
      this.prevJackknife = this.jackknifeWarning;
      this.callbacks.onJackknife?.(this.jackknifeWarning);
    }

    // Check loading dock parking completion toast
    this.checkDockAlignment();

    const reverseLightActive = this.drivetrain.gearIndex < 0 && this.drivetrain.engineRunning;
    this.telemetry = this.buildTelemetry(
      susp,
      useServiceBrake,
      reverseLightActive,
      totalMass,
      trailerMass,
    );
    return this.telemetry;
  }

  private stepTrailer(dt: number, tractorSpeedMs: number): void {
    const targetGear = this.trailerCoupled ? 0 : 1;
    this.trailerLandingGear = moveToward(this.trailerLandingGear, targetGear, 0.9 * dt);

    if (!this.trailerCoupled) {
      // Parked trailer stays grounded on landing gear
      this.trailerY = getHeightAt(this.trailerX, this.trailerZ);
      return;
    }

    const fw = this.getFifthWheelPos();
    const sinT = Math.sin(this.trailerYaw);
    const cosT = Math.cos(this.trailerYaw);
    const kpOffsetZ = this.trailerSpecs.lengthM * 0.5 - this.trailerSpecs.kingpinOffsetFromFrontM;
    const prevRearAxleX = this.trailerX - sinT * (this.trailerSpecs.kingpinToAxleM - kpOffsetZ);
    const prevRearAxleZ = this.trailerZ - cosT * (this.trailerSpecs.kingpinToAxleM - kpOffsetZ);

    // Exact non-holonomic trailer constraint: tandem axle follows vector from axle to kingpin!
    const vecX = fw.x - prevRearAxleX;
    const vecZ = fw.z - prevRearAxleZ;
    const dist = Math.hypot(vecX, vecZ);

    if (dist > 0.001) {
      // Trailer yaw faces from tandem axle toward kingpin
      const desiredYaw = Math.atan2(vecX, vecZ);
      const yawDiff = wrapAngle(desiredYaw - this.trailerYaw);
      // Slight angular damping prevents jitter on stationary reversal steps
      this.trailerYaw = wrapAngle(this.trailerYaw + yawDiff * clamp(dt * 42, 0.25, 1.0));
    }

    // Clamp articulation angle physically against cab rear corners
    const art = wrapAngle(this.yaw - this.trailerYaw);
    if (Math.abs(art) > this.trailerSpecs.maxArticulationRad) {
      this.trailerYaw = wrapAngle(this.yaw - Math.sign(art) * this.trailerSpecs.maxArticulationRad);
    }
    this.articulationRad = wrapAngle(this.yaw - this.trailerYaw);

    this.syncTrailerFromFifthWheel();

    // Sample trailer front/rear ground heights for realistic trailer pitch over hills & bumps
    const nSin = Math.sin(this.trailerYaw);
    const nCos = Math.cos(this.trailerYaw);
    const nRightX = -nCos;
    const nRightZ = nSin;

    const frontH = getHeightAt(this.trailerX + nSin * 4.5, this.trailerZ + nCos * 4.5);
    const rearH = getHeightAt(this.trailerX - nSin * 4.5, this.trailerZ - nCos * 4.5);
    const leftH = getHeightAt(this.trailerX - nRightX * 1.0, this.trailerZ - nRightZ * 1.0);
    const rightH = getHeightAt(this.trailerX + nRightX * 1.0, this.trailerZ + nRightZ * 1.0);

    const targetPitch = -Math.atan2(frontH - rearH, 9.0);
    const targetRoll = Math.atan2(leftH - rightH, 2.0) + clamp(this.lateralG * 0.09, -0.09, 0.09);

    this.trailerPitch = expDamp(this.trailerPitch, targetPitch, 9, dt);
    this.trailerRoll = expDamp(this.trailerRoll, targetRoll, 7, dt);

    // Spin trailer wheels matched to longitudinal velocity projected on trailer axis
    const trailerSpeed = tractorSpeedMs * Math.cos(this.articulationRad);
    this.trailerWheelSpin = (this.trailerWheelSpin + (trailerSpeed / this.trailerSpecs.wheelRadiusM) * dt) % (Math.PI * 200);
  }

  private checkDockAlignment(): void {
    if (!this.trailerCoupled || Math.abs(this.speedMs) > 0.3) return;
    for (const bay of DOCK_BAYS) {
      const dist = Math.hypot(this.trailerX - bay.x, this.trailerZ - bay.z);
      const angErr = Math.abs(radToDeg(wrapAngle(this.trailerYaw - bay.yaw)));
      const aligned = angErr < 18 || Math.abs(angErr - 180) < 18;
      if (dist < 4.0 && aligned) {
        if (!this.dockedAnnounced) {
          this.dockedAnnounced = true;
          this.callbacks.onDockSuccess?.();
        }
        return;
      }
    }
  }

  private buildTelemetry(
    susp: ReturnType<ChassisSuspension['step']>,
    serviceBrakeActive: boolean,
    reverseLightActive: boolean,
    totalMassKg: number,
    _trailerMass: number,
  ): TruckTelemetry {
    const couple = this.getCouplingStatus();
    return {
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pitch: susp.chassisPitch,
      roll: susp.chassisRoll,
      cabPitch: this.suspension.cabPitch,
      cabRoll: this.suspension.cabRoll,
      cabBounceY: this.suspension.cabBounceY,
      speedMs: this.speedMs,
      speedKmh: Math.abs(this.speedMs) * 3.6,
      longitudinalG: this.longitudinalG,
      lateralG: this.lateralG,
      steerAngleRad: this.steerAngleRad,
      slopePercent: susp.slopePercent,
      surface: susp.centerSurface,
      wheels: susp.wheels,
      rearWheelSpin: susp.wheels[2]?.spinAngle ?? 0,

      engineRunning: this.drivetrain.engineRunning,
      rpm: this.drivetrain.rpm,
      idleRpm: IDLE_RPM,
      redlineRpm: REDLINE_RPM,
      torqueNm: this.drivetrain.torqueNm,
      turboBoostBar: this.drivetrain.turboBoostBar,
      gearIndex: this.drivetrain.gearIndex,
      gearLabel: this.drivetrain.getGearLabel(),
      transmissionMode: this.drivetrain.transmissionMode,
      shifting: this.drivetrain.shiftTimer > 0,
      fuelLiters: this.drivetrain.fuelLiters,
      fuelCapacityL: this.drivetrain.fuelCapacityL,
      fuelConsumptionL100km: this.drivetrain.fuelConsumptionL100km,
      coolantTempC: this.drivetrain.coolantTempC,
      odometerKm: this.drivetrain.odometerKm,

      airPressureBar: this.airBrakes.pressureBar,
      lowAirWarning: this.airBrakes.lowAirWarning,
      parkingBrake: this.airBrakes.parkingBrake,
      serviceBrakeActive,
      reverseLightActive,
      retarderStage: this.airBrakes.retarderStage,
      absActive: this.airBrakes.absActive,

      trailerCoupled: this.trailerCoupled,
      trailerX: this.trailerX,
      trailerY: this.trailerY,
      trailerZ: this.trailerZ,
      trailerYaw: this.trailerYaw,
      trailerPitch: this.trailerPitch,
      trailerRoll: this.trailerRoll,
      trailerWheelSpin: this.trailerWheelSpin,
      trailerLandingGear: this.trailerLandingGear,
      articulationRad: this.articulationRad,
      jackknifeWarning: this.jackknifeWarning,
      canCouple: couple.canCouple,
      coupleDistanceM: couple.distM,
      coupleAngleDeg: couple.angleDeg,
      cargoLoaded: this.cargoLoaded,
      totalMassKg,
    };
  }
}
