import * as THREE from 'three';
import { clamp, expDamp, lerp } from '../core/math';
import type { CameraMode, DriverCameraMode, PlayerMode, TruckTelemetry } from '../core/types';
import type { DriverCharacter } from '../driver/DriverCharacter';
import type { TruckVisualRig } from '../vehicle/TruckBuilder';
import { getHeightAt } from '../world/WorldLayout';

/** Multi-mode camera rig handling Title orbit, Chase, Cockpit, Hood, Top-Down Docking, Door transition & Driver Walk */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'chase';
  driverCam: DriverCameraMode = 'third_person';

  // Touch/mouse orbit offsets
  chaseOrbitYaw = 0;
  chaseOrbitPitch = 0.24;
  chaseDist = 14.5;
  cockpitLookYaw = 0;
  cockpitLookPitch = -0.05;

  private titleAngle = 0.52;
  private smoothPos = new THREE.Vector3();
  private smoothLook = new THREE.Vector3();
  private initialized = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.14, 1250);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  cycleMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'interior', 'hood', 'topdown'];
    const idx = order.indexOf(this.mode);
    this.mode = order[(idx + 1) % order.length];
    if (this.mode === 'interior') {
      this.cockpitLookYaw = 0;
      this.cockpitLookPitch = -0.05;
      this.camera.fov = 68;
    } else if (this.mode === 'topdown') {
      this.camera.fov = 54;
    } else {
      this.camera.fov = 60;
    }
    this.camera.updateProjectionMatrix();
    return this.mode;
  }

  applyLookDelta(dx: number, dy: number, playerMode: PlayerMode, driver: DriverCharacter): void {
    const sens = 0.0052;
    if (playerMode === 'on_foot') {
      driver.yaw -= dx * sens;
      driver.lookPitch = clamp(driver.lookPitch + dy * sens * 0.85, -0.75, 0.65);
    } else if (playerMode === 'driving') {
      if (this.mode === 'interior') {
        this.cockpitLookYaw = clamp(this.cockpitLookYaw - dx * sens, -1.65, 1.65);
        this.cockpitLookPitch = clamp(this.cockpitLookPitch - dy * sens * 0.75, -0.65, 0.5);
      } else {
        this.chaseOrbitYaw -= dx * sens;
        this.chaseOrbitPitch = clamp(this.chaseOrbitPitch + dy * sens * 0.65, 0.06, 0.95);
      }
    }
  }

  update(
    dt: number,
    playerMode: PlayerMode,
    t: TruckTelemetry,
    truckRig: TruckVisualRig,
    driver: DriverCharacter,
    transitionFrac: number,
  ): void {
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();

    if (playerMode === 'title') {
      this.titleAngle += dt * 0.14;
      const dist = t.trailerCoupled ? 16.0 : 10.8;
      const ang = 0.62 + Math.sin(this.titleAngle * 0.5) * 0.22;
      const cx = t.x + Math.sin(t.yaw) * -1.8;
      const cz = t.z + Math.cos(t.yaw) * -1.8;
      targetPos.set(
        cx + Math.sin(ang) * dist,
        t.y + 3.6,
        cz + Math.cos(ang) * dist,
      );
      // Offset look toward +X so hero truck+trailer sit cleanly on the LEFT half clear of the RTL title card
      targetLook.set(cx + 5.2, t.y + 2.0, cz - 1.2);
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(targetPos);
      this.camera.lookAt(targetLook);
      this.smoothPos.copy(targetPos);
      this.smoothLook.copy(targetLook);
      this.initialized = true;
      return;
    }

    if (playerMode === 'driving') {
      if (this.mode === 'interior') {
        // European LHD driver eye position angled to frame windshield, live side mirror, steering wheel & TFT cluster
        truckRig.root.updateMatrixWorld(true);
        const eyeLocal = new THREE.Vector3(0.58, 2.71, 0.88);
        const eyeWorld = eyeLocal.clone();
        truckRig.cabMount.localToWorld(eyeWorld);

        const lookYaw = this.cockpitLookYaw;
        const lookPitch = this.cockpitLookPitch - 0.11;
        const lookLocal = new THREE.Vector3(
          0.58 + Math.sin(lookYaw) * Math.cos(lookPitch) * 14,
          2.71 + Math.sin(lookPitch) * 14,
          0.88 + Math.cos(lookYaw) * Math.cos(lookPitch) * 14,
        );
        const lookWorld = lookLocal.clone();
        truckRig.cabMount.localToWorld(lookWorld);

        this.camera.position.copy(eyeWorld);
        this.camera.lookAt(lookWorld);
        this.smoothPos.copy(eyeWorld);
        this.smoothLook.copy(lookWorld);
        return;
      }

      if (this.mode === 'hood') {
        truckRig.root.updateMatrixWorld(true);
        const hoodEye = new THREE.Vector3(0, 2.25, 2.65);
        const hoodLook = new THREE.Vector3(0, 1.65, 28);
        truckRig.cabMount.localToWorld(hoodEye);
        truckRig.cabMount.localToWorld(hoodLook);
        this.camera.position.copy(hoodEye);
        this.camera.lookAt(hoodLook);
        return;
      }

      if (this.mode === 'topdown') {
        const focusX = t.trailerCoupled ? (t.x + t.trailerX) * 0.5 : t.x;
        const focusZ = t.trailerCoupled ? (t.z + t.trailerZ) * 0.5 : t.z;
        targetPos.set(focusX - Math.sin(t.yaw) * 4.5, Math.max(t.y, t.trailerY) + 27, focusZ - Math.cos(t.yaw) * 4.5);
        targetLook.set(focusX, Math.max(t.y, t.trailerY) + 1.0, focusZ);
      } else {
        // Exterior Chase Camera showing rear trailer doors, lights, side livery & road ahead
        if (Math.abs(t.speedMs) > 2.5) {
          this.chaseOrbitYaw = expDamp(this.chaseOrbitYaw, 0, 0.7, dt);
        }
        const totalYaw = t.yaw + this.chaseOrbitYaw;
        const dist = t.trailerCoupled ? this.chaseDist + 6.4 : this.chaseDist - 1.6;
        const lookAhead = 2.6;
        const camYOffset = t.trailerCoupled ? 2.8 : 2.6;
        targetPos.set(
          t.x - Math.sin(totalYaw) * Math.cos(this.chaseOrbitPitch) * dist,
          t.y + camYOffset + Math.sin(this.chaseOrbitPitch) * dist,
          t.z - Math.cos(totalYaw) * Math.cos(this.chaseOrbitPitch) * dist,
        );
        const groundAtCam = getHeightAt(targetPos.x, targetPos.z);
        if (targetPos.y < groundAtCam + 1.8) targetPos.y = groundAtCam + 1.8;
        targetLook.set(
          t.x + Math.sin(t.yaw) * lookAhead,
          t.y + 2.4,
          t.z + Math.cos(t.yaw) * lookAhead,
        );
      }
    } else if (playerMode === 'exiting' || playerMode === 'entering') {
      // Smooth animated transition between driver cab seat and standing outside the open door
      truckRig.root.updateMatrixWorld(true);
      const seatPos = new THREE.Vector3(0.58, 2.74, 1.06);
      truckRig.cabMount.localToWorld(seatPos);

      const sinY = Math.sin(t.yaw);
      const cosY = Math.cos(t.yaw);
      const outsidePos = new THREE.Vector3(
        t.x + 4.4 * cosY + 0.8 * sinY,
        t.y + 2.15,
        t.z - 4.4 * sinY + 0.8 * cosY,
      );
      const k = playerMode === 'exiting' ? transitionFrac : 1 - transitionFrac;
      targetPos.lerpVectors(seatPos, outsidePos, k);
      targetLook.set(
        lerp(t.x + sinY * 10, t.x + 1.3 * cosY + 1.3 * sinY, k),
        lerp(t.y + 2.4, t.y + 1.9, k),
        lerp(t.z + cosY * 10, t.z - 1.3 * sinY + 1.3 * cosY, k),
      );
      this.camera.position.copy(targetPos);
      this.camera.lookAt(targetLook);
      this.smoothPos.copy(targetPos);
      this.smoothLook.copy(targetLook);
      return;
    } else {
      // On-foot driver walk camera (1st person or 3rd person)
      if (this.driverCam === 'first_person') {
        const eyeY = driver.y + 1.67;
        targetPos.set(driver.x, eyeY, driver.z);
        targetLook.set(
          driver.x + Math.sin(driver.yaw) * Math.cos(driver.lookPitch) * 10,
          eyeY - Math.sin(driver.lookPitch) * 10,
          driver.z + Math.cos(driver.yaw) * Math.cos(driver.lookPitch) * 10,
        );
        this.camera.position.copy(targetPos);
        this.camera.lookAt(targetLook);
        this.smoothPos.copy(targetPos);
        this.smoothLook.copy(targetLook);
        return;
      }
      // 3rd person over-shoulder walk camera
      const backDist = 4.6;
      const pitch = clamp(driver.lookPitch + 0.16, 0.04, 0.65);
      targetPos.set(
        driver.x - Math.sin(driver.yaw) * Math.cos(pitch) * backDist,
        driver.y + 1.55 + Math.sin(pitch) * backDist,
        driver.z - Math.cos(driver.yaw) * Math.cos(pitch) * backDist,
      );
      const groundH = getHeightAt(targetPos.x, targetPos.z);
      if (targetPos.y < groundH + 0.8) targetPos.y = groundH + 0.8;
      targetLook.set(driver.x + Math.sin(driver.yaw) * 1.5, driver.y + 1.48, driver.z + Math.cos(driver.yaw) * 1.5);
    }

    if (!this.initialized) {
      this.smoothPos.copy(targetPos);
      this.smoothLook.copy(targetLook);
      this.initialized = true;
    } else {
      const lam = this.mode === 'topdown' ? 6 : 8.5;
      this.smoothPos.lerp(targetPos, 1 - Math.exp(-lam * dt));
      this.smoothLook.lerp(targetLook, 1 - Math.exp(-(lam + 2) * dt));
    }
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothLook);
  }
}
