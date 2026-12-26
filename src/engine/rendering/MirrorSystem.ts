import * as THREE from 'three';
import type { TruckVisualRig } from '../vehicle/TruckBuilder';

/**
 * Live WebGLRenderTarget side-mirror renderer for authentic cockpit driving & reversing.
 * Uses compact 256×384 render targets updated at 30 Hz (alternate sides each frame)
 * so Android GPUs stay smooth!
 */
export class MirrorSystem {
  private leftTarget: THREE.WebGLRenderTarget;
  private rightTarget: THREE.WebGLRenderTarget;
  private leftCam: THREE.PerspectiveCamera;
  private rightCam: THREE.PerspectiveCamera;
  private frameCounter = 0;

  constructor(truckRig: TruckVisualRig) {
    this.leftTarget = new THREE.WebGLRenderTarget(192, 320, { depthBuffer: true });
    this.rightTarget = new THREE.WebGLRenderTarget(192, 320, { depthBuffer: true });

    this.leftCam = new THREE.PerspectiveCamera(44, 192 / 320, 0.35, 1200);
    this.rightCam = new THREE.PerspectiveCamera(44, 192 / 320, 0.35, 1200);

    // Mount mirror cameras facing REARWARD (-Z) right beside each exterior mirror housing
    this.leftCam.position.set(1.56, 2.74, 1.88);
    this.leftCam.lookAt(1.85, 2.15, -14);
    this.rightCam.position.set(-1.56, 2.74, 1.88);
    this.rightCam.lookAt(-1.85, 2.15, -14);

    truckRig.cabMount.add(this.leftCam, this.rightCam);

    // Assign live textures onto mirror glass with true optical horizontal mirroring
    this.leftTarget.texture.wrapS = THREE.RepeatWrapping;
    this.leftTarget.texture.repeat.x = -1;
    this.leftTarget.texture.offset.x = 1;
    this.rightTarget.texture.wrapS = THREE.RepeatWrapping;
    this.rightTarget.texture.repeat.x = -1;
    this.rightTarget.texture.offset.x = 1;

    const lMat = truckRig.interior.leftMirrorGlass.material as THREE.MeshBasicMaterial;
    lMat.map = this.leftTarget.texture;
    lMat.color.setHex(0xffffff);
    lMat.needsUpdate = true;

    const rMat = truckRig.interior.rightMirrorGlass.material as THREE.MeshBasicMaterial;
    rMat.map = this.rightTarget.texture;
    rMat.color.setHex(0xffffff);
    rMat.needsUpdate = true;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    active: boolean,
    truckRig: TruckVisualRig,
  ): void {
    if (!active) return;

    this.frameCounter++;
    const renderLeft = this.frameCounter % 2 === 0;
    const prevTarget = renderer.getRenderTarget();

    // Temporarily hide mirror glass meshes to prevent feedback artifacts
    truckRig.interior.leftMirrorGlass.visible = false;
    truckRig.interior.rightMirrorGlass.visible = false;

    if (renderLeft) {
      renderer.setRenderTarget(this.leftTarget);
      renderer.render(scene, this.leftCam);
    } else {
      renderer.setRenderTarget(this.rightTarget);
      renderer.render(scene, this.rightCam);
    }

    truckRig.interior.leftMirrorGlass.visible = true;
    truckRig.interior.rightMirrorGlass.visible = true;
    renderer.setRenderTarget(prevTarget);
  }

  dispose(): void {
    this.leftTarget.dispose();
    this.rightTarget.dispose();
  }
}
