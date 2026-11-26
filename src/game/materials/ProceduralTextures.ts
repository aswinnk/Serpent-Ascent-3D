import * as THREE from 'three';
import { LINK_BY_START, tileToGridCoords } from '../config/BoardConfig';

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates rich carved dark walnut woodgrain texture for board rim & table apron.
 */
export function createWalnutTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, 512, 0);
  baseGrad.addColorStop(0, '#3a2417');
  baseGrad.addColorStop(0.5, '#4c301f');
  baseGrad.addColorStop(1, '#362015');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 2) {
    const wave = Math.sin(y * 0.045) * 14 + Math.cos(y * 0.13) * 5;
    const tone = 38 + Math.floor(Math.sin(y * 0.08 + wave * 0.04) * 12);
    ctx.strokeStyle = `rgba(${tone + 18}, ${tone}, ${Math.max(10, tone - 14)}, 0.32)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + wave * 0.4, 340, y - wave * 0.4, 512, y);
    ctx.stroke();
  }

  return finalizeColorTexture(canvas, maxAnisotropy, 2, 2);
}

/**
 * Generates woven deep botanical baize felt texture for the tabletop surround.
 */
export function createTableFeltTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b2c25';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven grain noise
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const bright = Math.random() > 0.5;
    ctx.fillStyle = bright ? 'rgba(60, 96, 80, 0.16)' : 'rgba(10, 18, 15, 0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Faint diamond weave
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.04)';
  ctx.lineWidth = 1;
  for (let i = -256; i < 512; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 256, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  return finalizeColorTexture(canvas, maxAnisotropy, 6, 6);
}

/**
 * Generates a single crisp numbered stone/travertine board tile texture (1..100).
 * Includes directional flow chevron, subtle marble veining, and Start / Crown / Link markers.
 */
export function createTileTexture(tileNumber: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const { row, col } = tileToGridCoords(tileNumber);
  const isEven = (row + col) % 2 === 0;
  const link = LINK_BY_START.get(tileNumber);

  // Curated architectural travertine & botanical temple tile palette
  let bgTop = isEven ? '#efe6d5' : '#d5c7ad';
  let bgBottom = isEven ? '#e4d8c3' : '#c6b597';
  let textColor = '#34261a';
  let borderColor = 'rgba(138, 108, 62, 0.35)';

  if (tileNumber === 1) {
    bgTop = '#29493b';
    bgBottom = '#1e372c';
    textColor = '#f4de9c';
    borderColor = 'rgba(218, 182, 92, 0.75)';
  } else if (tileNumber === 100) {
    bgTop = '#b8892d';
    bgBottom = '#8c6118';
    textColor = '#fff7df';
    borderColor = 'rgba(255, 236, 170, 0.9)';
  } else if (link?.type === 'ladder') {
    bgTop = isEven ? '#e3eadc' : '#d4dfd0';
    bgBottom = isEven ? '#d3decb' : '#c2d1bd';
    textColor = '#1e422e';
    borderColor = 'rgba(56, 128, 86, 0.45)';
  } else if (link?.type === 'snake') {
    bgTop = isEven ? '#eedfd8' : '#e3cfc7';
    bgBottom = isEven ? '#e2cec6' : '#d5bcb3';
    textColor = '#662420';
    borderColor = 'rgba(168, 56, 48, 0.42)';
  }

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle stone/travertine veining
  ctx.strokeStyle = tileNumber === 1 || tileNumber === 100 ? 'rgba(255,255,255,0.06)' : 'rgba(92,72,48,0.06)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const startY = ((tileNumber * 37 + i * 59) % 210) + 20;
    ctx.beginPath();
    ctx.moveTo(0, startY);
    ctx.bezierCurveTo(90, startY + (i % 2 === 0 ? 18 : -18), 160, startY - 12, 256, startY + 8);
    ctx.stroke();
  }

  // Recessed inset frame line
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 5;
  ctx.strokeRect(12, 12, 232, 232);

  // Corner brass rivets on special tiles
  if (tileNumber === 1 || tileNumber === 100) {
    ctx.fillStyle = '#f3d47a';
    const corners = [
      [24, 24],
      [232, 24],
      [24, 232],
      [232, 232],
    ];
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Tile number (top-left editorial serif numeral)
  ctx.fillStyle = textColor;
  ctx.font = '700 54px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(String(tileNumber), 26, 22);

  // Subtle flow direction chevron at bottom-right
  if (tileNumber < 100) {
    const nextCoords = tileToGridCoords(tileNumber + 1);
    const dx = nextCoords.col - col;
    const dy = nextCoords.row - row; // +1 means UP (north, -Z)

    ctx.save();
    ctx.translate(216, 214);
    if (dy > 0) {
      ctx.rotate(-Math.PI / 2);
    } else if (dx < 0) {
      ctx.rotate(Math.PI);
    }
    ctx.strokeStyle = tileNumber === 1 ? 'rgba(244, 222, 156, 0.7)' : 'rgba(72, 54, 36, 0.28)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, -10);
    ctx.lineTo(4, 0);
    ctx.lineTo(-10, 10);
    ctx.stroke();
    ctx.restore();
  }

  // Special bottom-left emblems
  if (tileNumber === 1) {
    ctx.fillStyle = '#f4de9c';
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('START', 26, 228);
  } else if (tileNumber === 100) {
    // Crown glyph
    ctx.fillStyle = '#fff5cf';
    ctx.beginPath();
    ctx.moveTo(86, 198);
    ctx.lineTo(74, 140);
    ctx.lineTo(106, 162);
    ctx.lineTo(128, 124);
    ctx.lineTo(150, 162);
    ctx.lineTo(182, 140);
    ctx.lineTo(170, 198);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(86, 204, 84, 12);
  } else if (link) {
    ctx.fillStyle = link.type === 'ladder' ? 'rgba(30, 96, 58, 0.85)' : 'rgba(145, 42, 36, 0.85)';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const arrow = link.type === 'ladder' ? `↑ ${link.to}` : `↓ ${link.to}`;
    ctx.fillText(arrow, 26, 228);
  }

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/**
 * Generates organic diamond-scale serpent skin textures across 3 rich palettes.
 */
export function createSnakeScaleTexture(
  themeIndex: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const palettes = [
    { base: '#1e5b45', scale: '#2d7d5e', highlight: '#d9b55c', belly: '#103427' }, // Jade & Gold Viper
    { base: '#6e2323', scale: '#96312d', highlight: '#e0a958', belly: '#3d1212' }, // Crimson & Brass Boa
    { base: '#284566', scale: '#3a628f', highlight: '#7cd0c3', belly: '#15273b' }, // Cobalt & Turquoise Serpent
  ];
  const p = palettes[themeIndex % palettes.length];

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = p.base;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle dorsal band gradient
  const band = ctx.createLinearGradient(0, 0, 0, 256);
  band.addColorStop(0, p.belly);
  band.addColorStop(0.25, p.base);
  band.addColorStop(0.5, p.scale);
  band.addColorStop(0.75, p.base);
  band.addColorStop(1, p.belly);
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, 512, 256);

  // Overlapping diamond scales
  const cellW = 24;
  const cellH = 24;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 24; col++) {
      const cx = col * cellW + (row % 2 === 0 ? 0 : cellW * 0.5);
      const cy = row * cellH;
      ctx.beginPath();
      ctx.moveTo(cx, cy - cellH * 0.48);
      ctx.lineTo(cx + cellW * 0.48, cy);
      ctx.lineTo(cx, cy + cellH * 0.48);
      ctx.lineTo(cx - cellW * 0.48, cy);
      ctx.closePath();

      const isSpine = row >= 4 && row <= 7;
      ctx.fillStyle = isSpine && col % 3 === 0 ? p.highlight : p.scale;
      ctx.globalAlpha = isSpine && col % 3 === 0 ? 0.55 : 0.35;
      ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = p.belly;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  return finalizeColorTexture(canvas, maxAnisotropy, 5, 1);
}

/**
 * Generates crisp ivory & engraved-obsidian/brass pip textures for die faces 1..6.
 */
export function createDiceFaceTexture(
  value: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Warm polished ivory face
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 175);
  grad.addColorStop(0, '#fcf8ef');
  grad.addColorStop(0.78, '#efe5d0');
  grad.addColorStop(1, '#d8cab0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Fine recessed brass bevel border
  ctx.strokeStyle = 'rgba(176, 140, 74, 0.45)';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 228);

  const c = 128;
  const lo = 68;
  const hi = 188;
  const pipPositions: Record<number, [number, number][]> = {
    1: [[c, c]],
    2: [
      [lo, lo],
      [hi, hi],
    ],
    3: [
      [lo, lo],
      [c, c],
      [hi, hi],
    ],
    4: [
      [lo, lo],
      [hi, lo],
      [lo, hi],
      [hi, hi],
    ],
    5: [
      [lo, lo],
      [hi, lo],
      [c, c],
      [lo, hi],
      [hi, hi],
    ],
    6: [
      [lo, lo],
      [hi, lo],
      [lo, c],
      [hi, c],
      [lo, hi],
      [hi, hi],
    ],
  };

  const pips = pipPositions[value] ?? pipPositions[1];
  const radius = value === 1 ? 30 : 21;

  for (const [x, y] of pips) {
    // Subtle inner shadow ring
    ctx.beginPath();
    ctx.arc(x, y + 2, radius + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fill();

    // Engraved pip fill (crimson/gold royal 1-pip, deep obsidian others)
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (value === 1) {
      const pipGrad = ctx.createRadialGradient(x - 6, y - 6, 4, x, y, radius);
      pipGrad.addColorStop(0, '#d9483b');
      pipGrad.addColorStop(1, '#8c1d18');
      ctx.fillStyle = pipGrad;
      ctx.fill();
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      const pipGrad = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, radius);
      pipGrad.addColorStop(0, '#3a3028');
      pipGrad.addColorStop(1, '#14100d');
      ctx.fillStyle = pipGrad;
      ctx.fill();
    }
  }

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/**
 * Generates a soft radial contact shadow texture for grounding pawns and the board plinth.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
