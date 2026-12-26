import * as THREE from 'three';
import { clamp } from '../core/math';
import type { LightingState, TruckTelemetry } from '../core/types';

// Live 512x256 digital TFT European instrument cluster texture mounted inside the 3D cab

export class DashboardCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private lastDrawTime = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  update(t: TruckTelemetry, lights: LightingState, nowMs: number): void {
    // 20 Hz refresh keeps mobile GPU super happy while gauges stay buttery crisp
    if (nowMs - this.lastDrawTime < 48) return;
    this.lastDrawTime = nowMs;

    const ctx = this.ctx;
    ctx.fillStyle = '#070b10';
    ctx.fillRect(0, 0, 512, 256);

    if (!t.engineRunning && lights.headlights === 0) {
      // Dim standby welcome glow
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ATLAS EU-500', 256, 124);
      ctx.fillStyle = '#475569';
      ctx.font = '14px monospace';
      ctx.fillText('IGNITION OFF', 256, 154);
      this.texture.needsUpdate = true;
      return;
    }

    // Subtle gauge backplate arcs
    this.drawArcGauge(112, 146, 82, clamp(t.speedKmh / 120, 0, 1), '#38bdf8', String(Math.round(t.speedKmh)), 'km/h');
    this.drawArcGauge(400, 146, 82, clamp(t.rpm / t.redlineRpm, 0, 1), t.rpm > 1900 ? '#ef4444' : '#f59e0b', String(Math.round(t.rpm / 100)), 'RPM×100');

    // Center TFT status panel
    ctx.fillStyle = '#111827';
    ctx.fillRect(202, 42, 108, 174);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(202, 42, 108, 174);

    // Gear readout
    ctx.fillStyle = t.gearIndex < 0 ? '#f59e0b' : '#f8fafc';
    ctx.font = 'bold 50px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.gearLabel, 256, 90);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(t.transmissionMode === 'auto' ? 'AUTO' : 'MAN', 256, 128);

    // Mini bars inside TFT
    this.drawMiniBar(214, 146, 84, 9, t.airPressureBar / 10, t.lowAirWarning ? '#ef4444' : '#22d3ee', `AIR ${t.airPressureBar.toFixed(1)}`);
    this.drawMiniBar(214, 172, 84, 9, t.fuelLiters / t.fuelCapacityL, '#f59e0b', `F ${Math.round((t.fuelLiters / t.fuelCapacityL) * 100)}%`);
    this.drawMiniBar(214, 198, 84, 9, clamp((t.coolantTempC - 40) / 80, 0, 1), t.coolantTempC > 100 ? '#ef4444' : '#4ade80', `${Math.round(t.coolantTempC)}°C`);

    // Top warning & indicator strip
    const blinkOn = Math.floor(nowMs / 380) % 2 === 0;
    const leftOn = (lights.indicatorLeft || lights.hazard) && blinkOn;
    const rightOn = (lights.indicatorRight || lights.hazard) && blinkOn;

    ctx.fillStyle = leftOn ? '#22c55e' : '#1e293b';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('◀', 214, 24);

    ctx.fillStyle = rightOn ? '#22c55e' : '#1e293b';
    ctx.fillText('▶', 298, 24);

    // Warning lamps
    this.drawPill(256, 23, t.parkingBrake ? 'P' : ' ', t.parkingBrake ? '#ef4444' : '#1e293b');
    this.drawPill(54, 28, 'LOW', lights.headlights >= 1 ? '#22c55e' : '#1e293b');
    this.drawPill(104, 28, 'HI', lights.headlights === 2 ? '#3b82f6' : '#1e293b');
    this.drawPill(414, 28, 'RET', t.retarderStage > 0 ? '#f59e0b' : '#1e293b');
    this.drawPill(464, 28, 'ABS', t.absActive ? '#f59e0b' : '#1e293b');

    // Bottom odometer
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`ODO ${t.odometerKm.toFixed(1)} km   ·   ${t.turboBoostBar.toFixed(1)} bar`, 256, 236);

    this.texture.needsUpdate = true;
  }

  private drawArcGauge(
    cx: number,
    cy: number,
    r: number,
    frac: number,
    color: string,
    value: string,
    unit: string,
  ): void {
    const ctx = this.ctx;
    const start = Math.PI * 0.78;
    const sweep = Math.PI * 1.44;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + sweep);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, start + sweep * frac);
    ctx.stroke();

    // Needle
    const ang = start + sweep * frac;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 14), cy + Math.sin(ang) * (r - 14));
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 38px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(value, cx, cy - 8);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px sans-serif';
    ctx.fillText(unit, cx, cy + 28);
  }

  private drawMiniBar(x: number, y: number, w: number, h: number, frac: number, color: string, label: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y - 4);
  }

  private drawPill(cx: number, cy: number, text: string, bg: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = bg;
    ctx.fillRect(cx - 18, cy - 10, 36, 18);
    ctx.fillStyle = bg === '#1e293b' ? '#475569' : '#0b0f14';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy - 1);
  }
}
