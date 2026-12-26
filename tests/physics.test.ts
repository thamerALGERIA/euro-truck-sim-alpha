import { describe, expect, it } from 'vitest';
import type { InputState } from '../src/engine/core/types';
import { AirBrakeSystem } from '../src/engine/physics/AirBrakes';
import { Drivetrain, IDLE_RPM, PEAK_TORQUE_NM, evaluateTorqueCurve } from '../src/engine/physics/Drivetrain';
import { TruckPhysics } from '../src/engine/physics/TruckPhysics';
import { getHeightAt, getSurfaceAt } from '../src/engine/world/WorldLayout';

const emptyInput = (): InputState => ({
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: false,
  horn: false,
  moveX: 0,
  moveZ: 0,
  sprint: false,
});

describe('Drivetrain & 12-speed transmission', () => {
  it('produces realistic Euro diesel torque curve plateau around 1100-1400 RPM', () => {
    const idleT = evaluateTorqueCurve(IDLE_RPM);
    const peakT = evaluateTorqueCurve(1200);
    const highT = evaluateTorqueCurve(2150);
    expect(peakT).toBeGreaterThan(PEAK_TORQUE_NM * 0.94);
    expect(peakT).toBeGreaterThan(idleT);
    expect(peakT).toBeGreaterThan(highT);
  });

  it('auto-upshifts cleanly under sustained acceleration across gears', () => {
    const truck = new TruckPhysics();
    truck.airBrakes.setParkingBrake(false);
    const inp = { ...emptyInput(), throttle: 1 };
    const dt = 1 / 120;
    for (let i = 0; i < 120 * 14; i++) {
      truck.step(dt, inp);
    }
    expect(truck.telemetry.speedKmh).toBeGreaterThan(22);
    expect(truck.telemetry.gearIndex).toBeGreaterThanOrEqual(4);
    expect(truck.telemetry.turboBoostBar).toBeGreaterThan(0.5);
    expect(truck.telemetry.fuelLiters).toBeLessThan(truck.telemetry.fuelCapacityL);
  });

  it('manual mode respects explicit gear shifts', () => {
    const dt = new Drivetrain();
    dt.setTransmissionMode('manual');
    expect(dt.shiftTo(5)).toBe(true);
    expect(dt.getGearLabel()).toBe('5');
    expect(dt.shiftUp()).toBe(true);
    expect(dt.getGearLabel()).toBe('6');
    expect(dt.shiftDown()).toBe(true);
    expect(dt.getGearLabel()).toBe('5');
    expect(dt.shiftTo(-1)).toBe(true);
    expect(dt.getGearLabel()).toBe('R1');
  });
});

describe('AirBrakeSystem', () => {
  it('recharges air tank with engine running and bleeds under repeated heavy braking', () => {
    const ab = new AirBrakeSystem();
    ab.setParkingBrake(false);
    ab.pressureBar = 4.5;
    expect(ab.lowAirWarning).toBe(true);

    // Recharge while idling
    for (let i = 0; i < 120 * 10; i++) {
      ab.step(1 / 120, 0, true, 1200, 0, 150000, 1.0, true);
    }
    expect(ab.pressureBar).toBeGreaterThan(6.0);
    expect(ab.lowAirWarning).toBe(false);

    // Drain when braking heavily with engine off
    const before = ab.pressureBar;
    for (let i = 0; i < 120 * 5; i++) {
      ab.step(1 / 120, 1, false, 0, 15, 150000, 1.0, true);
    }
    expect(ab.pressureBar).toBeLessThan(before);
  });
});

describe('TruckPhysics & 5th-Wheel Articulated Trailer', () => {
  it('holds truck stationary when parking brake is engaged', () => {
    const truck = new TruckPhysics();
    const inp = { ...emptyInput(), throttle: 1 };
    for (let i = 0; i < 240; i++) {
      truck.step(1 / 120, inp);
    }
    expect(truck.telemetry.speedKmh).toBeLessThan(0.1);
  });

  it('steers right (negative yaw) and articulates trailer smoothly during cornering', () => {
    const truck = new TruckPhysics();
    truck.airBrakes.setParkingBrake(false);
    const startYaw = truck.yaw;
    for (let i = 0; i < 120 * 4; i++) {
      truck.step(1 / 120, { ...emptyInput(), throttle: 0.9, steer: i >= 240 ? 0.45 : 0 });
    }
    expect(truck.yaw).toBeLessThan(startYaw - 0.15);
    expect(truck.yaw).toBeGreaterThan(-Math.PI);
    expect(Math.abs(truck.articulationRad)).toBeGreaterThan(0.05);
    expect(Math.abs(truck.articulationRad)).toBeLessThan(truck.trailerSpecs.maxArticulationRad + 0.01);
  });

  it('allows uncoupling, pulling away bobtail, and prevents distant coupling', () => {
    const truck = new TruckPhysics();
    expect(truck.trailerCoupled).toBe(true);
    expect(truck.toggleCoupling()).toBe(true);
    expect(truck.trailerCoupled).toBe(false);
    const parkedTrailerZ = truck.trailerZ;

    // Drive tractor forward away from trailer
    truck.airBrakes.setParkingBrake(false);
    for (let i = 0; i < 120 * 4; i++) {
      truck.step(1 / 120, { ...emptyInput(), throttle: 0.8 });
    }
    expect(truck.z).toBeGreaterThan(parkedTrailerZ + 8);
    expect(Math.abs(truck.trailerZ - parkedTrailerZ)).toBeLessThan(0.01);
    expect(truck.telemetry.trailerLandingGear).toBeGreaterThan(0.8);
    expect(truck.telemetry.canCouple).toBe(false);
    expect(truck.toggleCoupling()).toBe(false);
  });

  it('brakes down smoothly with nose dive (+pitch) when applying service brakes', () => {
    const truck = new TruckPhysics();
    truck.airBrakes.setParkingBrake(false);
    for (let i = 0; i < 120 * 5; i++) {
      truck.step(1 / 120, { ...emptyInput(), throttle: 1 });
    }
    const peakSpeed = truck.telemetry.speedKmh;
    expect(peakSpeed).toBeGreaterThan(10);

    let maxPitch = -1;
    for (let i = 0; i < 120 * 3; i++) {
      const t = truck.step(1 / 120, { ...emptyInput(), brake: 1 });
      if (t.pitch > maxPitch) maxPitch = t.pitch;
    }
    expect(truck.telemetry.speedKmh).toBeLessThan(peakSpeed * 0.4);
    expect(maxPitch).toBeGreaterThan(0.015);
  });
});

describe('WorldLayout single-source-of-truth terrain', () => {
  it('models the East hill grade, flat depot apron, and suspension speed bumps', () => {
    const depotH = getHeightAt(-102, -24);
    const hillPeakH = getHeightAt(190, 0);
    expect(Math.abs(depotH)).toBeLessThan(0.2);
    expect(hillPeakH).toBeGreaterThan(12);

    const depotSurf = getSurfaceAt(-102, -24, false);
    const wetRoad = getSurfaceAt(-190, 0, true);
    const dryRoad = getSurfaceAt(-190, 0, false);
    expect(depotSurf.surface).toBe('concrete');
    expect(wetRoad.grip).toBeLessThan(dryRoad.grip);

    // Check speed bump height spike in gauntlet lane
    const bumpTop = getHeightAt(-18, -52);
    const bumpFlat = getHeightAt(-18, -48.25);
    expect(bumpTop - bumpFlat).toBeGreaterThan(0.1);
  });
});
