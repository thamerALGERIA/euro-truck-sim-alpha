import { clamp, smoothstep } from '../core/math';
import type { SurfaceType, Vec2 } from '../core/math-types-shim';

// Single source of truth for the entire proving ground: terrain heights, road surfaces,
// speed bumps, hills, depot bays, cones, street lamps, trees, and spawn positions.

export interface DockBay {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  yaw: number;
}

export interface ConePos {
  x: number;
  z: number;
}

export interface LampPos {
  x: number;
  z: number;
  yaw: number;
}

export interface SurfaceSample {
  height: number;
  surface: SurfaceType;
  grip: number;
  rollingResistance: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  slopePercent: number;
}

export interface SpawnTransform {
  x: number;
  z: number;
  yaw: number;
}

export const WORLD_HALF_SIZE = 720;

// Rounded-rectangle highway loop dimensions
export const LOOP_HALF_WIDTH = 190;     // Centerline straightaways at x = ±190
export const LOOP_STRAIGHT_HALF_Z = 180; // Straight sections run z in [-180, +180]
export const LOOP_CORNER_RADIUS = 190;   // Semicircle radius at z = ±180
export const ROAD_HALF_WIDTH = 8.5;      // 17m wide 4-lane highway + hard shoulders

export const INITIAL_TRUCK_SPAWN: SpawnTransform = {
  x: -102,
  z: -24,
  yaw: 0, // Facing +Z toward depot exit & highway
};

// Depot warehouse + loading bays on the West interior side
export const DEPOT_WAREHOUSE = {
  x: -146,
  z: 36,
  width: 24,
  length: 84,
  height: 11.5,
};

export const DOCK_BAYS: DockBay[] = [
  { id: 'bay-1', x: -124, z: 14, width: 4.5, length: 18, yaw: Math.PI / 2 },
  { id: 'bay-2', x: -124, z: 36, width: 4.5, length: 18, yaw: Math.PI / 2 },
  { id: 'bay-3', x: -124, z: 58, width: 4.5, length: 18, yaw: Math.PI / 2 },
];

export const SLALOM_CONES: ConePos[] = (() => {
  const cones: ConePos[] = [];
  for (let i = 0; i < 8; i++) {
    const z = -98 + i * 24;
    cones.push({ x: 82 + (i % 2 === 0 ? -3.5 : 3.5), z });
  }
  // Perimeter markers around skid pad
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    cones.push({ x: 82 + Math.cos(ang) * 34, z: -20 + Math.sin(ang) * 34 });
  }
  return cones;
})();

/** Distance from point (x, z) to the centerline of the highway loop */
export function distanceToHighwayCenterline(x: number, z: number): number {
  const clampedZ = clamp(z, -LOOP_STRAIGHT_HALF_Z, LOOP_STRAIGHT_HALF_Z);
  if (Math.abs(z) <= LOOP_STRAIGHT_HALF_Z) {
    return Math.abs(Math.abs(x) - LOOP_HALF_WIDTH);
  }
  const distFromArcCenter = Math.hypot(x, z - clampedZ);
  return Math.abs(distFromArcCenter - LOOP_CORNER_RADIUS);
}

/** Check if (x, z) is on the West depot concrete apron */
export function isOnDepotApron(x: number, z: number): boolean {
  return x >= -162 && x <= -58 && z >= -98 && z <= 108;
}

/** Check if (x, z) is on the asphalt connector lanes linking the depot & test zones to the highway */
export function isOnConnectorRoad(x: number, z: number): boolean {
  // Depot south & north connectors to West highway (x=-190)
  if (x >= -199 && x <= -155 && ((z >= -78 && z <= -54) || (z >= 62 && z <= 86))) return true;
  // Cross road south (z=-80) from depot to slalom pad & East highway
  if (z >= -90 && z <= -66 && x >= -185 && x <= 185) return true;
  // Cross road north (z=94) connecting depot, bump gauntlet, and East highway
  if (z >= 82 && z <= 106 && x >= -185 && x <= 185) return true;
  return false;
}

/** Check if (x, z) is on the suspension bump gauntlet lane */
export function isOnBumpLane(x: number, z: number): boolean {
  return x >= -28 && x <= -8 && z >= -75 && z <= 90;
}

/** Check if (x, z) is on the East slalom & skid handling pad */
export function isOnSlalomPad(x: number, z: number): boolean {
  if (x >= 44 && x <= 122 && z >= -112 && z <= 78) return true;
  return Math.hypot(x - 82, z + 20) <= 38;
}

/** Deterministic scenic surrounding mountain ridge outside the proving ground */
function outerMountainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const edge = smoothstep(420, 680, r);
  if (edge <= 0) return 0;
  const n1 = Math.sin(x * 0.009 + 0.5) * Math.cos(z * 0.008 - 0.3);
  const n2 = Math.sin(x * 0.021 - z * 0.017) * 0.45;
  const n3 = Math.cos(x * 0.005 + z * 0.006) * 0.6;
  const ridge = Math.max(0, 0.75 + n1 * 0.5 + n2 * 0.3 + n3 * 0.4);
  return edge * ridge * 68;
}

