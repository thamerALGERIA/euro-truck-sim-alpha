import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import type { SurfaceType } from '../core/types';
import { STATIC_COLLIDERS, getHeightAt, getSurfaceAt } from '../world/WorldLayout';

/**
 * Walkable 3D European truck driver character with articulated limbs, walk/sprint cycle,
 * collision push-out, footsteps, and smooth door-step cab entry/exit positions.
 */
export class DriverCharacter {
  readonly root: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private head: THREE.Mesh;

  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  lookPitch = 0;
  walkCycle = 0;
  isMoving = false;
  private stepAccum = 0;

  onFootstep?: (surface: SurfaceType) => void;

  constructor() {
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a884, roughness: 0.72 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1b365d, roughness: 0.85 });
    const vestMat = new THREE.MeshStandardMaterial({ color: 0xcbef43, roughness: 0.58 }); // High-vis logistics vest!
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.28, metalness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.92 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.8 });

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), jacketMat);
    torso.position.y = 1.24;
    torso.castShadow = true;
    this.root.add(torso);

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.445, 0.42, 0.26), vestMat);
    vest.position.y = 1.2;
    this.root.add(vest);
    const reflectBand = new THREE.Mesh(new THREE.BoxGeometry(0.455, 0.055, 0.268), stripeMat);
    reflectBand.position.y = 1.09;
    this.root.add(reflectBand);

    // Head + baseball cap
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 14), skinMat);
    this.head.position.y = 1.69;
    this.head.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.15, 0.09, 14), jacketMat);
    cap.position.set(0, 0.09, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.024, 0.13), jacketMat);
    visor.position.set(0, 0.05, 0.13);
    this.head.add(cap, visor);
    this.root.add(this.head);

    // Articulated arms
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(0.28, 1.44, 0);
    const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.11), jacketMat);
    armMeshL.position.y = -0.22;
    armMeshL.castShadow = true;
    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.09), skinMat);
    handL.position.y = -0.5;
    this.leftArm.add(armMeshL, handL);
    this.root.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(-0.28, 1.44, 0);
    const armMeshR = armMeshL.clone();
    const handR = handL.clone();
    this.rightArm.add(armMeshR, handR);
    this.root.add(this.rightArm);

    // Articulated legs + work boots
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(0.12, 0.94, 0);
    const legMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.82, 0.16), pantsMat);
    legMeshL.position.y = -0.41;
    legMeshL.castShadow = true;
    const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.25), bootMat);
    bootL.position.set(0, -0.87, 0.04);
    this.leftLeg.add(legMeshL, bootL);
    this.root.add(this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(-0.12, 0.94, 0);
    const legMeshR = legMeshL.clone();
    const bootR = bootL.clone();
    this.rightLeg.add(legMeshR, bootR);
    this.root.add(this.rightLeg);

    this.root.visible = false;
  }

  /** Place driver right beside the truck's left (+X) cab door */
  placeAtCabDoor(truckX: number, truckZ: number, truckYaw: number): void {
    const sinY = Math.sin(truckYaw);
    const cosY = Math.cos(truckYaw);
    // Cab left door step in truck local frame: (+2.15, +1.35)
    this.x = truckX + 2.15 * cosY + 1.35 * sinY;
    this.z = truckZ - 2.15 * sinY + 1.35 * cosY;
    this.y = getHeightAt(this.x, this.z);
    // Face outward away from truck (+X direction)
    this.yaw = wrapAngle(truckYaw + Math.PI / 2);
    this.lookPitch = 0;
    this.syncVisual(true);
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  /** Compute distance from driver to truck's left cab door */
  distanceToDoor(truckX: number, truckZ: number, truckYaw: number): number {
    const sinY = Math.sin(truckYaw);
    const cosY = Math.cos(truckYaw);
    const dx = truckX + 1.85 * cosY + 1.35 * sinY - this.x;
    const dz = truckZ - 1.85 * sinY + 1.35 * cosY - this.z;
    return Math.hypot(dx, dz);
  }

  /** Compute distance from driver to tractor's 5th-wheel kingpin area (manual coupling!) */
  distanceToFifthWheel(fwX: number, fwZ: number): number {
    return Math.hypot(fwX - this.x, fwZ - this.z);
  }

  step(
    dt: number,
    moveX: number,
    moveZ: number,
    sprint: boolean,
    truckX: number,
    truckZ: number,
    truckYaw: number,
  ): void {
    const inputLen = Math.hypot(moveX, moveZ);
    const nx = inputLen > 1 ? moveX / inputLen : moveX;
    const nz = inputLen > 1 ? moveZ / inputLen : moveZ;

    const speed = sprint ? 5.6 : 2.9;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const rightX = -cosY;
    const rightZ = sinY;

    // Move relative to driver facing yaw (nz > 0 forward, nx > 0 right)
    const vx = (sinY * nz + rightX * nx) * speed;
    const vz = (cosY * nz + rightZ * nx) * speed;

    this.x += vx * dt;
    this.z += vz * dt;

    // Simple truck footprint collision so driver walks cleanly around the tractor
    const tSin = Math.sin(truckYaw);
    const tCos = Math.cos(truckYaw);
    const relX = this.x - truckX;
    const relZ = this.z - truckZ;
    const localX = relX * tCos - relZ * tSin;
    const localZ = relX * tSin + relZ * tCos;
    const padX = 1.68;
    const padFront = 2.85;
    const padBack = 3.65;
    if (Math.abs(localX) < padX && localZ > -padBack && localZ < padFront) {
      const pushOutX = padX - Math.abs(localX);
      const pushFront = padFront - localZ;
      const pushBack = localZ + padBack;
      let nLX = localX;
      let nLZ = localZ;
      if (pushOutX <= pushFront && pushOutX <= pushBack) {
        nLX = (localX >= 0 ? 1 : -1) * padX;
      } else if (pushFront <= pushBack) {
        nLZ = padFront;
      } else {
        nLZ = -padBack;
      }
      this.x = truckX + nLX * tCos + nLZ * tSin;
      this.z = truckZ - nLX * tSin + nLZ * tCos;
    }

    // Static warehouse collision
    for (const box of STATIC_COLLIDERS) {
      const cx = clamp(this.x, box.minX, box.maxX);
      const cz = clamp(this.z, box.minZ, box.maxZ);
      const dx = this.x - cx;
      const dz = this.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < 0.6) {
        const px = d > 0.001 ? dx / d : 1;
        const pz = d > 0.001 ? dz / d : 0;
        this.x = cx + px * 0.6;
        this.z = cz + pz * 0.6;
      }
    }

    this.y = getHeightAt(this.x, this.z);
    this.isMoving = inputLen > 0.12;

    if (this.isMoving) {
      const cycleSpeed = sprint ? 11.5 : 7.2;
      this.walkCycle += cycleSpeed * dt;
      this.stepAccum += cycleSpeed * dt;
      if (this.stepAccum >= Math.PI) {
        this.stepAccum -= Math.PI;
        this.onFootstep?.(getSurfaceAt(this.x, this.z).surface);
      }
      const swing = Math.sin(this.walkCycle) * (sprint ? 0.65 : 0.44);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.85;
      this.rightArm.rotation.x = swing * 0.85;
    } else {
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.leftArm.rotation.x *= 0.82;
      this.rightArm.rotation.x *= 0.82;
    }

    this.syncVisual(this.root.visible);
  }

  private syncVisual(visible: boolean): void {
    this.root.visible = visible;
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    this.head.rotation.x = clamp(-this.lookPitch, -0.5, 0.5);
  }
}
