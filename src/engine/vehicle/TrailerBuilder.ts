import * as THREE from 'three';
import { EUROPEAN_TRAILER_SPECS, type LightingState, type TruckTelemetry } from '../core/types';
import {
  createTireTreadTexture,
  createTrailerLiveryTexture,
  createTrailerRearTexture,
} from './ProceduralTextures';

export interface TrailerVisualRig {
  root: THREE.Group;
  landingGearLegs: THREE.Group;
  wheels: THREE.Group[];
  brakeMat: THREE.MeshStandardMaterial;
  reverseMat: THREE.MeshStandardMaterial;
  indLeftMat: THREE.MeshStandardMaterial;
  indRightMat: THREE.MeshStandardMaterial;
  markerMat: THREE.MeshStandardMaterial;
  update(t: TruckTelemetry, lights: LightingState, nowMs: number): void;
}

/** 13.6m European Curtain-Sider / Dry-Van semi-trailer with animated landing gear & tandem axles */
export function buildBoxTrailer(): TrailerVisualRig {
  const s = EUROPEAN_TRAILER_SPECS;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const sideTex = createTrailerLiveryTexture();
  const rearTex = createTrailerRearTexture();
  const treadTex = createTireTreadTexture();

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.72, metalness: 0.42 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe5eaf0, roughness: 0.55, metalness: 0.12 });
  const frontMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.46, metalness: 0.25 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.42, metalness: 0.14 });
  const rearMat = new THREE.MeshStandardMaterial({ map: rearTex, roughness: 0.44, metalness: 0.16 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.85 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.9, map: treadTex });

  const brakeMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 0.25 });
  const reverseMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, emissive: 0xffffff, emissiveIntensity: 0 });
  const indLeftMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const indRightMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const markerMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.8 });

  // Main cargo box (sits atop 5th-wheel deck height ~1.36m up to 4.0m total height!)
  const boxH = 2.66;
  const boxY = 1.38 + boxH * 0.5;
  const boxMats = [sideMat, sideMat, roofMat, frameMat, frontMat, rearMat];
  const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(s.widthM, boxH, s.lengthM), boxMats);
  cargoBox.position.y = boxY;
  cargoBox.castShadow = true;
  cargoBox.receiveShadow = true;
  root.add(cargoBox);

  // Underframe steel I-beams
  for (const fx of [-0.62, 0.62]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, s.lengthM - 0.5), frameMat);
    beam.position.set(fx, 1.24, -0.1);
    beam.castShadow = true;
    root.add(beam);
  }

  // European side underrun cyclist protection bars
  for (const sx of [-1.2, 1.2]) {
    for (const ry of [0.56, 0.78]) {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 4.9), chromeMat);
      guard.position.set(sx, ry, 0.2);
      root.add(guard);
    }
    // Amber side marker lamps
    for (const mz of [-5.2, -1.8, 1.6, 4.8]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.14), markerMat);
      lamp.position.set(sx * 1.07, 1.32, mz);
      root.add(lamp);
    }
  }

  // Kingpin steel pin beneath front nose
  const kpLocalZ = s.lengthM * 0.5 - s.kingpinOffsetFromFrontM;
  const kingpin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.24, 14), chromeMat);
  kingpin.position.set(0, 1.18, kpLocalZ);
  root.add(kingpin);

  // Animated landing gear legs (extend down when uncoupled!)
  const landingGearLegs = new THREE.Group();
  landingGearLegs.position.set(0, 1.16, kpLocalZ - 1.85);
  for (const lx of [-0.72, 0.72]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.12, 0.14), frameMat);
    leg.position.set(lx, -0.45, 0);
    leg.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.36), frameMat);
    foot.position.set(lx, -1.02, 0);
    landingGearLegs.add(leg, foot);
  }
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 0.1), frameMat);
  crossbar.position.set(0, -0.18, 0);
  landingGearLegs.add(crossbar);
  root.add(landingGearLegs);

  // Rear tandem axles + wheels
  const wheels: THREE.Group[] = [];
  const axleBaseZ = kpLocalZ - s.kingpinToAxleM;
  const axleOffsetsZ = [axleBaseZ + 0.68, axleBaseZ - 0.68];
  for (const az of axleOffsetsZ) {
    const axleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 10), frameMat);
    axleBar.rotation.z = Math.PI / 2;
    axleBar.position.set(0, s.wheelRadiusM, az);
    root.add(axleBar);

    for (const wx of [-s.trackWidthM * 0.5, s.trackWidthM * 0.5]) {
      const wGrp = new THREE.Group();
      wGrp.position.set(wx, s.wheelRadiusM, az);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelRadiusM, s.wheelRadiusM, 0.38, 22), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      tire.receiveShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(s.wheelRadiusM * 0.56, s.wheelRadiusM * 0.56, 0.4, 16), chromeMat);
      rim.rotation.z = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.43, 10), frameMat);
      hub.rotation.z = Math.PI / 2;
      wGrp.add(tire, rim, hub);
      root.add(wGrp);
      wheels.push(wGrp);
    }
  }

  // Rear bumper & taillight bar
  const underrun = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.18, 0.16), chromeMat);
  underrun.position.set(0, 0.68, -s.lengthM / 2 + 0.04);
  root.add(underrun);
  for (const sx of [-0.92, 0.92]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.05), brakeMat);
    bl.position.set(sx, 0.69, -s.lengthM / 2 - 0.05);
    root.add(bl);
    const rv = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), reverseMat);
    rv.position.set(sx * 0.72, 0.69, -s.lengthM / 2 - 0.05);
    root.add(rv);
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), sx > 0 ? indLeftMat : indRightMat);
    ind.position.set(sx * 1.14, 0.69, -s.lengthM / 2 - 0.05);
    root.add(ind);
  }

  const update = (t: TruckTelemetry, lights: LightingState, nowMs: number): void => {
    root.position.set(t.trailerX, t.trailerY, t.trailerZ);
    root.rotation.set(t.trailerPitch, t.trailerYaw, t.trailerRoll);

    // Retract landing gear smoothly when coupled, drop to touch concrete when parked
    landingGearLegs.position.y = 1.16 + (1 - t.trailerLandingGear) * 0.56;
    landingGearLegs.scale.y = 0.58 + t.trailerLandingGear * 0.42;

    for (const w of wheels) {
      w.rotation.x = t.trailerWheelSpin;
    }

    const blink = Math.floor(nowMs / 380) % 2 === 0;
    const coupled = t.trailerCoupled;
    brakeMat.emissiveIntensity = coupled && (t.serviceBrakeActive || t.parkingBrake) ? 3.4 : coupled && lights.headlights > 0 ? 0.9 : 0.1;
    reverseMat.emissiveIntensity = coupled && t.reverseLightActive ? 2.8 : 0;
    indLeftMat.emissiveIntensity = coupled && (lights.indicatorLeft || lights.hazard) && blink ? 3.0 : 0;
    indRightMat.emissiveIntensity = coupled && (lights.indicatorRight || lights.hazard) && blink ? 3.0 : 0;
    markerMat.emissiveIntensity = coupled && lights.headlights > 0 ? 2.0 : 0.25;
  };

  return { root, landingGearLegs, wheels, brakeMat, reverseMat, indLeftMat, indRightMat, markerMat, update };
}
