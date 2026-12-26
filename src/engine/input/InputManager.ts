import { clamp, moveToward } from '../core/math';
import type { ControlMode, InputState } from '../core/types';
import type { AndroidBridge } from '../bridge/AndroidBridge';

export interface InputActions {
  onCycleCamera(): void;
  onToggleExitEnter(): void;
  onToggleCoupling(): void;
  onToggleLights(): void;
  onToggleParking(): void;
  onToggleEngine(): void;
  onToggleTransmission(): void;
  onShiftUp(): void;
  onShiftDown(): void;
  onToggleIndicator(side: 'left' | 'right' | 'hazard'): void;
  onToggleWipers(): void;
  onCycleRetarder(): void;
}

/** Unified input controller merging keyboard, multi-touch HUD buttons/wheel/joystick, and Android tilt sensor */
export class InputManager {
  readonly state: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    horn: false,
    moveX: 0,
    moveZ: 0,
    sprint: false,
  };

  controlMode: ControlMode = 'wheel';

  // Raw sources
  private keys = new Set<string>();
  private touchThrottle = 0;
  private touchBrake = 0;
  private touchSteerBtn = 0;
  private wheelSteer = 0;
  private tiltSteer = 0;
  private touchHorn = false;
  private joyX = 0;
  private joyZ = 0;
  private touchSprint = false;

  private actions: InputActions;
  private bridge: AndroidBridge;
  private unsubscribeTilt: () => void;

  constructor(actions: InputActions, bridge: AndroidBridge) {
    this.actions = actions;
    this.bridge = bridge;
    this.unsubscribeTilt = bridge.onTilt((rollNorm) => {
      this.tiltSteer = rollNorm;
    });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.bridge.setTiltEnabled(mode === 'tilt');
    if (mode !== 'wheel') this.wheelSteer = 0;
  }

  setTouchThrottle(v: number): void {
    this.touchThrottle = clamp(v, 0, 1);
  }

  setTouchBrake(v: number): void {
    this.touchBrake = clamp(v, 0, 1);
  }

  setTouchSteerButton(dir: -1 | 0 | 1): void {
    this.touchSteerBtn = dir;
  }

  setWheelSteer(val: number): void {
    this.wheelSteer = clamp(val, -1, 1);
  }

  setTouchHorn(active: boolean): void {
    this.touchHorn = active;
  }

  setJoystick(x: number, z: number): void {
    this.joyX = clamp(x, -1, 1);
    this.joyZ = clamp(z, -1, 1);
  }

  setSprint(active: boolean): void {
    this.touchSprint = active;
  }

  update(dt: number): InputState {
    // Keyboard driving inputs
    const keyGas = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const keyBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const keyLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? -1 : 0;
    const keyRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const keySteer = keyLeft + keyRight;

    this.state.throttle = Math.max(keyGas, this.touchThrottle);
    this.state.brake = Math.max(keyBrake, this.touchBrake);
    this.state.horn = this.touchHorn || this.keys.has('KeyH');
    this.state.sprint = this.touchSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    // Select active steering input smoothly
    let targetSteer = 0;
    if (keySteer !== 0) {
      targetSteer = keySteer;
    } else if (this.controlMode === 'wheel') {
      targetSteer = this.wheelSteer;
    } else if (this.controlMode === 'tilt') {
      targetSteer = this.tiltSteer;
    } else {
      targetSteer = this.touchSteerBtn;
    }

    const rate = Math.abs(targetSteer) > Math.abs(this.state.steer) ? 4.2 : 5.5;
    this.state.steer = this.controlMode === 'wheel' && keySteer === 0
      ? targetSteer
      : moveToward(this.state.steer, targetSteer, rate * dt);

    // Driver walk inputs (WASD or virtual joystick)
    this.state.moveX = Math.abs(this.joyX) > 0.05 ? this.joyX : keySteer;
    this.state.moveZ = Math.abs(this.joyZ) > 0.05 ? this.joyZ : keyGas - keyBrake;

    return this.state;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) {
      this.keys.add(e.code);
      return;
    }
    this.keys.add(e.code);
    switch (e.code) {
      case 'KeyC': this.actions.onCycleCamera(); break;
      case 'KeyE': this.actions.onToggleExitEnter(); break;
      case 'KeyT': this.actions.onToggleCoupling(); break;
      case 'KeyL': this.actions.onToggleLights(); break;
      case 'KeyP':
      case 'Space':
        e.preventDefault();
        this.actions.onToggleParking();
        break;
      case 'KeyI': this.actions.onToggleEngine(); break;
      case 'KeyM': this.actions.onToggleTransmission(); break;
      case 'BracketRight':
      case 'Period':
        this.actions.onShiftUp();
        break;
      case 'BracketLeft':
      case 'Comma':
        this.actions.onShiftDown();
        break;
      case 'KeyQ': this.actions.onToggleIndicator('left'); break;
      case 'KeyZ': this.actions.onToggleIndicator('right'); break;
      case 'KeyX': this.actions.onToggleIndicator('hazard'); break;
      case 'KeyV': this.actions.onToggleWipers(); break;
      case 'KeyR': this.actions.onCycleRetarder(); break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.bridge.setTiltEnabled(false);
    this.unsubscribeTilt();
  }
}
