import { clamp } from '../core/math';
import type { SurfaceType, WheelTelemetry } from '../core/types';
import { sampleSurface } from '../world/WorldLayout';

// 4-corner chassis spring-damper solver + independent European air-suspended cab mount

export interface SuspensionOutput {
  rideHeightY: number;
  chassisPitch: number;
  chassisRoll: number;
  wheels: WheelTelemetry[];
  avgGrip: number;
  avgRollingResistance: number;
  groundNormalX: number;
  groundNormalY: number;
  groundNormalZ: number;
  slopePercent: number;
  centerSurface: SurfaceType;
  bumpImpulse: number;
}

export class ChassisSuspension {
  private prevCompression: [number, number, number, number] = [0.45, 0.45, 0.45, 0.45];
  private wheelSpin: [number, number, number, number] = [0, 0, 0, 0];

  // Independent cab air-spring oscillator
  cabPitch = 0;
  private cabPitchVel = 0;
  cabRoll = 0;
  private cabRollVel = 0;
  cabBounceY = 0;
  private cabBounceVel = 0;

  // Dynamic chassis attitude from weight transfer
  private dynamicPitch = 0;
  private dynamicPitchVel = 0;
  private dynamicRoll = 0;
  private dynamicRollVel = 0;

  /**
   * Solve ground contact height, slope pitch/roll, dynamic load transfer,
   * bump shock impulses, and independent air-suspended cab oscillation.
   */
  step(
    dt: number,
    x: number,
    z: number,
    yaw: number,
    wheelbaseM: number,
    trackWidthM: number,
    wheelRadiusM: number,
    steerAngleRad: number,
    forwardSpeedMs: number,
    longitudinalG: number,
    lateralG: number,
    wet: boolean,
  ): SuspensionOutput {
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // Right vector in right-handed Y-up when forward=(sinY,0,cosY) is (-cosY,0,sinY)
    const rightX = -cosY;
    const rightZ = sinY;

    const halfWB = wheelbaseM * 0.5;
    const halfTrack = trackWidthM * 0.5;

    const offsets: Array<{ id: 'FL' | 'FR' | 'RL' | 'RR'; lx: number; lz: number; steered: boolean }> = [
      { id: 'FL', lx: halfTrack, lz: halfWB, steered: true },
      { id: 'FR', lx: -halfTrack, lz: halfWB, steered: true },
      { id: 'RL', lx: halfTrack, lz: -halfWB, steered: false },
      { id: 'RR', lx: -halfTrack, lz: -halfWB, steered: false },
    ];

    const wheels: WheelTelemetry[] = [];
    let sumH = 0;
    let sumGrip = 0;
    let sumRR = 0;
    let maxBumpDelta = 0;

    // Spin wheels proportionally to speed
    const dSpin = (forwardSpeedMs / wheelRadiusM) * dt;

    const heights: number[] = [];

    for (let i = 0; i < offsets.length; i++) {
      const o = offsets[i];
      // World position of wheel center (local +X is left = -rightX, -rightZ)
      const wx = x + sinY * o.lz - rightX * o.lx;
      const wz = z + cosY * o.lz - rightZ * o.lx;
      const sample = sampleSurface(wx, wz, wet);

      heights.push(sample.height);
      sumH += sample.height;
      sumGrip += sample.grip;
      sumRR += sample.rollingResistance;

      this.wheelSpin[i] = (this.wheelSpin[i] + dSpin) % (Math.PI * 200);

      // Compute relative bump delta against previous frame's corner height for suspension visual travel
      const avgRef = i < 2 ? sample.height : sample.height;
      void avgRef;

      wheels.push({
        id: o.id,
        compression: 0.45,
        suspensionForce: 20000,
        slipRatio: 0,
        spinAngle: this.wheelSpin[i],
        steerAngle: o.steered ? steerAngleRad : 0,
        groundY: sample.height,
        surface: sample.surface,
      });
    }

    const avgH = sumH / 4;
    // Update corner compression values from deviation around ride plane
    const frontAvg = (heights[0] + heights[1]) * 0.5;
    const rearAvg = (heights[2] + heights[3]) * 0.5;
    const leftAvg = (heights[0] + heights[2]) * 0.5;
    const rightAvg = (heights[1] + heights[3]) * 0.5;

    for (let i = 0; i < 4; i++) {
      const deviation = clamp((heights[i] - avgH) * 1.9, -0.35, 0.35);
      // Braking (longitudinalG < 0) loads front wheels (+compression); accel loads rear
      const transferPitch = i < 2 ? -longitudinalG * 0.22 : longitudinalG * 0.22;
      // Turning right (lateralG < 0) loads left wheels (i=0,2)
      const transferRoll = i % 2 === 0 ? -lateralG * 0.25 : lateralG * 0.25;
      const comp = clamp(0.45 + deviation + transferPitch + transferRoll, 0.05, 0.98);
      const delta = Math.abs(comp - this.prevCompression[i]);
      if (delta > maxBumpDelta) maxBumpDelta = delta;
      this.prevCompression[i] = comp;
      wheels[i].compression = comp;
      wheels[i].suspensionForce = 16000 + comp * 38000;
    }

    // Terrain geometric pitch (+nose down / -nose up) & roll (+left up / -left down)
    const terrainPitch = -Math.atan2(frontAvg - rearAvg, wheelbaseM);
    const terrainRoll = Math.atan2(leftAvg - rightAvg, trackWidthM);

    // Dynamic chassis suspension: braking (g<0) pitches nose down (+rotX), accel squats nose up (-rotX)
    const targetPitch = clamp(-longitudinalG * 0.095, -0.07, 0.07);
    const targetRoll = clamp(lateralG * 0.115, -0.11, 0.11);

    const chassisK = 28;
    const chassisC = 7.2;
    this.dynamicPitchVel += ((targetPitch - this.dynamicPitch) * chassisK - this.dynamicPitchVel * chassisC) * dt;
    this.dynamicPitch += this.dynamicPitchVel * dt;

    this.dynamicRollVel += ((targetRoll - this.dynamicRoll) * chassisK - this.dynamicRollVel * chassisC) * dt;
    this.dynamicRoll += this.dynamicRollVel * dt;

    // Independent air-suspended European cab mount (noticeably softer!)
    const cabTargetPitch = this.dynamicPitch * 0.72 + clamp(-longitudinalG * 0.045, -0.045, 0.045);
    const cabTargetRoll = this.dynamicRoll * 0.65 + clamp(lateralG * 0.055, -0.055, 0.055);
    const cabK = 16;
    const cabC = 4.4;
    this.cabPitchVel += ((cabTargetPitch - this.cabPitch) * cabK - this.cabPitchVel * cabC) * dt;
    this.cabPitch += this.cabPitchVel * dt;

    this.cabRollVel += ((cabTargetRoll - this.cabRoll) * cabK - this.cabRollVel * cabC) * dt;
    this.cabRoll += this.cabRollVel * dt;

    // Bump excitement pushes vertical air-cab bob
    const bumpImpulse = maxBumpDelta > 0.06 && Math.abs(forwardSpeedMs) > 1.2 ? clamp(maxBumpDelta * 4.5, 0, 1) : 0;
    if (bumpImpulse > 0) {
      this.cabBounceVel += bumpImpulse * 0.65 * (Math.random() > 0.25 ? 1 : -1);
    }
    this.cabBounceVel += (-this.cabBounceY * 24 - this.cabBounceVel * 5.2) * dt;
    this.cabBounceY = clamp(this.cabBounceY + this.cabBounceVel * dt, -0.09, 0.09);

    const centerSample = sampleSurface(x, z, wet);
    return {
      rideHeightY: avgH,
      chassisPitch: terrainPitch + this.dynamicPitch,
      chassisRoll: terrainRoll + this.dynamicRoll,
      wheels,
      avgGrip: sumGrip / 4,
      avgRollingResistance: sumRR / 4,
      groundNormalX: centerSample.normalX,
      groundNormalY: centerSample.normalY,
      groundNormalZ: centerSample.normalZ,
      slopePercent: centerSample.slopePercent,
      centerSurface: centerSample.surface,
      bumpImpulse,
    };
  }

  reset(): void {
    this.prevCompression = [0.45, 0.45, 0.45, 0.45];
    this.cabPitch = 0;
    this.cabPitchVel = 0;
    this.cabRoll = 0;
    this.cabRollVel = 0;
    this.cabBounceY = 0;
    this.cabBounceVel = 0;
    this.dynamicPitch = 0;
    this.dynamicPitchVel = 0;
    this.dynamicRoll = 0;
    this.dynamicRollVel = 0;
  }
}