/** Smooth hill climb on the East straightaway (x ≈ +190, z in [-160, +160]) */
function eastHillHeight(x: number, z: number): number {
  // Smooth bell curve laterally across the East highway corridor
  const lat = 1 - smoothstep(18, 86, Math.abs(x - LOOP_HALF_WIDTH));
  if (lat <= 0) return 0;
  // Long 300m grade with realistic crest (~16m tall, ~9.5% peak grade)
  const lon = Math.exp(-(z * z) / (2 * 76 * 76));
  const secondary = Math.exp(-((z - 125) * (z - 125)) / (2 * 36 * 36)) * 0.28;
  return lat * (lon * 16.5 + secondary * 6.5);
}

/** Rhythmic speed bumps & diagonal articulation moguls in the suspension gauntlet */
function bumpGauntletHeight(x: number, z: number): number {
  if (x < -27.5 || x > -8.5 || z < -62 || z > 78) return 0;
  let h = 0;

  // Section 1: 6 symmetric speed bumps (z = -55 to -15)
  if (z >= -58 && z <= -12) {
    for (let i = 0; i < 6; i++) {
      const bz = -52 + i * 7.5;
      const d = Math.abs(z - bz);
      if (d < 1.4) {
        h = Math.max(h, 0.16 * Math.cos((d / 1.4) * (Math.PI / 2)) ** 2);
      }
    }
  }

  // Section 2: Alternating diagonal moguls (left/right roll test, z = -4 to +38)
  if (z >= -4 && z <= 38) {
    const wave = Math.sin((z + 4) * 0.42);
    const leftSide = smoothstep(-21, -24.5, x) * smoothstep(-27.5, -25.5, x);
    const rightSide = smoothstep(-15, -11.5, x) * smoothstep(-8.5, -10.5, x);
    const fade = smoothstep(-4, 2, z) * smoothstep(38, 32, z);
    h = Math.max(h, fade * (leftSide * Math.max(0, wave) + rightSide * Math.max(0, -wave)) * 0.24);
  }

  // Section 3: High-frequency washboard rumble strips (z = 44 to 72)
  if (z >= 44 && z <= 72) {
    const fade = smoothstep(44, 48, z) * smoothstep(72, 68, z);
    h = Math.max(h, fade * (0.045 + 0.045 * Math.sin((z - 44) * 2.1)));
  }

  return h;
}

/** Exact terrain & road height at world position (x, z) */
export function getHeightAt(x: number, z: number): number {
  const hill = eastHillHeight(x, z);
  const bumps = bumpGauntletHeight(x, z);
  const mountain = outerMountainHeight(x, z);

  // Subtle natural roll in open grass away from flat pads
  let grassRipple = 0;
  const hwDist = distanceToHighwayCenterline(x, z);
  if (
    hwDist > ROAD_HALF_WIDTH + 6 &&
    !isOnDepotApron(x, z) &&
    !isOnSlalomPad(x, z) &&
    !isOnBumpLane(x, z) &&
    !isOnConnectorRoad(x, z)
  ) {
    const f = smoothstep(ROAD_HALF_WIDTH + 6, ROAD_HALF_WIDTH + 32, hwDist);
    grassRipple = f * (Math.sin(x * 0.028) * Math.cos(z * 0.025) * 1.1 + 0.35);
  }

  return hill + bumps + mountain + grassRipple;
}

/** Surface material & base friction coefficient at (x, z) */
export function getSurfaceAt(x: number, z: number, wet = false): {
  surface: SurfaceType;
  grip: number;
  rollingResistance: number;
} {
  const wetMul = wet ? 0.72 : 1.0;

  if (isOnBumpLane(x, z)) {
    const b = bumpGauntletHeight(x, z);
    return {
      surface: b > 0.025 ? 'bump' : 'asphalt',
      grip: (b > 0.025 ? 0.86 : 0.96) * wetMul,
      rollingResistance: b > 0.025 ? 0.026 : 0.009,
    };
  }
  const hwDist = distanceToHighwayCenterline(x, z);
  if (hwDist <= ROAD_HALF_WIDTH) {
    return { surface: 'asphalt', grip: 1.0 * wetMul, rollingResistance: 0.0085 };
  }
  if (hwDist <= ROAD_HALF_WIDTH + 4.2) {
    return { surface: 'gravel', grip: 0.68 * (wet ? 0.85 : 1), rollingResistance: 0.022 };
  }
  if (isOnDepotApron(x, z)) {
    return { surface: 'concrete', grip: 0.95 * wetMul, rollingResistance: 0.0095 };
  }
  if (isOnConnectorRoad(x, z) || isOnSlalomPad(x, z)) {
    return { surface: 'asphalt', grip: 0.98 * wetMul, rollingResistance: 0.0088 };
  }
  return { surface: 'grass', grip: 0.56 * (wet ? 0.8 : 1), rollingResistance: 0.036 };
}

