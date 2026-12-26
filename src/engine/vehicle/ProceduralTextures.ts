import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createAsphaltTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = '#333840';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain noise
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 40 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.55)`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Tire wear tracks
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.0)');
  grad.addColorStop(0.22, 'rgba(18,20,24,0.22)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.04)');
  grad.addColorStop(0.78, 'rgba(18,20,24,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  return configureTexture(new THREE.CanvasTexture(c), repeatX, repeatY);
}

export function createHighwayTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  // Base dark asphalt
  ctx.fillStyle = '#2d323a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 34 + Math.floor(Math.random() * 36);
    ctx.fillStyle = `rgba(${s},${s + 2},${s + 4},0.5)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Hard shoulders slightly lighter
  ctx.fillStyle = 'rgba(110,116,124,0.22)';
  ctx.fillRect(0, 0, 48, 512);
  ctx.fillRect(464, 0, 48, 512);

  // Outer solid white edge lines
  ctx.fillStyle = '#e7edf2';
  ctx.fillRect(48, 0, 10, 512);
  ctx.fillRect(454, 0, 10, 512);

  // Center double yellow/amber divider
  ctx.fillStyle = '#eab308';
  ctx.fillRect(247, 0, 7, 512);
  ctx.fillRect(259, 0, 7, 512);

  // Dashed lane lines
  ctx.fillStyle = 'rgba(235,240,245,0.88)';
  for (let y = 24; y < 512; y += 128) {
    ctx.fillRect(148, y, 8, 66);
    ctx.fillRect(356, y, 8, 66);
  }

  return configureTexture(new THREE.CanvasTexture(c), 1, 1);
}

export function createConcreteTexture(repeatX = 6, repeatY = 10): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = '#8b9096';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 12000; i++) {
    const shade = 122 + Math.floor(Math.random() * 38);
    ctx.fillStyle = `rgba(${shade},${shade},${shade - 2},0.35)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Expansion joint grid
  ctx.strokeStyle = 'rgba(65,68,72,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.strokeRect(256, 2, 254, 252);
  ctx.strokeRect(2, 256, 252, 254);
  ctx.strokeRect(256, 256, 254, 254);

  return configureTexture(new THREE.CanvasTexture(c), repeatX, repeatY);
}

export function createGrassTexture(repeatX = 48, repeatY = 48): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = '#4e6c3f';
  ctx.fillRect(0, 0, 512, 512);

  const palette = ['#446137', '#557543', '#5f7e49', '#3f5a33', '#6b824d'];
  for (let i = 0; i < 20000; i++) {
    ctx.fillStyle = palette[i % palette.length];
    ctx.globalAlpha = 0.25 + Math.random() * 0.35;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 4);
  }
  ctx.globalAlpha = 1;
  return configureTexture(new THREE.CanvasTexture(c), repeatX, repeatY);
}

export function createTireTreadTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  ctx.fillStyle = '#181a1d';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#0d0e10';
  for (let x = 24; x < 240; x += 48) {
    ctx.fillRect(x, 0, 12, 256);
  }
  ctx.strokeStyle = '#0b0c0e';
  ctx.lineWidth = 8;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 14);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  return configureTexture(new THREE.CanvasTexture(c), 1, 6);
}

export function createTrailerLiveryTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(1024, 384);
  // Crisp industrial off-white ribbed curtain base
  const bg = ctx.createLinearGradient(0, 0, 0, 384);
  bg.addColorStop(0, '#f4f6f9');
  bg.addColorStop(0.82, '#e3e8ef');
  bg.addColorStop(1, '#cfd7e2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 384);

  // Subtle vertical curtain ribbing
  for (let x = 0; x < 1024; x += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    ctx.fillRect(x, 0, 3, 384);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(x + 3, 0, 2, 384);
  }

  // Deep slate & safety amber diagonal European fleet stripe
  ctx.fillStyle = '#182635';
  ctx.beginPath();
  ctx.moveTo(0, 265);
  ctx.lineTo(740, 265);
  ctx.lineTo(830, 0);
  ctx.lineTo(1024, 0);
  ctx.lineTo(1024, 384);
  ctx.lineTo(0, 384);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(0, 250);
  ctx.lineTo(732, 250);
  ctx.lineTo(820, 0);
  ctx.lineTo(848, 0);
  ctx.lineTo(754, 268);
  ctx.lineTo(0, 268);
  ctx.closePath();
  ctx.fill();

  // Brand emblem & typography
  ctx.fillStyle = '#182635';
  ctx.font = 'bold 104px "Inter", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('ATLAS', 72, 134);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 58px "Inter", system-ui, sans-serif';
  ctx.fillText('CARGO LOGISTICS', 74, 212);

  // Subtle side specifications
  ctx.fillStyle = '#d1d5db';
  ctx.font = '600 22px monospace';
  ctx.fillText('EU-500 · 13.6m · 40T GVW · EXPRESS', 76, 326);

  // Amber ECE R104 reflective strip along lower rail
  for (let x = 24; x < 1000; x += 64) {
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x, 356, 44, 12);
  }

  return configureTexture(new THREE.CanvasTexture(c), 1, 1);
}

export function createTrailerRearTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.fillStyle = '#e6ebf0';
  ctx.fillRect(0, 0, 512, 512);

  // Door split
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(256, 16);
  ctx.lineTo(256, 496);
  ctx.stroke();

  // Frame border
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 498);

  // Locking bars (steel)
  ctx.fillStyle = '#475569';
  for (const x of [210, 290, 96, 404]) {
    ctx.fillRect(x, 22, 10, 468);
  }

  // Red/Amber European chevron warning stripes
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(28, 430, 180, 46);
  ctx.fillRect(304, 430, 180, 46);
  ctx.fillStyle = '#facc15';
  for (let x = 44; x < 200; x += 48) {
    ctx.fillRect(x, 430, 22, 46);
  }
  for (let x = 320; x < 480; x += 48) {
    ctx.fillRect(x, 430, 22, 46);
  }

  // Speed limit stickers (80 / 90)
  for (const [cx, lbl] of [
    [116, '80'],
    [396, '90'],
  ] as const) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, 330, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, cx, 332);
  }

  // Brand mark
  ctx.fillStyle = '#182635';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ATLAS CARGO', 256, 136);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(146, 168, 220, 8);

  return configureTexture(new THREE.CanvasTexture(c), 1, 1);
}

export function createWarehouseWallTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 256);
  ctx.fillStyle = '#cfd5dc';
  ctx.fillRect(0, 0, 512, 256);
  // Corrugated steel vertical lines
  for (let x = 0; x < 512; x += 12) {
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, 0, 4, 256);
  }
  // Corporate navy band at top
  ctx.fillStyle = '#1e2f42';
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 54, 512, 8);
  return configureTexture(new THREE.CanvasTexture(c), 4, 1);
}

export function createLicensePlateTexture(text: string): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 32, 64);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(16, 26, 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 144, 34);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  return configureTexture(new THREE.CanvasTexture(c), 1, 1);
}
