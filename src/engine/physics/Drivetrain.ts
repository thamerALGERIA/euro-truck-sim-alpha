import { clamp, expDamp } from '../core/math';
import type { TransmissionMode } from '../core/types';

// Realistic European 12.8L Inline-6 Turbo-Diesel (500 hp / 2500 Nm)
// Paired with a 12-speed AMT/Sequential gearbox (R2, R1, N, 1..12)

const FORWARD_RATIOS = [
  11.73, // 1st (Crawler)
  9.21,  // 2nd
  7.09,  // 3rd
  5.57,  // 4th
  4.35,  // 5th
  3.41,  // 6th
  2.70,  // 7th
  2.12,  // 8th
  1.63,  // 9th
  1.28,  // 10th
  1.00,  // 11th (Direct)
  0.78,  // 12th (Overdrive)
];

const REVERSE_RATIOS: Record<number, number> = {
  [-1]: -10.78, // R1
  [-2]: -8.46,  // R2
};

const FINAL_DRIVE = 2.85;
const DRIVETRAIN_EFFICIENCY = 0.89;

export const IDLE_RPM = 600;
export const REDLINE_RPM = 2200;
export const PEAK_TORQUE_NM = 2500;

/** Torque curve (Nm) across engine RPM for a heavy European turbo-diesel */
export function evaluateTorqueCurve(rpm: number): number {
  const r = clamp(rpm, IDLE_RPM - 100, REDLINE_RPM + 100);
  if (r < 900) {
    // Low-end build-up
    const t = (r - 500) / 400;
    return PEAK_TORQUE_NM * (0.58 + 0.34 * clamp(t, 0, 1));
  }
  if (r <= 1450) {
    // Flat peak torque plateau (classic Euro diesel!)
    return PEAK_TORQUE_NM * (0.94 + 0.06 * Math.sin(((r - 900) / 550) * Math.PI));
  }
  if (r <= 1900) {
    // Gentle drop as power stays near 500 hp
    const t = (r - 1450) / 450;
    return PEAK_TORQUE_NM * (0.98 - 0.18 * t);
  }
  // Governor taper toward redline
  const t = (r - 1900) / 300;
  return PEAK_TORQUE_NM * Math.max(0.15, 0.8 - 0.62 * t);
}

export class Drivetrain {
  engineRunning = true;
  rpm = IDLE_RPM;
  torqueNm = 0;
  turboBoostBar = 0;
  gearIndex = 1; // -2=R2, -1=R1, 0=N, 1..12
  transmissionMode: TransmissionMode = 'auto';
  shiftTimer = 0;
  shiftCooldown = 0;
  fuelLiters: number;
  readonly fuelCapacityL: number;
  fuelConsumptionL100km = 0;
  coolantTempC = 86;
  odometerKm = 0;

  onShift?: (fromLabel: string, toLabel: string) => void;
  onEngineToggle?: (running: boolean) => void;

  constructor(fuelCapacityL = 800) {
    this.fuelCapacityL = fuelCapacityL;
    this.fuelLiters = fuelCapacityL * 0.84;
  }

  getGearLabel(index = this.gearIndex): string {
    if (index === 0) return 'N';
    if (index === -1) return 'R1';
    if (index === -2) return 'R2';
    return String(index);
  }

  getGearRatio(index = this.gearIndex): number {
    if (index === 0) return 0;
    if (index < 0) return REVERSE_RATIOS[index] ?? -10.78;
    return FORWARD_RATIOS[clamp(index - 1, 0, FORWARD_RATIOS.length - 1)];
  }

  startEngine(): void {
    if (this.fuelLiters <= 0.1 || this.engineRunning) return;
    this.engineRunning = true;
    this.rpm = IDLE_RPM + 120;
    this.onEngineToggle?.(true);
  }

  stopEngine(): void {
    if (!this.engineRunning) return;
    this.engineRunning = false;
    this.torqueNm = 0;
    this.turboBoostBar = 0;
    this.onEngineToggle?.(false);
  }

  toggleEngine(): void {
    if (this.engineRunning) this.stopEngine();
    else this.startEngine();
  }

  setTransmissionMode(mode: TransmissionMode): void {
    this.transmissionMode = mode;
  }

  shiftTo(target: number): boolean {
    const clamped = clamp(target, -2, 12);
    if (clamped === this.gearIndex) return false;
    const from = this.getGearLabel(this.gearIndex);
    this.gearIndex = clamped;
    this.shiftTimer = 0.24; // Torque cut during AMT shift
    this.shiftCooldown = 0.55;
    this.onShift?.(from, this.getGearLabel(clamped));
    return true;
  }

  shiftUp(): boolean {
    return this.shiftTo(this.gearIndex + 1);
  }

  shiftDown(): boolean {
    return this.shiftTo(this.gearIndex - 1);
  }