/** Full height + surface + central-difference normal sample for wheel physics */
export function sampleSurface(x: number, z: number, wet = false): SurfaceSample {
  const eps = 0.35;
  const h = getHeightAt(x, z);
  const hx = getHeightAt(x + eps, z) - getHeightAt(x - eps, z);
  const hz = getHeightAt(x, z + eps) - getHeightAt(x, z - eps);
  const nx = -hx;
  const ny = 2 * eps;
  const nz = -hz;
  const len = Math.hypot(nx, ny, nz) || 1;
  const normalX = nx / len;
  const normalY = ny / len;
  const normalZ = nz / len;
  const slopePercent = Math.tan(Math.acos(clamp(normalY, -1, 1))) * 100;
  const mat = getSurfaceAt(x, z, wet);
  return {
    height: h,
    surface: mat.surface,
    grip: mat.grip,
    rollingResistance: mat.rollingResistance,
    normalX,
    normalY,
    normalZ,
    slopePercent,
  };
}

/** Generate street lamp posts lining the highway loop and depot */
export function getLampPositions(): LampPos[] {
  const lamps: LampPos[] = [];
  // Straightaways
  for (let z = -160; z <= 160; z += 40) {
    lamps.push({ x: -LOOP_HALF_WIDTH - 10.2, z, yaw: -Math.PI / 2 });
    lamps.push({ x: LOOP_HALF_WIDTH + 10.2, z, yaw: Math.PI / 2 });
  }
  // Curved ends
  const count = 11;
  for (let i = 1; i < count; i++) {
    const t = (i / count) * Math.PI;
    const nx = Math.cos(t);
    const nz = Math.sin(t);
    // North curve
    lamps.push({
      x: nx * (LOOP_CORNER_RADIUS + 10.2),
      z: LOOP_STRAIGHT_HALF_Z + nz * (LOOP_CORNER_RADIUS + 10.2),
      yaw: Math.atan2(-nx, -nz),
    });
    // South curve
    lamps.push({
      x: nx * (LOOP_CORNER_RADIUS + 10.2),
      z: -LOOP_STRAIGHT_HALF_Z - nz * (LOOP_CORNER_RADIUS + 10.2),
      yaw: Math.atan2(-nx, nz),
    });
  }
  // Depot yard lamps
  lamps.push({ x: -64, z: -48, yaw: Math.PI / 2 });
  lamps.push({ x: -64, z: 24, yaw: Math.PI / 2 });
  lamps.push({ x: -116, z: -64, yaw: 0 });
  return lamps;
}

/** Generate deterministic low-poly trees scattered safely clear of all roads/pads */
export function getTreePositions(): Array<{ x: number; z: number; scale: number; kind: number }> {
  const trees: Array<{ x: number; z: number; scale: number; kind: number }> = [];
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 240; i++) {
    const x = (rand() * 2 - 1) * 440;
    const z = (rand() * 2 - 1) * 480;
    const hwDist = distanceToHighwayCenterline(x, z);
    if (hwDist < ROAD_HALF_WIDTH + 14) continue;
    if (isOnDepotApron(x, z) || isOnSlalomPad(x, z) || isOnBumpLane(x, z) || isOnConnectorRoad(x, z)) continue;
    if (x > -170 && x < -48 && z > -106 && z < 118) continue;
    if (x > 34 && x < 132 && z > -120 && z < 88) continue;
    if (x > -36 && x < 0 && z > -86 && z < 102) continue;
    if (Math.abs(x - LOOP_HALF_WIDTH) < 34 && Math.abs(z) < 170) continue;
    trees.push({
      x,
      z,
      scale: 0.78 + rand() * 0.85,
      kind: Math.floor(rand() * 3),
    });
  }
  return trees;
}

/** Detect current named zone label for HUD context */
export function getZoneKey(x: number, z: number): 'depot' | 'highway' | 'hill' | 'bumps' | 'slalom' {
  if (isOnDepotApron(x, z)) return 'depot';
  if (isOnBumpLane(x, z)) return 'bumps';
  if (isOnSlalomPad(x, z)) return 'slalom';
  if (Math.abs(x - LOOP_HALF_WIDTH) < 28 && Math.abs(z) < 155) return 'hill';
  return 'highway';
}

/** Compute world-space static obstacle AABBs (warehouse building + dock wall) for collisions */
export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const STATIC_COLLIDERS: BoxCollider[] = [
  {
    minX: DEPOT_WAREHOUSE.x - DEPOT_WAREHOUSE.width / 2,
    maxX: DEPOT_WAREHOUSE.x + DEPOT_WAREHOUSE.width / 2,
    minZ: DEPOT_WAREHOUSE.z - DEPOT_WAREHOUSE.length / 2,
    maxZ: DEPOT_WAREHOUSE.z + DEPOT_WAREHOUSE.length / 2,
  },
];

export type HighwaySample = Vec2;
