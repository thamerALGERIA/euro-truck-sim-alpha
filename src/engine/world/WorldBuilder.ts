import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import {
  createAsphaltTexture,
  createConcreteTexture,
  createGrassTexture,
  createHighwayTexture,
  createWarehouseWallTexture,
} from '../vehicle/ProceduralTextures';
import {
  DEPOT_WAREHOUSE,
  DOCK_BAYS,
  LOOP_CORNER_RADIUS,
  LOOP_HALF_WIDTH,
  LOOP_STRAIGHT_HALF_Z,
  ROAD_HALF_WIDTH,
  SLALOM_CONES,
  WORLD_HALF_SIZE,
  getHeightAt,
  getLampPositions,
  getTreePositions,
} from './WorldLayout';

export interface WorldVisualRig {
  group: THREE.Group;
  updateDayNight(timeOfDayHours: number, cameraPos: THREE.Vector3): void;
  setFogWet(wet: boolean): void;
  getSunDirection(): THREE.Vector3;
}

/** Build a smooth ribbon mesh conforming exactly to getHeightAt(x, z) */
function buildHighwayLoopMesh(hwTex: THREE.CanvasTexture): THREE.Mesh {
  const pathPoints: Array<{ x: number; z: number; nx: number; nz: number; s: number }> = [];
  let s = 0;

  const pushPt = (x: number, z: number, nx: number, nz: number): void => {
    if (pathPoints.length > 0) {
      const prev = pathPoints[pathPoints.length - 1];
      s += Math.hypot(x - prev.x, z - prev.z);
    }
    pathPoints.push({ x, z, nx, nz, s });
  };

  // West straight (-X) going +Z
  for (let i = 0; i <= 48; i++) {
    const z = lerp(-LOOP_STRAIGHT_HALF_Z, LOOP_STRAIGHT_HALF_Z, i / 48);
    pushPt(-LOOP_HALF_WIDTH, z, -1, 0);
  }
  // North semicircle going from angle PI -> 0
  for (let i = 1; i <= 48; i++) {
    const a = lerp(Math.PI, 0, i / 48);
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    pushPt(nx * LOOP_CORNER_RADIUS, LOOP_STRAIGHT_HALF_Z + nz * LOOP_CORNER_RADIUS, nx, nz);
  }
  // East straight (+X, hill climb!) going -Z
  for (let i = 1; i <= 84; i++) {
    const z = lerp(LOOP_STRAIGHT_HALF_Z, -LOOP_STRAIGHT_HALF_Z, i / 84);
    pushPt(LOOP_HALF_WIDTH, z, 1, 0);
  }
  // South semicircle going from angle 0 -> -PI
  for (let i = 1; i <= 48; i++) {
    const a = lerp(0, -Math.PI, i / 48);
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    pushPt(nx * LOOP_CORNER_RADIUS, -LOOP_STRAIGHT_HALF_Z + nz * LOOP_CORNER_RADIUS, nx, nz);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = ROAD_HALF_WIDTH;

  for (let i = 0; i < pathPoints.length; i++) {
    const p = pathPoints[i];
    const lx = p.x - p.nx * halfW;
    const lz = p.z - p.nz * halfW;
    const rx = p.x + p.nx * halfW;
    const rz = p.z + p.nz * halfW;
    // Slight +0.06m lift eliminates z-fighting with grass terrain while staying matched to physics
    positions.push(lx, getHeightAt(lx, lz) + 0.08, lz);
    positions.push(rx, getHeightAt(rx, rz) + 0.08, rz);
    const v = p.s / 18;
    uvs.push(0, v);
    uvs.push(1, v);
    if (i < pathPoints.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: hwTex,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/** Build a flat/terrain-conforming rectangular road pad or bump strip */
function buildTerrainConformingRect(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  segX: number,
  segZ: number,
  yOffset: number,
  mat: THREE.Material,
): THREE.Mesh {
  const w = x1 - x0;
  const d = z1 - z0;
  const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + cx;
    const wz = pos.getZ(i) + cz;
    pos.setXYZ(i, wx, getHeightAt(wx, wz) + yOffset, wz);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function makeRoadSignTexture(title: string, subtitle: string, bg = '#1d4ed8'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 76);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 34px monospace';
  ctx.fillText(subtitle, 256, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildWorld(scene: THREE.Scene): WorldVisualRig {
  const group = new THREE.Group();
  scene.add(group);

  // --- Lighting & Atmosphere ---
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.5);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 380;
  const sc = 85;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xaad0ff, 0x5d724c, 1.05);
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xdce8f8, 0.45);
  scene.add(ambientLight);

  const fog = new THREE.FogExp2(0xc8dcf0, 0.0014);
  scene.fog = fog;

  // Gradient sky dome shader (crisp daytime -> golden sunset -> deep starry night!)
  const skyGeo = new THREE.SphereGeometry(980, 28, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2563eb) },
      horizonColor: { value: new THREE.Color(0xcbe1f6) },
      sunDir: { value: new THREE.Vector3(0.5, 0.5, 0.4).normalize() },
      sunColor: { value: new THREE.Color(0xfff4d4) },
      nightMix: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float nightMix;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = pow(max(dir.y, 0.0), 0.58);
        vec3 col = mix(horizonColor, topColor, h);
        float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunAmt, 160.0) * 1.4 * (1.0 - nightMix * 0.8);
        col += sunColor * pow(sunAmt, 12.0) * 0.25 * (1.0 - nightMix * 0.6);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // Stars (fade in at dusk/night)
  const starCount = 700;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08);
    const r = 860;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 2.2, transparent: true, opacity: 0, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // --- Terrain Heightfield ---
  const grassTex = createGrassTexture(44, 44);
  const terrainGeo = new THREE.PlaneGeometry(WORLD_HALF_SIZE * 2, WORLD_HALF_SIZE * 2, 130, 130);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  const tCol = new Float32Array(tPos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const wx = tPos.getX(i);
    const wz = tPos.getZ(i);
    const wy = getHeightAt(wx, wz);
    tPos.setY(i, wy);
    // Tint outer mountains rock/alpine slate while keeping proving ground meadow green
    const rockMix = clamp((wy - 18) / 28, 0, 1);
    tmpColor.setRGB(
      lerp(0.88, 0.56, rockMix),
      lerp(0.95, 0.54, rockMix),
      lerp(0.82, 0.58, rockMix),
    );
    tCol[i * 3] = tmpColor.r;
    tCol[i * 3 + 1] = tmpColor.g;
    tCol[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({ map: grassTex, vertexColors: true, roughness: 0.96, metalness: 0 }),
  );
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // --- Highway Loop (conforms exactly to East hill!) ---
  const hwTex = createHighwayTexture();
  const hwMesh = buildHighwayLoopMesh(hwTex);
  group.add(hwMesh);

  // --- Depot Concrete Apron, Connectors, Bump Gauntlet & Slalom Pad ---
  const concreteMat = new THREE.MeshStandardMaterial({ map: createConcreteTexture(10, 16), roughness: 0.88 });
  const asphaltMat = new THREE.MeshStandardMaterial({ map: createAsphaltTexture(6, 10), roughness: 0.86 });
  const bumpLaneMat = new THREE.MeshStandardMaterial({ map: createAsphaltTexture(2, 14), roughness: 0.84, color: 0xbec5cf });

  // Depot concrete apron
  group.add(buildTerrainConformingRect(-162, -58, -98, 108, 10, 16, 0.05, concreteMat));
  // Cross connectors linking depot, bump lane, slalom pad & highways
  group.add(buildTerrainConformingRect(-199, -155, -78, -54, 4, 2, 0.04, asphaltMat));
  group.add(buildTerrainConformingRect(-199, -155, 62, 86, 4, 2, 0.04, asphaltMat));
  group.add(buildTerrainConformingRect(-185, 185, -90, -66, 26, 2, 0.03, asphaltMat));
  group.add(buildTerrainConformingRect(-185, 185, 82, 106, 26, 2, 0.03, asphaltMat));
  // Suspension Gauntlet (high-density Z vertices so bumps & moguls match physics EXACTLY!)
  group.add(buildTerrainConformingRect(-28, -8, -75, 90, 24, 150, 0.07, bumpLaneMat));
  // Yellow hazard edge stripes on bump lane
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });
  for (const sx of [-27.8, -8.2]) {
    const strip = buildTerrainConformingRect(sx - 0.18, sx + 0.18, -66, 82, 1, 60, 0.09, stripeMat);
    group.add(strip);
  }
  // Slalom / Handling Pad
  group.add(buildTerrainConformingRect(44, 122, -112, 78, 8, 14, 0.04, asphaltMat));

  // --- Logistics Depot Warehouse & Loading Dock Bays ---
  const whMat = new THREE.MeshStandardMaterial({ map: createWarehouseWallTexture(), roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
  const wh = new THREE.Mesh(
    new THREE.BoxGeometry(DEPOT_WAREHOUSE.width, DEPOT_WAREHOUSE.height, DEPOT_WAREHOUSE.length),
    [whMat, whMat, roofMat, roofMat, whMat, whMat],
  );
  wh.position.set(DEPOT_WAREHOUSE.x, DEPOT_WAREHOUSE.height / 2, DEPOT_WAREHOUSE.z);
  wh.castShadow = true;
  wh.receiveShadow = true;
  group.add(wh);

  // Loading bay shutter doors + bumpers + painted bay outlines
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.4 });
  const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const bayBeaconMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.7 });

  for (const bay of DOCK_BAYS) {
    // Shutter door on east wall facing concrete apron
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, 3.6), doorMat);
    shutter.position.set(DEPOT_WAREHOUSE.x + DEPOT_WAREHOUSE.width / 2 + 0.12, 3.2, bay.z);
    group.add(shutter);

    // Dock bumper apron lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.25, 4.4), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    lip.position.set(DEPOT_WAREHOUSE.x + DEPOT_WAREHOUSE.width / 2 + 0.55, 0.62, bay.z);
    group.add(lip);

    // Overhead green dock beacon
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), bayBeaconMat);
    beacon.position.set(DEPOT_WAREHOUSE.x + DEPOT_WAREHOUSE.width / 2 + 0.4, 5.7, bay.z);
    group.add(beacon);

    // Painted bay guide lines extending East onto concrete
    for (const lz of [-2.2, 2.2]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.04, 0.18), yellowLineMat);
      line.position.set(bay.x, 0.08, bay.z + lz);
      group.add(line);
    }
  }

  // Shipping containers decorating the depot yard
  const containerColors = [0xb91c1c, 0x0f766e, 0x1d4ed8, 0xc2410c];
  const containerSpots: Array<[number, number, number]> = [
    [-148, -42, 0],
    [-148, -56, 0],
    [-148, -70, 0],
    [-82, 86, Math.PI / 2],
    [-108, 86, Math.PI / 2],
  ];
  containerSpots.forEach(([cx, cz, cyaw], i) => {
    const cMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.6, 12.1),
      new THREE.MeshStandardMaterial({ color: containerColors[i % containerColors.length], roughness: 0.68 }),
    );
    cMesh.position.set(cx, 1.3 + getHeightAt(cx, cz), cz);
    cMesh.rotation.y = cyaw;
    cMesh.castShadow = true;
    cMesh.receiveShadow = true;
    group.add(cMesh);
  });

  // --- Slalom Traffic Cones ---
  const coneGeo = new THREE.ConeGeometry(0.26, 0.78, 10);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
  const coneBaseMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85 });
  for (const c of SLALOM_CONES) {
    const cy = getHeightAt(c.x, c.z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.56), coneBaseMat);
    base.position.set(c.x, cy + 0.04, c.z);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(c.x, cy + 0.45, c.z);
    cone.castShadow = true;
    group.add(base, cone);
  }

  // --- Highway Direction Sign Gantries ---
  const signConfigs: Array<{ x: number; z: number; yaw: number; title: string; sub: string; bg?: string }> = [
    { x: -102, z: 72, yaw: Math.PI, title: 'HIGHWAY LOOP', sub: '← DEPOT   ·   HILL →', bg: '#1d4ed8' },
    { x: -18, z: -69, yaw: Math.PI, title: 'SUSPENSION TEST', sub: 'BUMPS · MOGULS · 20 KM/H', bg: '#d97706' },
    { x: 190, z: -145, yaw: 0, title: 'HILL GRADE 9.5%', sub: 'USE LOW GEAR / RETARDER', bg: '#b91c1c' },
    { x: 82, z: -108, yaw: 0, title: 'HANDLING PAD', sub: 'SLALOM & JACKKNIFE TEST', bg: '#047857' },
  ];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.72 });
  for (const scfg of signConfigs) {
    const sy = getHeightAt(scfg.x, scfg.z);
    for (const px of [-3.2, 3.2]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 6.2, 8), poleMat);
      pole.position.set(scfg.x + Math.cos(scfg.yaw) * px, sy + 3.1, scfg.z - Math.sin(scfg.yaw) * px);
      group.add(pole);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 2.3, 0.18),
      new THREE.MeshBasicMaterial({ map: makeRoadSignTexture(scfg.title, scfg.sub, scfg.bg) }),
    );
    board.position.set(scfg.x, sy + 5.4, scfg.z);
    board.rotation.y = scfg.yaw;
    group.add(board);
  }

  // --- Street Lamps (automatically glow at dusk & night!) ---
  const lampPositions = getLampPositions();
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xffd180,
    emissiveIntensity: 0.1,
    roughness: 0.3,
  });
  const lampLights: THREE.PointLight[] = [];

  for (let i = 0; i < lampPositions.length; i++) {
    const lp = lampPositions[i];
    const ly = getHeightAt(lp.x, lp.z);
    const grp = new THREE.Group();
    grp.position.set(lp.x, ly, lp.z);
    grp.rotation.y = lp.yaw;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 9.2, 6), poleMat);
    post.position.y = 4.6;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.6), poleMat);
    arm.position.set(0, 9.2, 1.2);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.85), lampBulbMat);
    bulb.position.set(0, 9.08, 2.3);
    grp.add(post, arm, bulb);
    group.add(grp);

    // Add real point light pools to depot & select lamps (keeping mobile draw/light budget lean!)
    if (i % 5 === 0 || i >= lampPositions.length - 3) {
      const pl = new THREE.PointLight(0xffcf87, 0, 42, 1.5);
      pl.position.set(lp.x + Math.sin(lp.yaw) * 2.3, ly + 8.6, lp.z + Math.cos(lp.yaw) * 2.3);
      group.add(pl);
      lampLights.push(pl);
    }
  }

  // --- Instanced Stylized Pine / Cypress Trees (super fast on mobile GPU!) ---
  const trees = getTreePositions();
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.8, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3a29, roughness: 0.95 });
  const canopyGeo = new THREE.ConeGeometry(2.3, 6.8, 7);
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2f5a33, roughness: 0.9 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, canopyMat, trees.length);
  const dummy = new THREE.Object3D();
  trees.forEach((tr, i) => {
    const ty = getHeightAt(tr.x, tr.z);
    dummy.position.set(tr.x, ty + 1.4 * tr.scale, tr.z);
    dummy.scale.set(tr.scale, tr.scale, tr.scale);
    dummy.rotation.y = i * 1.1;
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tr.x, ty + 5.2 * tr.scale, tr.z);
    dummy.scale.set(tr.scale * (0.9 + (tr.kind === 1 ? -0.2 : 0.15)), tr.scale * (tr.kind === 1 ? 1.35 : 1.0), tr.scale);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(i, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst, canopyInst);

  // --- Day / Night State Updater ---
  const sunDir = new THREE.Vector3(0.5, 0.6, 0.4).normalize();

  const updateDayNight = (timeOfDayHours: number, cameraPos: THREE.Vector3): void => {
    const h = ((timeOfDayHours % 24) + 24) % 24;
    // Sunrise ~6:00, Noon ~12:00, Sunset ~18:30
    const sunAngle = ((h - 6) / 12.5) * Math.PI;
    const elev = Math.sin(sunAngle);
    const az = Math.cos(sunAngle);
    sunDir.set(az * 0.78, Math.max(elev, -0.35), 0.55).normalize();

    const dayFactor = clamp((elev + 0.08) / 0.38, 0, 1);
    const duskFactor = clamp(1 - Math.abs(elev - 0.05) / 0.25, 0, 1);
    const nightMix = 1 - dayFactor;

    // Follow camera with directional shadow frustum so shadows stay razor sharp everywhere on the loop!
    const focusX = Math.round(cameraPos.x / 2) * 2;
    const focusZ = Math.round(cameraPos.z / 2) * 2;
    sunLight.position.set(focusX + sunDir.x * 130, sunDir.y * 130 + 22, focusZ + sunDir.z * 130);
    sunLight.target.position.set(focusX, 0, focusZ);
    sunLight.intensity = lerp(0.18, 2.85, dayFactor);
    sunLight.color.setHex(0xfff1d6).lerp(new THREE.Color(0xff944d), duskFactor * 0.68).lerp(new THREE.Color(0x6b8cc2), nightMix);

    hemiLight.intensity = lerp(0.28, 1.05, dayFactor);
    hemiLight.color.setHex(0xa8d4ff).lerp(new THREE.Color(0xfdba74), duskFactor * 0.5).lerp(new THREE.Color(0x283e66), nightMix);
    hemiLight.groundColor.setHex(0x526b42).lerp(new THREE.Color(0x0c1320), nightMix * 0.85);

    ambientLight.intensity = lerp(0.14, 0.45, dayFactor);
    ambientLight.color.setHex(0xdce8f8).lerp(new THREE.Color(0x2a4068), nightMix * 0.72);
    if (group.parent) {
      (group.parent as THREE.Scene).environmentIntensity = lerp(0.16, 0.65, dayFactor);
    }

    const topCol = new THREE.Color(0x1d4ed8).lerp(new THREE.Color(0x312e81), duskFactor * 0.5).lerp(new THREE.Color(0x040914), nightMix);
    const horCol = new THREE.Color(0xc5def5).lerp(new THREE.Color(0xf97316), duskFactor * 0.62).lerp(new THREE.Color(0x0d1729), nightMix);
    skyMat.uniforms.topColor.value.copy(topCol);
    skyMat.uniforms.horizonColor.value.copy(horCol);
    skyMat.uniforms.sunDir.value.copy(sunDir);
    skyMat.uniforms.nightMix.value = nightMix;

    fog.color.copy(horCol);
    starMat.opacity = clamp((nightMix - 0.3) / 0.45, 0, 0.95);

    // Automatically illuminate street lamps at dusk & night
    const lampOn = clamp((nightMix - 0.2) / 0.4, 0, 1);
    lampBulbMat.emissiveIntensity = 0.15 + lampOn * 4.2;
    for (const pl of lampLights) {
      pl.intensity = lampOn * 65;
    }
  };

  const setFogWet = (wet: boolean): void => {
    fog.density = wet ? 0.0028 : 0.0014;
  };

  return {
    group,
    updateDayNight,
    setFogWet,
    getSunDirection: () => sunDir,
  };
}
