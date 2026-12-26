import { clamp } from '../core/math';

// Dual-circuit pneumatic air brake system + 3-stage hydraulic retarder
// Realistic European trucks operate around 8.0–9.5 bar, warn below 5.5 bar,
// and spring-apply emergency brakes if depleted below 3.0 bar.

export class AirBrakeSystem {
  pressureBar = 8.9;
  readonly maxPressureBar = 10.0;
  readonly warnThresholdBar = 5.5;
  parkingBrake = true;
  retarderStage: 0 | 1 | 2 | 3 = 0;
  absActive = false;

  private wasBrakingHard = false;

  onAirRelease?: (strength: number) => void;
  onParkToggle?: (engaged: boolean) => void;

  get lowAirWarning(): boolean {
    return this.pressureBar < this.warnThresholdBar;
  }

  toggleParkingBrake(): boolean {
    this.parkingBrake = !this.parkingBrake;
    this.onParkToggle?.(this.parkingBrake);
    this.onAirRelease?.(this.parkingBrake ? 0.9 : 0.65);
    return this.parkingBrake;
  }

  setParkingBrake(engaged: boolean): void {
    if (this.parkingBrake === engaged) return;
    this.parkingBrake = engaged;
    this.onParkToggle?.(engaged);
    this.onAirRelease?.(0.75);
  }

  cycleRetarder(): 0 | 1 | 2 | 3 {
    this.retarderStage = ((this.retarderStage + 1) % 4) as 0 | 1 | 2 | 3;
    return this.retarderStage;
  }

  /**
   * Updates air tanks and returns total braking force magnitude (N) from service brake,
   * parking spring brake, and hydraulic retarder.
   */
  step(
    dt: number,
    brakeInput: number,
    engineRunning: boolean,
    rpm: number,
    speedMs: number,
    maxServiceForceN: number,
    gripFactor: number,
    useBrakeAsService: boolean,
  ): { serviceForceN: number; retarderForceN: number; parkForceN: number } {
    // Compressor refills tank when engine runs
    if (engineRunning && this.pressureBar < this.maxPressureBar) {
      const chargeRate = 0.08 + clamp(rpm / 1600, 0, 1.4) * 0.24;
      this.pressureBar = Math.min(this.maxPressureBar, this.pressureBar + chargeRate * dt);
    }

    const activeBrake = useBrakeAsService ? clamp(brakeInput, 0, 1) : 0;

    // Air hiss when releasing brake pedal after heavy application
    if (activeBrake > 0.22) {
      this.wasBrakingHard = true;
      // Air bleed proportional to braking effort (noticeable if pumping brakes repeatedly)
      const bleed = 0.14 * activeBrake * dt;
      this.pressureBar = Math.max(2.0, this.pressureBar - bleed);
    } else if (this.wasBrakingHard && activeBrake < 0.08) {
      this.wasBrakingHard = false;
      this.onAirRelease?.(0.5);
    }

    // Available pressure factor for service brakes
    const pressureScale = clamp((this.pressureBar - 1.5) / 5.0, 0.25, 1.0);
    let serviceForceN = activeBrake * maxServiceForceN * pressureScale;

    // ABS pulse modulation on wet/low-grip surfaces under heavy braking
    const absThreshold = maxServiceForceN * gripFactor * 0.88;
    if (serviceForceN > absThreshold && Math.abs(speedMs) > 2.5) {
      this.absActive = true;
      serviceForceN = absThreshold * 0.94;
    } else {
      this.absActive = false;
    }

    // Hydraulic retarder / engine brake (effective at road speed, smooth downhill hold)
    const speedFactor = clamp((Math.abs(speedMs) - 1.5) / 6.0, 0, 1);
    const retarderForceN = this.retarderStage * 22000 * speedFactor;

    // Spring parking brake (also auto-applies when air pressure drops catastrophically < 2.6 bar)
    const emergencySpring = this.pressureBar < 2.6;
    const parkForceN = this.parkingBrake || emergencySpring ? maxServiceForceN * 0.78 : 0;

    return { serviceForceN, retarderForceN, parkForceN };
  }
}
