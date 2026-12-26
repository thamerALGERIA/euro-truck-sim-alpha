import { clamp } from '../core/math';
import type { SurfaceType, TruckTelemetry } from '../core/types';

/**
 * Procedural Web Audio synthesizer for heavy European diesel trucks.
 * Zero external audio assets needed — works 100% offline inside Android APK!
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dieselOsc1: OscillatorNode | null = null;
  private dieselOsc2: OscillatorNode | null = null;
  private dieselFilter: BiquadFilterNode | null = null;
  private dieselGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private retarderOsc: OscillatorNode | null = null;
  private retarderGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  muted = false;
  private unlocked = false;
  private lastTickState = false;
  private reverseBeepAccum = 0;
  private lowAirAccum = 0;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.42;
    this.masterGain.connect(this.ctx.destination);

    // Reusable white noise buffer for air brake hiss, gravel, and footsteps
    const len = this.ctx.sampleRate * 1.5;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Inline-6 Diesel Rumble (dual detuned sawtooth/triangle through warm low-pass)
    this.dieselFilter = this.ctx.createBiquadFilter();
    this.dieselFilter.type = 'lowpass';
    this.dieselFilter.frequency.value = 180;
    this.dieselFilter.Q.value = 2.4;

    this.dieselGain = this.ctx.createGain();
    this.dieselGain.gain.value = 0;
    this.dieselFilter.connect(this.dieselGain);
    this.dieselGain.connect(this.masterGain);

    this.dieselOsc1 = this.ctx.createOscillator();
    this.dieselOsc1.type = 'sawtooth';
    this.dieselOsc1.frequency.value = 34;
    this.dieselOsc1.connect(this.dieselFilter);
    this.dieselOsc1.start();

    this.dieselOsc2 = this.ctx.createOscillator();
    this.dieselOsc2.type = 'triangle';
    this.dieselOsc2.frequency.value = 51;
    this.dieselOsc2.connect(this.dieselFilter);
    this.dieselOsc2.start();

    // Turbocharger whine
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 850;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start();

    // Exhaust Retarder growl
    this.retarderOsc = this.ctx.createOscillator();
    this.retarderOsc.type = 'sawtooth';
    this.retarderOsc.frequency.value = 90;
    this.retarderGain = this.ctx.createGain();
    this.retarderGain.gain.value = 0;
    this.retarderOsc.connect(this.retarderGain);
    this.retarderGain.connect(this.masterGain);
    this.retarderOsc.start();

    // Dual-tone European Air Horn (authentic major third!)
    this.hornGain = this.ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornFilter = this.ctx.createBiquadFilter();
    hornFilter.type = 'lowpass';
    hornFilter.frequency.value = 1100;
    this.hornGain.connect(hornFilter);
    hornFilter.connect(this.masterGain);

    this.hornOsc1 = this.ctx.createOscillator();
    this.hornOsc1.type = 'sawtooth';
    this.hornOsc1.frequency.value = 185;
    this.hornOsc1.connect(this.hornGain);
    this.hornOsc1.start();

    this.hornOsc2 = this.ctx.createOscillator();
    this.hornOsc2.type = 'sawtooth';
    this.hornOsc2.frequency.value = 233;
    this.hornOsc2.connect(this.hornGain);
    this.hornOsc2.start();

    this.unlocked = true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  update(
    dt: number,
    t: TruckTelemetry,
    hornActive: boolean,
    indicatorActive: boolean,
    nowMs: number,
    inCab: boolean,
  ): void {
    if (!this.unlocked || !this.ctx || !this.dieselOsc1 || !this.dieselOsc2 || !this.dieselFilter || !this.dieselGain) return;
    const now = this.ctx.currentTime;
    const muffle = inCab ? 0.62 : 1.0;

    if (t.engineRunning) {
      const rpmNorm = clamp((t.rpm - 500) / 1700, 0, 1);
      const loadNorm = clamp(t.torqueNm / 2500, 0, 1);
      const baseHz = 28 + rpmNorm * 68;
      this.dieselOsc1.frequency.setTargetAtTime(baseHz, now, 0.05);
      this.dieselOsc2.frequency.setTargetAtTime(baseHz * 1.5, now, 0.05);
      this.dieselFilter.frequency.setTargetAtTime((125 + rpmNorm * 290 + loadNorm * 180) * muffle, now, 0.06);
      this.dieselGain.gain.setTargetAtTime((0.2 + loadNorm * 0.16) * (inCab ? 0.68 : 1.0), now, 0.06);

      // Turbo spool whistle
      this.turboOsc?.frequency.setTargetAtTime(780 + t.turboBoostBar * 760, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(clamp(t.turboBoostBar / 2.2, 0, 1) * 0.045 * muffle, now, 0.08);

      // Retarder growl
      const retActive = t.retarderStage > 0 && Math.abs(t.speedMs) > 2;
      this.retarderOsc?.frequency.setTargetAtTime(58 + rpmNorm * 44, now, 0.05);
      this.retarderGain?.gain.setTargetAtTime(retActive ? 0.08 * t.retarderStage * muffle : 0, now, 0.06);
    } else {
      this.dieselGain.gain.setTargetAtTime(0, now, 0.12);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      this.retarderGain?.gain.setTargetAtTime(0, now, 0.08);
    }

    // Air Horn
    this.hornGain?.gain.setTargetAtTime(hornActive ? 0.24 : 0, now, 0.02);

    // Turn signal relay tick-tock
    const blink = Math.floor(nowMs / 380) % 2 === 0;
    if (indicatorActive && blink !== this.lastTickState) {
      this.playClick(blink ? 980 : 720, 0.055);
    }
    this.lastTickState = blink;

    // Reverse warning beeper
    if (t.reverseLightActive) {
      this.reverseBeepAccum += dt;
      if (this.reverseBeepAccum >= 0.82) {
        this.reverseBeepAccum = 0;
        this.playTone(1040, 0.24, 0.09, 'square');
      }
    } else {
      this.reverseBeepAccum = 0.6;
    }

    // Low air pressure cockpit warning chime
    if (t.lowAirWarning && t.engineRunning) {
      this.lowAirAccum += dt;
      if (this.lowAirAccum >= 1.1) {
        this.lowAirAccum = 0;
        this.playTone(1750, 0.16, 0.09, 'sine');
      }
    }
  }

  playAirHiss(strength = 0.6): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 2600;
    filt.Q.value = 1.1;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28 * clamp(strength, 0.2, 1), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42 + strength * 0.25);
    src.connect(filt).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.8);
  }

  playShiftClunk(): void {
    this.playTone(125, 0.09, 0.22, 'triangle');
    this.playAirHiss(0.3);
  }

  playCouplingLock(coupled: boolean): void {
    this.playTone(coupled ? 85 : 145, 0.18, 0.35, 'sawtooth');
    this.playAirHiss(0.85);
  }

  playDoorLatch(): void {
    this.playTone(180, 0.07, 0.2, 'triangle');
  }

  playBump(intensity: number): void {
    this.playTone(62, 0.14, clamp(intensity, 0.2, 1) * 0.28, 'sine');
  }

  playFootstep(surface: SurfaceType): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain || this.muted) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = surface === 'grass' || surface === 'gravel' ? 950 : 620;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(filt).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.12);
  }

  private playClick(freq: number, vol: number): void {
    this.playTone(freq, 0.025, vol, 'square');
  }

  private playTone(freq: number, dur: number, vol: number, type: OscillatorType): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}
