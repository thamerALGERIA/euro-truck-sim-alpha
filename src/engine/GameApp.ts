import * as THREE from 'three';
import { SoundEngine } from './audio/SoundEngine';
import { AndroidBridge } from './bridge/AndroidBridge';
import { STRINGS } from './core/i18n';
import type { GameSettings, LightingState, PlayerMode, QualityTier } from './core/types';
import { DriverCharacter } from './driver/DriverCharacter';
import { InputManager } from './input/InputManager';
import { TruckPhysics } from './physics/TruckPhysics';
import { CameraRig } from './rendering/CameraRig';
import { MirrorSystem } from './rendering/MirrorSystem';
import { HudOverlay } from './ui/HudOverlay';
import { buildBoxTrailer, type TrailerVisualRig } from './vehicle/TrailerBuilder';
import { buildEuropeanTruck, type TruckVisualRig } from './vehicle/TruckBuilder';
import { buildWorld, type WorldVisualRig } from './world/WorldBuilder';

const FIXED_DT = 1 / 120;

export class GameApp {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private world: WorldVisualRig;
  private truckRig: TruckVisualRig;
  private trailerRig: TrailerVisualRig;
  private driver: DriverCharacter;
  private physics: TruckPhysics;
  private cameraRig: CameraRig;
  private mirrors: MirrorSystem;
  private sound: SoundEngine;
  private bridge: AndroidBridge;
  private input: InputManager;
  private hud: HudOverlay;

  private playerMode: PlayerMode = 'title';
  private transitionFrac = 0;
  private doorOpenFrac = 0;
  private wiperPhase = 0;
  private accumulator = 0;
  private lastFrameMs = 0;
  private rafId = 0;

  private settings: GameSettings = {
    language: 'ar',
    controlMode: 'wheel',
    weather: 'clear',
    quality: 'medium',
    timeOfDay: 16.75, // Golden late-afternoon European highway light on launch!
    autoTimeCycle: false,
    muted: false,
    cargoLoaded: true,
    driverCamera: 'third_person',
  };

  private lights: LightingState = {
    headlights: 1,
    indicatorLeft: false,
    indicatorRight: false,
    hazard: false,
    wipers: false,
    interiorLight: false,
  };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.bridge = new AndroidBridge();
    this.sound = new SoundEngine();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyQuality('medium');

    this.scene = new THREE.Scene();

