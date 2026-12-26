interface NativeAndroidBridge {
  vibrate?(ms: number, amplitude: number): void;
  hapticEvent?(type: string): void;
  setTiltEnabled?(enabled: boolean): void;
  exitApp?(): void;
}

declare global {
  interface Window {
    AndroidBridge?: NativeAndroidBridge;
    __onNativeTilt?: (rollDeg: number) => void;
  }
}

export class AndroidBridge {
  private native: NativeAndroidBridge | null;
  private tiltListeners = new Set<(rollNorm: number) => void>();
  private deviceOrientationAttached = false;

  constructor() {
    this.native = typeof window !== 'undefined' && window.AndroidBridge ? window.AndroidBridge : null;

    if (typeof window !== 'undefined') {
      window.__onNativeTilt = (rollDeg: number) => {
        // Clamp ±28° phone tilt to [-1, 1] steering input with a slight deadzone
        const deadzone = 2.0;
        const abs = Math.abs(rollDeg);
        if (abs < deadzone) {
          this.emitTilt(0);
          return;
        }
        const scaled = ((abs - deadzone) / 26) * Math.sign(rollDeg);
        const clamped = Math.max(-1, Math.min(1, scaled));
        this.emitTilt(clamped);
      };
    }
  }

  get isAndroidNative(): boolean {
    return this.native !== null;
  }

  haptic(type: 'shift' | 'bump' | 'hitch' | 'brake' | 'ui' | 'door' | 'warn'): void {
    if (this.native?.hapticEvent) {
      try {
        this.native.hapticEvent(type);
        return;
      } catch {
        // Fall through to web vibrate
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const patterns: Record<typeof type, number | number[]> = {
        shift: 28,
        bump: 42,
        hitch: [60, 40, 80],
        brake: 20,
        ui: 12,
        door: 30,
        warn: [40, 60, 40],
      };
      try {
        navigator.vibrate(patterns[type]);
      } catch {
        // Ignore unsupported environments
      }
    }
  }

  onTilt(cb: (rollNorm: number) => void): () => void {
    this.tiltListeners.add(cb);
    return () => this.tiltListeners.delete(cb);
  }

  setTiltEnabled(enabled: boolean): void {
    if (this.native?.setTiltEnabled) {
      try {
        this.native.setTiltEnabled(enabled);
        return;
      } catch {
        // Fallback to DeviceOrientationEvent
      }
    }
    if (enabled && !this.deviceOrientationAttached && typeof window !== 'undefined') {
      window.addEventListener('deviceorientation', this.handleDeviceOrientation);
      this.deviceOrientationAttached = true;
    } else if (!enabled && this.deviceOrientationAttached && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
      this.deviceOrientationAttached = false;
      this.emitTilt(0);
    }
  }

  private handleDeviceOrientation = (ev: DeviceOrientationEvent): void => {
    // In landscape orientation, beta tilts left/right depending on screen rotation
    const beta = ev.beta ?? 0;
    const gamma = ev.gamma ?? 0;
    const orientationAngle = window.screen?.orientation?.angle ?? 90;
    const roll = orientationAngle === 270 ? -beta : orientationAngle === 90 ? beta : gamma;
    const deadzone = 2.5;
    if (Math.abs(roll) < deadzone) {
      this.emitTilt(0);
      return;
    }
    const val = Math.max(-1, Math.min(1, ((Math.abs(roll) - deadzone) / 26) * Math.sign(roll)));
    this.emitTilt(val);
  };

  private emitTilt(val: number): void {
    for (const cb of this.tiltListeners) {
      cb(val);
    }
  }
}
