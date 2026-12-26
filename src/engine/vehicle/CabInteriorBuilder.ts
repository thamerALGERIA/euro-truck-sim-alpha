import * as THREE from 'three';
import { DashboardCanvas } from './DashboardCanvas';

export interface CabInteriorRig {
  root: THREE.Group;
  steeringWheel: THREE.Group;
  wipers: THREE.Group[];
  leftMirrorGlass: THREE.Mesh;
  rightMirrorGlass: THREE.Mesh;
  domeLight: THREE.PointLight;
  dashboard: DashboardCanvas;
  seatedDriverGroup: THREE.Group;
  driverHead: THREE.Mesh;
}

/**
 * Detailed European Left-Hand-Drive (LHD) cab interior cockpit.
 * Remember coordinate convention: +Z = forward, +X = LEFT (driver side), -X = RIGHT.
 */
export function buildCabInterior(): CabInteriorRig {
  const root = new THREE.Group();
  const dashboard = new DashboardCanvas();

  const dashMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.78, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.52, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.15 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.92, metalness: 0 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.95 });

  // Cab floor & rear engine tunnel step
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 2.08), floorMat);
  floor.position.set(0, 1.56, 1.15);
  root.add(floor);

  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 1.95), dashMat);
  tunnel.position.set(0, 1.64, 1.16);
  root.add(tunnel);

  // Sculpted wrap-around European dashboard
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.54, 0.56), dashMat);
  dashBase.position.set(0, 1.98, 1.88);
  root.add(dashBase);

  const dashBinnacle = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.28, 0.26), dashMat);
  dashBinnacle.position.set(0.58, 2.34, 1.84);
  root.add(dashBinnacle);

  // Top visor hood over TFT gauge cluster
  const binnacleHood = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.16), trimMat);
  binnacleHood.position.set(0.58, 2.48, 1.68);
  root.add(binnacleHood);

  // Subtle brushed aluminum dash accent strip
  const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.035, 0.04), trimMat);
  accentStrip.position.set(0, 2.15, 1.59);
  root.add(accentStrip);

  // Live digital TFT instrument screen clearly visible facing driver (-Z)
  const screenMat = new THREE.MeshBasicMaterial({ map: dashboard.texture });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.25), screenMat);
  screen.position.set(0.58, 2.34, 1.69);
  screen.rotation.y = Math.PI;
  screen.rotation.x = 0.08;
  root.add(screen);

  // Center infotainment / GPS unit screen
  const navScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.2),
    new THREE.MeshBasicMaterial({ color: 0x164e63 }),
  );
  navScreen.position.set(-0.08, 2.26, 1.59);
  navScreen.rotation.y = Math.PI;
  root.add(navScreen);

  // Center console with red parking brake air valve & shifter stalk
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.66), dashMat);
  consoleBox.position.set(0.08, 1.86, 1.38);
  root.add(consoleBox);

  const parkValve = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.07, 0.055),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
  );
  parkValve.position.set(0.02, 2.12, 1.44);
  root.add(parkValve);

  const gearKnob = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 }),
  );
  gearKnob.position.set(0.22, 2.16, 1.36);
  root.add(gearKnob);

  // Steering column + animated rotating leather steering wheel (clearly visible in cockpit view!)
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.42, 12), trimMat);
  col.position.set(0.58, 2.19, 1.56);
  col.rotation.x = Math.PI / 2 - 0.56;
  root.add(col);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.58, 2.29, 1.39);
  steeringWheel.rotation.x = -0.52;

  const rimMat = new THREE.MeshStandardMaterial({ color: 0x1f242d, roughness: 0.48, metalness: 0.16 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.025, 12, 28), rimMat);
  steeringWheel.add(rim);

  // Hub & spokes
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.085, 0.05, 16), rimMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.056, 12), accentMat);
  badge.rotation.x = Math.PI / 2;
  steeringWheel.add(badge);

  for (const ang of [-Math.PI / 2, -0.25, Math.PI + 0.25]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.022), trimMat);
    spoke.position.set(Math.cos(ang) * 0.12, Math.sin(ang) * 0.12, 0);
    spoke.rotation.z = ang + Math.PI / 2;
    steeringWheel.add(spoke);
  }
  root.add(steeringWheel);

  // Air-suspended driver & passenger seats
  for (const sx of [0.58, -0.58]) {
    const seat = new THREE.Group();
    seat.position.set(sx, 1.72, 1.02);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.52), trimMat);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.54), fabricMat);
    cushion.position.y = 0.16;
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.13), fabricMat);
    backrest.position.set(0, 0.52, -0.22);
    backrest.rotation.x = -0.1;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.11), fabricMat);
    headrest.position.set(0, 0.96, -0.26);
    seat.add(base, cushion, backrest, headrest);
    root.add(seat);
  }

  // Rear sleeper bunk bed
  const bunk = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.22, 0.68), new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.9 }));
  bunk.position.set(0, 1.88, 0.44);
  root.add(bunk);

  // Overhead tachograph / CB radio shelf
  const overhead = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.18, 0.34), dashMat);
  overhead.position.set(0, 3.24, 1.86);
  root.add(overhead);

  // Soft interior dashboard/cab ambient fill light
  const domeLight = new THREE.PointLight(0xffe6b3, 0.9, 5.5);
  domeLight.position.set(0.3, 3.0, 1.35);
  root.add(domeLight);

  // Sleek windshield wipers parked flat horizontally along the lower windshield cowl!
  const wipers: THREE.Group[] = [];
  const wiperMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 });
  for (const wx of [0.85, -0.18]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 2.31, 2.22);
    // Horizontal arm extending toward right (-X) when parked at rotation.z = 0
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.024, 0.02), wiperMat);
    arm.position.set(-0.23, 0.015, 0);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.02, 0.018), wiperMat);
    blade.position.set(-0.56, 0.025, 0.008);
    pivot.add(arm, blade);
    root.add(pivot);
    wipers.push(pivot);
  }

  // Live side mirror glass planes placed cleanly behind the mirror housings (facing -Z toward driver!)
  const mirrorGlassMatL = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
  const mirrorGlassMatR = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
  const leftMirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), mirrorGlassMatL);
  leftMirrorGlass.position.set(1.48, 2.74, 1.94);
  leftMirrorGlass.rotation.y = Math.PI - 0.16;
  root.add(leftMirrorGlass);

  const rightMirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), mirrorGlassMatR);
  rightMirrorGlass.position.set(-1.48, 2.74, 1.94);
  rightMirrorGlass.rotation.y = Math.PI + 0.16;
  root.add(rightMirrorGlass);

  // Seated driver figure visible from exterior cameras (hidden in cockpit camera)
  const seatedDriverGroup = new THREE.Group();
  seatedDriverGroup.position.set(0.58, 1.96, 1.0);
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.85 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0xd9f99d, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd6a682, roughness: 0.72 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.28), jacketMat);
  torso.position.y = 0.28;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.3), vestMat);
  vest.position.y = 0.24;
  const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 14), skinMat);
  driverHead.position.set(0, 0.72, 0.02);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.15, 0.09, 14), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 }));
  cap.position.set(0, 0.82, 0.03);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.12), new THREE.MeshStandardMaterial({ color: 0x111827 }));
  brim.position.set(0, 0.78, 0.14);

  // Arms reaching forward toward steering wheel
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.44), jacketMat);
  armL.position.set(0.22, 0.36, 0.22);
  armL.rotation.x = 0.15;
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.44), jacketMat);
  armR.position.set(-0.22, 0.36, 0.22);
  armR.rotation.x = 0.15;

  seatedDriverGroup.add(torso, vest, driverHead, cap, brim, armL, armR);
  root.add(seatedDriverGroup);

  return {
    root,
    steeringWheel,
    wipers,
    leftMirrorGlass,
    rightMirrorGlass,
    domeLight,
    dashboard,
    seatedDriverGroup,
    driverHead,
  };
}