    // Lightweight procedural sky PMREM environment map for metallic cab & chrome reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x9fc5ee);
    const envGround = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ color: 0x4b5946 }),
    );
    envGround.rotation.x = -Math.PI / 2;
    envGround.position.y = -4;
    const envSun = new THREE.Mesh(
      new THREE.SphereGeometry(3, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff7e0 }),
    );
    envSun.position.set(14, 12, 10);
    envScene.add(envGround, envSun);
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    this.world = buildWorld(this.scene);

    // Core 120 Hz physics engine with decoupled event callbacks
    this.physics = new TruckPhysics({
      onShift: () => {
        this.sound.playShiftClunk();
        this.bridge.haptic('shift');
      },
      onEngineToggle: (running) => {
        const s = STRINGS[this.settings.language];
        this.hud?.showToast(running ? s.engineOnToast : s.engineOffToast);
        this.sound.playAirHiss(0.45);
        this.bridge.haptic('shift');
      },
      onAirRelease: (strength) => {
        this.sound.playAirHiss(strength);
      },
      onParkToggle: () => {
        this.bridge.haptic('brake');
      },
      onTrailerCouple: (coupled) => {
        const s = STRINGS[this.settings.language];
        this.sound.playCouplingLock(coupled);
        this.bridge.haptic('hitch');
        this.hud?.showToast(coupled ? s.coupledToast : s.uncoupledToast);
      },
      onBump: (intensity) => {
        this.sound.playBump(intensity);
        if (intensity > 0.45) this.bridge.haptic('bump');
      },
      onJackknife: (active) => {
        if (active) this.bridge.haptic('warn');
      },
      onDockSuccess: () => {
        const s = STRINGS[this.settings.language];
        this.hud?.showToast(s.dockSuccessToast);
        this.bridge.haptic('hitch');
      },
    });

    // 3D Vehicles & Walkable Driver
    this.truckRig = buildEuropeanTruck();
    this.scene.add(this.truckRig.root);

    this.trailerRig = buildBoxTrailer();
    this.scene.add(this.trailerRig.root);

    this.driver = new DriverCharacter();
    this.driver.onFootstep = (surf) => this.sound.playFootstep(surf);
    this.scene.add(this.driver.root);

    this.cameraRig = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight));
    this.mirrors = new MirrorSystem(this.truckRig);

    this.input = new InputManager(
      {
        onCycleCamera: () => this.cycleCamera(),
        onToggleExitEnter: () => this.toggleExitEnter(),
        onToggleCoupling: () => this.toggleCoupling(),
        onToggleLights: () => this.toggleLights(),
        onToggleParking: () => this.physics.airBrakes.toggleParkingBrake(),
        onToggleEngine: () => this.physics.drivetrain.toggleEngine(),
        onToggleTransmission: () => this.toggleTransmission(),
        onShiftUp: () => this.physics.drivetrain.shiftUp(),
        onShiftDown: () => this.physics.drivetrain.shiftDown(),
        onToggleIndicator: (side) => this.toggleIndicator(side),
        onToggleWipers: () => { this.lights.wipers = !this.lights.wipers; },
        onCycleRetarder: () => {
          this.physics.airBrakes.cycleRetarder();
          this.bridge.haptic('ui');
        },
      },
      this.bridge,
    );

    this.hud = new HudOverlay(uiRoot, this.input, {
      onStartDrive: () => this.startDrive(),
      onOpenSettings: () => this.hud.renderSettings(this.settings),
      onCycleCamera: () => this.cycleCamera(),
      onToggleExitEnter: () => this.toggleExitEnter(),
      onToggleDriverView: () => {
        this.cameraRig.driverCam = this.cameraRig.driverCam === 'third_person' ? 'first_person' : 'third_person';
        this.settings.driverCamera = this.cameraRig.driverCam;
        this.bridge.haptic('ui');
      },
      onToggleCoupling: () => this.toggleCoupling(),
      onToggleEngine: () => {
        this.sound.unlock();
        this.physics.drivetrain.toggleEngine();
      },
      onToggleParking: () => {
        this.sound.unlock();
        this.physics.airBrakes.toggleParkingBrake();
      },
      onToggleTransmission: () => this.toggleTransmission(),
      onShiftUp: () => this.physics.drivetrain.shiftUp(),
      onShiftDown: () => this.physics.drivetrain.shiftDown(),
      onToggleLights: () => this.toggleLights(),
      onToggleIndicator: (side) => this.toggleIndicator(side),
      onToggleWipers: () => { this.lights.wipers = !this.lights.wipers; },
      onCycleRetarder: () => {
        this.physics.airBrakes.cycleRetarder();
        this.bridge.haptic('ui');
      },
      onToggleMute: () => {
        this.settings.muted = !this.settings.muted;
        this.sound.setMuted(this.settings.muted);
        this.hud.renderSettings(this.settings);
      },
      onResetTruck: () => {
        this.physics.reset(true);
        this.playerMode = 'driving';
        this.driver.setVisible(false);
        this.doorOpenFrac = 0;
        this.bridge.haptic('shift');
      },
      onUpdateSettings: (partial) => this.updateSettings(partial),
      onLookDrag: (dx, dy) => this.cameraRig.applyLookDelta(dx, dy, this.playerMode, this.driver),
    });

    window.addEventListener('resize', this.handleResize);
    this.handleResize();

    // Expose inspection hook for QA automation without altering game behavior
    (window as unknown as Record<string, unknown>).__atlasDebug = {
      startDrive: () => this.startDrive(),
      setCamera: (m: CameraRig['mode']) => {
        this.cameraRig.mode = m;
        this.cameraRig.camera.fov = m === 'interior' ? 68 : m === 'topdown' ? 54 : 60;
        this.cameraRig.camera.updateProjectionMatrix();
      },
      exitCab: () => {
        this.physics.airBrakes.setParkingBrake(true);
        this.toggleExitEnter();
      },
      setTime: (h: number) => this.updateSettings({ timeOfDay: h, autoTimeCycle: false }),
      setLights: (lvl: 0 | 1 | 2) => { this.lights.headlights = lvl; },
      toggleCoupling: () => this.physics.toggleCoupling(),
      setState: () => ({
        mode: this.playerMode,
        cam: this.cameraRig.mode,
        telemetry: this.physics.telemetry,
      }),
      teleport: (x: number, z: number, yaw = 0) => {
        this.physics.x = x;
        this.physics.z = z;
        this.physics.yaw = yaw;
        this.physics.trailerYaw = yaw;
        this.physics.vx = 0;
        this.physics.vz = 0;
        this.physics.reset(this.physics.trailerCoupled);
        this.physics.x = x;
        this.physics.z = z;
        this.physics.yaw = yaw;
        this.physics.trailerYaw = yaw;
      },
    };

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private startDrive(): void {
    this.sound.unlock();
    this.playerMode = 'driving';
    this.driver.setVisible(false);
    this.bridge.haptic('ui');
  }

  private cycleCamera(): void {
    this.sound.unlock();
    this.cameraRig.cycleMode();
    this.bridge.haptic('ui');
  }

  private toggleTransmission(): void {
    const next = this.physics.drivetrain.transmissionMode === 'auto' ? 'manual' : 'auto';
    this.physics.drivetrain.setTransmissionMode(next);
    this.bridge.haptic('ui');
  }

  private toggleLights(): void {
    this.lights.headlights = ((this.lights.headlights + 1) % 3) as 0 | 1 | 2;
    this.lights.interiorLight = this.lights.headlights > 0 && this.settings.timeOfDay < 6.5 || this.settings.timeOfDay > 19;
    this.bridge.haptic('ui');
  }

  private toggleIndicator(side: 'left' | 'right' | 'hazard'): void {
    if (side === 'hazard') {
      this.lights.hazard = !this.lights.hazard;
    } else if (side === 'left') {
      this.lights.indicatorLeft = !this.lights.indicatorLeft;
      if (this.lights.indicatorLeft) this.lights.indicatorRight = false;
    } else {
      this.lights.indicatorRight = !this.lights.indicatorRight;
      if (this.lights.indicatorRight) this.lights.indicatorLeft = false;
    }
    this.bridge.haptic('ui');
  }

  private toggleCoupling(): void {
    this.sound.unlock();
    this.physics.toggleCoupling();
  }

  private toggleExitEnter(): void {
    this.sound.unlock();
    const s = STRINGS[this.settings.language];
    if (this.playerMode === 'driving') {
      if (this.physics.telemetry.speedKmh > 3.0) {
        this.hud.showToast(s.stopToExit);
        return;
      }
      this.physics.airBrakes.setParkingBrake(true);
      this.playerMode = 'exiting';
      this.transitionFrac = 0;
      this.driver.placeAtCabDoor(this.physics.x, this.physics.z, this.physics.yaw);
      this.driver.setVisible(true);
      this.sound.playDoorLatch();
      this.bridge.haptic('door');
    } else if (this.playerMode === 'on_foot') {
      if (this.driver.distanceToDoor(this.physics.x, this.physics.z, this.physics.yaw) > 4.2) return;
      this.playerMode = 'entering';
      this.transitionFrac = 0;
      this.sound.playDoorLatch();
      this.bridge.haptic('door');
    }
  }

  private updateSettings(partial: Partial<GameSettings>): void {
    const prevMode = this.settings.controlMode;
    this.settings = { ...this.settings, ...partial };
    if (partial.controlMode && partial.controlMode !== prevMode) {
      this.input.setControlMode(partial.controlMode);
      this.hud.rebuildSteeringWidget(partial.controlMode);
    }
    if (partial.weather !== undefined) {
      const wet = partial.weather === 'wet';
      this.physics.setWetSurface(wet);
      this.world.setFogWet(wet);
    }
    if (partial.cargoLoaded !== undefined) {
      this.physics.setCargoLoaded(partial.cargoLoaded);
    }
    if (partial.quality !== undefined) {
      this.applyQuality(partial.quality);
    }
    this.hud.renderSettings(this.settings);
  }

  private applyQuality(tier: QualityTier): void {
    const dpr = window.devicePixelRatio || 1;
    if (tier === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = false;
    } else if (tier === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      this.renderer.shadowMap.enabled = true;
    }
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.cameraRig.setAspect(w / h);
  };

  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const frameDt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;

    if (this.settings.autoTimeCycle && this.playerMode !== 'title') {
      this.settings.timeOfDay = (this.settings.timeOfDay + frameDt * 0.12) % 24;
    }

    const inputState = this.input.update(frameDt);

    // Fixed-timestep 120 Hz truck & trailer physics loop
    const driveInput =
      this.playerMode === 'driving'
        ? inputState
        : { ...inputState, throttle: 0, brake: 0, steer: 0, horn: false };

    this.accumulator += frameDt;
    let t = this.physics.telemetry;
    while (this.accumulator >= FIXED_DT) {
      t = this.physics.step(FIXED_DT, driveInput);
      this.accumulator -= FIXED_DT;
    }

    // Cab door animation + enter/exit transitions
    if (this.playerMode === 'exiting') {
      this.transitionFrac = Math.min(1, this.transitionFrac + frameDt * 1.15);
      this.doorOpenFrac = this.transitionFrac < 0.7 ? Math.min(1, this.transitionFrac * 2.2) : Math.max(0, 1 - (this.transitionFrac - 0.7) * 3.3);
      if (this.transitionFrac >= 1) {
        this.playerMode = 'on_foot';
        this.doorOpenFrac = 0;
      }
    } else if (this.playerMode === 'entering') {
      this.transitionFrac = Math.min(1, this.transitionFrac + frameDt * 1.25);
      this.doorOpenFrac = this.transitionFrac < 0.55 ? Math.min(1, this.transitionFrac * 2.4) : Math.max(0, 1 - (this.transitionFrac - 0.55) * 2.4);
      if (this.transitionFrac >= 1) {
        this.playerMode = 'driving';
        this.driver.setVisible(false);
        this.doorOpenFrac = 0;
      }
    } else {
      this.doorOpenFrac = Math.max(0, this.doorOpenFrac - frameDt * 2.5);
    }

    if (this.playerMode === 'on_foot') {
      this.driver.step(frameDt, inputState.moveX, inputState.moveZ, inputState.sprint, t.x, t.z, t.yaw);
    }

    // Wipers sweep animation (0 = parked flat horizontally along windshield base, negative rotZ sweeps upward)
    let wiperAngle = 0;
    if (this.lights.wipers) {
      this.wiperPhase += frameDt * 3.8;
      wiperAngle = -Math.abs(Math.sin(this.wiperPhase)) * 1.15;
    } else {
      this.wiperPhase = 0;
    }

    // Auto interior dome light at night
    this.lights.interiorLight = (this.settings.timeOfDay < 6 || this.settings.timeOfDay > 19.5) && this.lights.headlights > 0;

    // Update 3D truck, trailer, camera & day/night sky
    const showDriverSeated = this.playerMode === 'title' || (this.playerMode === 'driving' && this.cameraRig.mode !== 'interior');
    this.truckRig.update(t, this.lights, this.doorOpenFrac, wiperAngle, nowMs, showDriverSeated);
    this.trailerRig.update(t, this.lights, nowMs);

    this.cameraRig.update(frameDt, this.playerMode, t, this.truckRig, this.driver, this.transitionFrac);
    this.world.updateDayNight(this.settings.timeOfDay, this.cameraRig.camera.position);

    // Live WebGLRenderTarget side mirrors when inside cockpit!
    const mirrorsActive = this.playerMode === 'driving' && this.cameraRig.mode === 'interior';
    this.mirrors.render(this.renderer, this.scene, mirrorsActive, this.truckRig);

    // Render main frame
    this.renderer.render(this.scene, this.cameraRig.camera);

    // Audio synthesizer
    const indActive = this.lights.indicatorLeft || this.lights.indicatorRight || this.lights.hazard;
    this.sound.update(frameDt, t, driveInput.horn, indActive, nowMs, mirrorsActive);

    // Proximity prompts when walking on foot
    const canEnterDoor =
      this.playerMode === 'on_foot' && this.driver.distanceToDoor(t.x, t.z, t.yaw) <= 4.2;
    const fw = this.physics.getFifthWheelPos();
    const canCoupleOnFoot =
      this.playerMode === 'on_foot' &&
      this.driver.distanceToFifthWheel(fw.x, fw.z) <= 4.5 &&
      (t.trailerCoupled || t.canCouple);

    this.hud.update(
      frameDt,
      this.playerMode,
      this.cameraRig.mode,
      this.cameraRig.driverCam,
      this.settings,
      t,
      this.lights,
      canEnterDoor,
      canCoupleOnFoot,
      nowMs,
    );
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.mirrors.dispose();
    this.renderer.dispose();
  }
}
