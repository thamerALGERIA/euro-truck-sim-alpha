import * as THREE from 'three';
import { EUROPEAN_TRUCK_SPECS, type LightingState, type TruckTelemetry } from '../core/types';
import { buildCabInterior, type CabInteriorRig } from './CabInteriorBuilder';
import { createLicensePlateTexture, createTireTreadTexture } from './ProceduralTextures';

export interface TruckVisualRig {
  root: THREE.Group;           // Chassis transform (world pos, yaw, pitch, roll)
  cabMount: THREE.Group;       // Independent air-suspended European cab
  doorPivot: THREE.Group;      // Left driver door hinge (+X side)
  wheels: Array<{ steerPivot: THREE.Group; spinMesh: THREE.Group }>;
  interior: CabInteriorRig;
  headlightL: THREE.SpotLight;
  headlightR: THREE.SpotLight;
  headlightLensMat: THREE.MeshStandardMaterial;
  drlMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  indLeftMat: THREE.MeshStandardMaterial;
  indRightMat: THREE.MeshStandardMaterial;
  roofMarkerMat: THREE.MeshStandardMaterial;
  update(t: TruckTelemetry, lights: LightingState, doorOpenFrac: number, wiperAngle: number, nowMs: number, showDriverSeated: boolean): void;
}

function createHeavyWheel(
  radius: number,
  width: number,
  treadTex: THREE.CanvasTexture,
  dual: boolean,
): THREE.Group {
  const grp = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.9, map: treadTex });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.28, metalness: 0.82 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.55 });

  const offsets = dual ? [-width * 0.58, width * 0.58] : [0];
  for (const ox of offsets) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.x = ox;
    tire.castShadow = true;
    tire.receiveShadow = true;
    grp.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.57, radius * 0.57, width * 1.03, 18), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.x = ox;
    grp.add(rim);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.24, radius * 0.28, dual ? width * 2.2 : width * 1.12, 12), hubMat);
  hub.rotation.z = Math.PI / 2;
  grp.add(hub);

  // Subtle lug bolts on outer face so wheel rotation is super readable
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, dual ? width * 2.25 : width * 1.12, 6), rimMat);
    nut.rotation.z = Math.PI / 2;
    nut.position.set(0, Math.cos(ang) * radius * 0.4, Math.sin(ang) * radius * 0.4);
    grp.add(nut);
  }

  return grp;
}