  /**
   * Step drivetrain physics.
   * Returns longitudinal drive force (N) delivered to the drive tires.
   */
  step(
    dt: number,
    throttleInput: number,
    brakeInput: number,
    forwardSpeedMs: number,
    wheelRadiusM: number,
    parkingBrake: boolean,
  ): number {
    if (this.shiftTimer > 0) this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.shiftCooldown > 0) this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);

    if (this.fuelLiters <= 0 && this.engineRunning) {
      this.stopEngine();
    }

    const effectiveThrottle = this.engineRunning && !parkingBrake ? clamp(throttleInput, 0, 1) : 0;

    // Automatic transmission logic (D vs R smart switching when stopped)
    if (this.transmissionMode === 'auto' && this.engineRunning && this.shiftCooldown <= 0) {
      const absSpeed = Math.abs(forwardSpeedMs);
      if (absSpeed < 0.7 && brakeInput > 0.35 && throttleInput < 0.05 && !parkingBrake) {
        if (this.gearIndex >= 0) this.shiftTo(-1);
      } else if (absSpeed < 0.9 && throttleInput > 0.15 && this.gearIndex < 0) {
        this.shiftTo(1);
      } else if (this.gearIndex > 0) {
        const upRpm = 1650 + effectiveThrottle * 240;
        const downRpm = 1020 + (effectiveThrottle > 0.75 ? 160 : 0);
        if (this.rpm > upRpm && this.gearIndex < 12 && effectiveThrottle > 0.05) {
          this.shiftTo(this.gearIndex + 1);
        } else if (this.rpm < downRpm && this.gearIndex > 1 && forwardSpeedMs > 0.5) {
          this.shiftTo(this.gearIndex - 1);
        }
      } else if (this.gearIndex === -1 && forwardSpeedMs < -2.4 && brakeInput > 0.35) {
        this.shiftTo(-2);
      } else if (this.gearIndex === -2 && forwardSpeedMs > -1.8) {
        this.shiftTo(-1);
      }
    }

    // Wheel RPM & coupled engine RPM
    const ratio = this.getGearRatio();
    const wheelRpm = (forwardSpeedMs / (2 * Math.PI * wheelRadiusM)) * 60;
    const coupledRpm = wheelRpm * ratio * FINAL_DRIVE;

    if (!this.engineRunning) {
      this.rpm = expDamp(this.rpm, 0, 4, dt);
      this.torqueNm = 0;
      this.turboBoostBar = expDamp(this.turboBoostBar, 0, 4, dt);
      this.fuelConsumptionL100km = 0;
      this.coolantTempC = expDamp(this.coolantTempC, 38, 0.015, dt);
      return 0;
    }

    // Clutch slip near launch or while shifting
    const inGear = this.gearIndex !== 0 && this.shiftTimer <= 0;
    const clutchTarget =
      ratio === 0
        ? IDLE_RPM + throttleInput * 1350
        : Math.max(IDLE_RPM + (effectiveThrottle > 0.05 ? 320 : 0), coupledRpm);
    const rpmLambda = inGear ? 11 : 5;
    this.rpm = clamp(expDamp(this.rpm, clutchTarget, rpmLambda, dt), IDLE_RPM * 0.85, REDLINE_RPM + 80);

    // Governor cuts torque above redline
    const govFactor = this.rpm > REDLINE_RPM ? clamp(1 - (this.rpm - REDLINE_RPM) / 100, 0, 1) : 1;
    const maxCurveTorque = evaluateTorqueCurve(this.rpm);

    // Smooth turbo spool-up lag gives authentic diesel pull
    const loadTarget = inGear ? effectiveThrottle * (0.45 + 0.55 * clamp(this.rpm / 1500, 0, 1)) : 0;
    this.turboBoostBar = expDamp(this.turboBoostBar, loadTarget * 2.15, loadTarget > this.turboBoostBar ? 2.4 : 4.2, dt);

    if (!inGear || this.shiftTimer > 0) {
      this.torqueNm = 0;
    } else {
      // In auto reverse mode, brake pedal smoothly acts as reverse throttle while R gear is engaged
      const driveCmd =
        this.transmissionMode === 'auto' && this.gearIndex < 0
          ? clamp(Math.max(brakeInput, throttleInput > 0.05 ? 0 : 0), 0, 1)
          : effectiveThrottle;

      const turboFactor = 0.72 + (this.turboBoostBar / 2.15) * 0.28;
      this.torqueNm = maxCurveTorque * driveCmd * turboFactor * govFactor;
    }

    // Fuel consumption & thermal model
    const idleBurnLph = 2.6;
    const loadBurnLph = (this.torqueNm / PEAK_TORQUE_NM) * (this.rpm / 1600) * 58;
    const totalBurnLph = idleBurnLph + loadBurnLph;
    this.fuelLiters = Math.max(0, this.fuelLiters - (totalBurnLph / 3600) * dt);

    const absKmh = Math.abs(forwardSpeedMs) * 3.6;
    if (absKmh > 2) {
      const inst = clamp((totalBurnLph / absKmh) * 100, 4, 180);
      this.fuelConsumptionL100km = expDamp(this.fuelConsumptionL100km, inst, 2.5, dt);
    } else {
      this.fuelConsumptionL100km = expDamp(this.fuelConsumptionL100km, 0, 2, dt);
    }

    this.odometerKm += (Math.abs(forwardSpeedMs) * dt) / 1000;

    // Coolant stabilizes around 86–98°C under sustained hill load
    const targetTemp = 85 + (this.torqueNm / PEAK_TORQUE_NM) * 13;
    this.coolantTempC = expDamp(this.coolantTempC, targetTemp, 0.06, dt);

    if (!inGear || ratio === 0) return 0;

    // Engine braking when off-throttle
    if (this.torqueNm <= 5 && Math.abs(coupledRpm) > 950) {
      const dragNm = -0.22 * PEAK_TORQUE_NM * clamp((Math.abs(coupledRpm) - 900) / 1200, 0, 1);
      return (dragNm * ratio * FINAL_DRIVE * DRIVETRAIN_EFFICIENCY) / wheelRadiusM;
    }

    const totalRatio = ratio * FINAL_DRIVE;
    // Note: in reverse ratio is negative; forward drive force should be negative (push toward -Z)
    return (this.torqueNm * totalRatio * DRIVETRAIN_EFFICIENCY) / wheelRadiusM;
  }
}