/** Build a sculpted European 4x2 Cab-Over tractor (inspired by Scania S / Volvo FH / Actros) */
export function buildEuropeanTruck(): TruckVisualRig {
  const specs = EUROPEAN_TRUCK_SPECS;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  const treadTex = createTireTreadTexture();
  const cabPaint = new THREE.MeshStandardMaterial({
    color: 0x1967ab, // Vivid European metallic sapphire blue
    roughness: 0.28,
    metalness: 0.48,
  });
  const trimDark = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.62, metalness: 0.22 });
  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x2b323d, roughness: 0.68, metalness: 0.32 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.14, metalness: 0.88 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8db2d6,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.34,
  });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.4 });

  // Emissive lighting materials
  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: 0xeef6ff,
    emissive: 0xfff3cc,
    emissiveIntensity: 0.3,
    roughness: 0.15,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff7ed,
    emissiveIntensity: 1.4,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0xef4444,
    emissiveIntensity: 0.25,
  });
  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
  });
  const indLeftMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const indRightMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const roofMarkerMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.8 });

  // --- Chassis Frame Rails & Underbody ---
  for (const fx of [-0.46, 0.46]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 6.2), chassisMat);
    rail.position.set(fx, 0.92, -0.35);
    rail.castShadow = true;
    root.add(rail);
  }
  // Crossmembers
  for (const fz of [-2.85, -1.9, -0.5, 1.35, 2.3]) {
    const xm = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.18), chassisMat);
    xm.position.set(0, 0.9, fz);
    root.add(xm);
  }

  // Catwalk diamond-plate deck behind cab
  const catwalk = new THREE.Mesh(
    new THREE.BoxGeometry(2.08, 0.06, 1.65),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.72 }),
  );
  catwalk.position.set(0, 1.1, -0.52);
  catwalk.receiveShadow = true;
  root.add(catwalk);

  // Chrome aluminum fuel tanks (left & right between axles)
  for (const tx of [-0.95, 0.95]) {
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 1.48), chromeMat);
    tank.position.set(tx, 0.78, -0.5);
    tank.castShadow = true;
    root.add(tank);
    // Mounting straps
    for (const sz of [-0.92, -0.08]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.59, 0.59, 0.07), chassisMat);
      strap.position.set(tx, 0.78, sz);
      root.add(strap);
    }
  }

  // Rear fenders over dual drive tires
  for (const rx of [-1.06, 1.06]) {
    const fenderTop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 1.32), trimDark);
    fenderTop.position.set(rx, 1.16, -specs.wheelbaseM / 2);
    fenderTop.castShadow = true;
    root.add(fenderTop);
    for (const fz of [-specs.wheelbaseM / 2 - 0.64, -specs.wheelbaseM / 2 + 0.64]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.66, 0.06), trimDark);
      flap.position.set(rx, 0.84, fz);
      root.add(flap);
    }
  }

  // 5th-Wheel Coupling Saddle Plate (physical attachment point for trailer!)
  const fifthWheelBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 0.86), chassisMat);
  fifthWheelBase.position.set(0, 1.12, specs.fifthWheelOffsetZ);
  root.add(fifthWheelBase);
  const fifthWheelPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.09, 20), new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.48, metalness: 0.78 }));
  fifthWheelPlate.position.set(0, 1.24, specs.fifthWheelOffsetZ);
  root.add(fifthWheelPlate);
  // Subtle locking jaw recess slot
  const jawSlot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.42), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
  jawSlot.position.set(0, 1.245, specs.fifthWheelOffsetZ - 0.28);
  root.add(jawSlot);

  // Rear taillight bar + license plate
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.22, 0.14), trimDark);
  rearBar.position.set(0, 0.84, -3.28);
  root.add(rearBar);
  for (const sx of [-0.94, 0.94]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.05), brakeLightMat);
    bl.position.set(sx, 0.85, -3.355);
    root.add(bl);
    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), reverseLightMat);
    rev.position.set(sx * 0.74, 0.85, -3.355);
    root.add(rev);
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), sx > 0 ? indLeftMat : indRightMat);
    ind.position.set(sx * 1.12, 0.85, -3.355);
    root.add(ind);
  }

  // --- Independent Air-Suspended Cab Mount ---
  const cabMount = new THREE.Group();
  root.add(cabMount);

  // Lower cab steps & bumper
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.56, 0.34), trimDark);
  bumper.position.set(0, 0.74, 2.26);
  bumper.castShadow = true;
  bumper.receiveShadow = true;
  cabMount.add(bumper);

  // Painted aero bumper cheeks
  const bumperAccent = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.24, 0.32), cabPaint);
  bumperAccent.position.set(0, 1.08, 2.24);
  cabMount.add(bumperAccent);

  // Front license plate
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.14),
    new THREE.MeshBasicMaterial({ map: createLicensePlateTexture('DZ 408-EU') }),
  );
  plate.position.set(0, 0.62, 2.435);
  cabMount.add(plate);

  // Front projector headlights + LED DRLs + turn signals
  for (const sx of [-0.94, 0.94]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.08), headlightLensMat);
    hl.position.set(sx, 0.96, 2.41);
    cabMount.add(hl);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.045, 0.09), drlMat);
    drl.position.set(sx, 0.84, 2.41);
    cabMount.add(drl);
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.18, 0.09), sx > 0 ? indLeftMat : indRightMat);
    ind.position.set(sx * 1.2, 0.96, 2.41);
    cabMount.add(ind);
  }

  // Real directional SpotLights for night driving
  const headlightL = new THREE.SpotLight(0xfff5dc, 0, 115, 0.52, 0.45, 1.3);
  headlightL.position.set(0.92, 1.0, 2.48);
  headlightL.target.position.set(0.6, 0.2, 34);
  cabMount.add(headlightL, headlightL.target);

  const headlightR = new THREE.SpotLight(0xfff5dc, 0, 115, 0.52, 0.45, 1.3);
  headlightR.position.set(-0.92, 1.0, 2.48);
  headlightR.target.position.set(-0.6, 0.2, 34);
  cabMount.add(headlightR, headlightR.target);

  // Main European flat-face cab body shells (leaving open windows & left door opening!)
  // Rear wall
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.02, 0.16), cabPaint);
  rearWall.position.set(0, 2.48, 0.14);
  rearWall.castShadow = true;
  cabMount.add(rearWall);

  // Lower cab body beltline below windows (front & right side solid, left side opens!)
  const frontLower = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.06, 0.22), cabPaint);
  frontLower.position.set(0, 1.72, 2.15);
  frontLower.castShadow = true;
  cabMount.add(frontLower);

  // Bold European V-slat grille
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(1.58, 1.08, 0.09), trimDark);
  grilleRecess.position.set(0, 1.56, 2.25);
  cabMount.add(grilleRecess);
  for (let i = 0; i < 6; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.48 - i * 0.08, 0.055, 0.06), i % 2 === 0 ? chromeMat : trimDark);
    slat.position.set(0, 2.04 - i * 0.18, 2.29);
    cabMount.add(slat);
  }
  const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.06), amberMat);
  emblem.position.set(0, 2.08, 2.31);
  cabMount.add(emblem);

  // Right wall lower + window pillars (-X side)
  const rightLower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 2.06), cabPaint);
  rightLower.position.set(-1.18, 1.88, 1.15);
  rightLower.castShadow = true;
  cabMount.add(rightLower);

  const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.88), glassMat);
  rightGlass.position.set(-1.22, 2.74, 1.44);
  rightGlass.rotation.y = Math.PI / 2;
  cabMount.add(rightGlass);

  const rightRearPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.12, 0.78), cabPaint);
  rightRearPanel.position.set(-1.18, 2.86, 0.48);
  rightRearPanel.castShadow = true;
  cabMount.add(rightRearPanel);

  // Left rear sleeper panel behind door (+X side)
  const leftRearPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.02, 0.8), cabPaint);
  leftRearPanel.position.set(1.18, 2.48, 0.48);
  leftRearPanel.castShadow = true;
  cabMount.add(leftRearPanel);

  // A-pillars framing the wide panoramic windshield
  for (const px of [-1.17, 1.17]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.12, 0.16), cabPaint);
    pillar.position.set(px, 2.78, 2.13);
    pillar.rotation.x = -0.1;
    pillar.castShadow = true;
    cabMount.add(pillar);
  }

  // Panoramic windshield glass
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 0.98), glassMat);
  windshield.position.set(0, 2.77, 2.18);
  windshield.rotation.x = -0.1;
  cabMount.add(windshield);

  // High-roof European sleeper dome + aero fairing
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.48, 2.06), cabPaint);
  roof.position.set(0, 3.48, 1.1);
  roof.castShadow = true;
  cabMount.add(roof);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.24, 1.72), cabPaint);
  roofCap.position.set(0, 3.78, 0.94);
  roofCap.castShadow = true;
  cabMount.add(roofCap);

  // External aero sun visor above windshield
  const visor = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.22, 0.28), trimDark);
  visor.position.set(0, 3.35, 2.24);
  visor.rotation.x = 0.28;
  cabMount.add(visor);

  // Roof chrome lightbar + amber beacon markers + dual air horns
  const lightbar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.9, 10), chromeMat);
  lightbar.rotation.z = Math.PI / 2;
  lightbar.position.set(0, 3.92, 1.56);
  cabMount.add(lightbar);

  for (const mx of [-0.72, -0.24, 0.24, 0.72]) {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.08), roofMarkerMat);
    marker.position.set(mx, 3.94, 1.62);
    cabMount.add(marker);
  }
  for (const hx of [-1.05, 1.05]) {
    const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.025, 0.62, 10), chromeMat);
    horn.rotation.x = Math.PI / 2;
    horn.position.set(hx, 3.76, 1.62);
    cabMount.add(horn);
  }

  // Aero side skirts & cab steps
  for (const sx of [-1.14, 1.14]) {
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.78), chromeMat);
    step1.position.set(sx, 0.62, 1.48);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.78), chromeMat);
    step2.position.set(sx, 0.96, 1.48);
    cabMount.add(step1, step2);
  }

  // Side mirror arm housings (mounted outside A-pillars)
  for (const sx of [-1, 1]) {
    const armTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.06), trimDark);
    armTop.position.set(sx * 1.34, 2.94, 1.99);
    const armBot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.06), trimDark);
    armBot.position.set(sx * 1.34, 2.52, 1.99);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.14), trimDark);
    housing.position.set(sx * 1.48, 2.74, 2.04);
    housing.rotation.y = sx * -0.16;
    housing.castShadow = true;
    cabMount.add(armTop, armBot, housing);
  }

  // Hinged LEFT Driver Door (+X side) — opens when driver exits/enters!
  const doorPivot = new THREE.Group();
  doorPivot.position.set(1.22, 1.5, 2.04); // Hinge near front A-pillar!

  const doorLower = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.9, 1.16), cabPaint);
  doorLower.position.set(0, 0.42, -0.58);
  doorLower.castShadow = true;
  const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 1.16), cabPaint);
  doorFrameTop.position.set(0, 1.72, -0.58);
  const doorFrameRear = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.88, 0.1), cabPaint);
  doorFrameRear.position.set(0, 1.28, -1.11);
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.82), glassMat);
  doorGlass.position.set(0.02, 1.28, -0.54);
  doorGlass.rotation.y = Math.PI / 2;
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.18), trimDark);
  doorHandle.position.set(0.08, 0.65, -0.96);
  const doorStripe = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.08, 1.12), amberMat);
  doorStripe.position.set(0, 0.72, -0.58);

  doorPivot.add(doorLower, doorFrameTop, doorFrameRear, doorGlass, doorHandle, doorStripe);
  cabMount.add(doorPivot);

  // Side exhaust stack behind cab (vertical chrome pipe for classic big-rig presence)
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.75, 12), chromeMat);
  exhaust.position.set(-1.12, 2.42, 0.0);
  exhaust.castShadow = true;
  cabMount.add(exhaust);

  // Rear cab aero wing extenders
  for (const wx of [-1.22, 1.22]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.32, 0.44), cabPaint);
    wing.position.set(wx, 2.42, -0.02);
    cabMount.add(wing);
  }

  // Interior cockpit (mounted inside cabMount so it floats on the air springs!)
  const interior = buildCabInterior();
  cabMount.add(interior.root);

  // --- 4 Wheel Assemblies (2 steered single front + 2 dual rear drive!) ---
  const wheelCoords: Array<{ x: number; z: number; dual: boolean }> = [
    { x: specs.trackWidthM * 0.5, z: specs.wheelbaseM * 0.5, dual: false },   // FL (+X)
    { x: -specs.trackWidthM * 0.5, z: specs.wheelbaseM * 0.5, dual: false },  // FR (-X)
    { x: specs.trackWidthM * 0.47, z: -specs.wheelbaseM * 0.5, dual: true },  // RL (+X)
    { x: -specs.trackWidthM * 0.47, z: -specs.wheelbaseM * 0.5, dual: true }, // RR (-X)
  ];

  const wheels = wheelCoords.map((wc) => {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, specs.wheelRadiusM, wc.z);
    const spinMesh = createHeavyWheel(specs.wheelRadiusM, wc.dual ? 0.28 : 0.34, treadTex, wc.dual);
    steerPivot.add(spinMesh);
    root.add(steerPivot);
    return { steerPivot, spinMesh };
  });

  const update = (
    t: TruckTelemetry,
    lights: LightingState,
    doorOpenFrac: number,
    wiperAngle: number,
    nowMs: number,
    showDriverSeated: boolean,
  ): void => {
    root.position.set(t.x, t.y, t.z);
    root.rotation.set(t.pitch, t.yaw, t.roll);

    // Independent air-suspended European cab motion
    cabMount.position.y = t.cabBounceY;
    cabMount.rotation.set(t.cabPitch, 0, t.cabRoll);

    // Driver door swings outward up to ~74 degrees (negative rotY swings -Z panel outward to +X)
    doorPivot.rotation.y = -doorOpenFrac * 1.28;

    // Update wheel steer, spin, and visual suspension travel
    for (let i = 0; i < 4; i++) {
      const wt = t.wheels[i];
      if (!wt) continue;
      const w = wheels[i];
      // Note: turning right (wt.steerAngle > 0) rotates wheel around Y negatively in right-handed coords
      w.steerPivot.rotation.y = -wt.steerAngle;
      w.spinMesh.rotation.x = wt.spinAngle;
      const travel = (0.45 - wt.compression) * 0.14;
      w.steerPivot.position.y = specs.wheelRadiusM + travel;
    }

    // Steering wheel rotates ±450° matching real truck ratio (~15:1)
    interior.steeringWheel.rotation.z = t.steerAngleRad * 10.5;
    interior.seatedDriverGroup.visible = showDriverSeated;
    interior.domeLight.intensity = lights.interiorLight ? 3.2 : 0.85;

    // Wipers oscillation
    for (const w of interior.wipers) {
      w.rotation.z = wiperAngle;
    }

    // Lights & emissive feedback
    const beam = lights.headlights === 2 ? 220 : lights.headlights === 1 ? 115 : 0;
    const beamDist = lights.headlights === 2 ? 175 : 110;
    headlightL.intensity = beam;
    headlightR.intensity = beam;
    headlightL.distance = beamDist;
    headlightR.distance = beamDist;
    headlightLensMat.emissiveIntensity = lights.headlights === 2 ? 3.5 : lights.headlights === 1 ? 2.0 : 0.2;
    drlMat.emissiveIntensity = t.engineRunning ? 1.5 : 0.1;

    const blink = Math.floor(nowMs / 380) % 2 === 0;
    indLeftMat.emissiveIntensity = (lights.indicatorLeft || lights.hazard) && blink ? 3.2 : 0;
    indRightMat.emissiveIntensity = (lights.indicatorRight || lights.hazard) && blink ? 3.2 : 0;
    brakeLightMat.emissiveIntensity = t.serviceBrakeActive || t.parkingBrake ? 3.4 : lights.headlights > 0 ? 0.9 : 0.12;
    reverseLightMat.emissiveIntensity = t.reverseLightActive ? 2.8 : 0;
    roofMarkerMat.emissiveIntensity = lights.headlights > 0 ? 2.0 : 0.35;

    // Live TFT instrument canvas update
    interior.dashboard.update(t, lights, nowMs);
  };

  return {
    root,
    cabMount,
    doorPivot,
    wheels,
    interior,
    headlightL,
    headlightR,
    headlightLensMat,
    drlMat,
    brakeLightMat,
    reverseLightMat,
    indLeftMat,
    indRightMat,
    roofMarkerMat,
    update,
  };
}
