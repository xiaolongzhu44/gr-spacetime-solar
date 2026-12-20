import * as THREE from 'three';
import type { PlanetId } from '../../types/simulation';

/**
 * Deterministic PRNG (Mulberry32) so procedural planet textures look rich and consistent
 * across reloads with zero external asset dependencies.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth periodic 2D value noise (tiles seamlessly in U/longitude for equirectangular spheres).
 */
function createPeriodicNoise2D(seed: number, gridW: number, gridH: number) {
  const rand = mulberry32(seed);
  const table = new Float32Array(gridW * gridH);
  for (let i = 0; i < table.length; i++) table[i] = rand();

  const sample = (x: number, y: number): number => {
    const gx = ((x % gridW) + gridW) % gridW;
    const gy = Math.max(0, Math.min(gridH - 1.001, y));
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const ix1 = (ix + 1) % gridW;
    const iy1 = Math.min(gridH - 1, iy + 1);

    const a = table[iy * gridW + ix];
    const b = table[iy * gridW + ix1];
    const c = table[iy1 * gridW + ix];
    const d = table[iy1 * gridW + ix1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  return (uNorm: number, vNorm: number, octaves = 4): number => {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      val += amp * sample(uNorm * gridW * freq, vNorm * (gridH - 1) * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return val / norm;
  };
}

function finalizeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generate a rich procedural equirectangular texture for any of the 8 planets.
 */
export function createPlanetTexture(planetId: PlanetId): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  switch (planetId) {
    case 'mercury':
      paintMercury(ctx, width, height);
      break;
    case 'venus':
      paintVenus(ctx, width, height);
      break;
    case 'earth':
      paintEarth(ctx, width, height);
      break;
    case 'mars':
      paintMars(ctx, width, height);
      break;
    case 'jupiter':
      paintJupiter(ctx, width, height);
      break;
    case 'saturn':
      paintSaturn(ctx, width, height);
      break;
    case 'uranus':
      paintUranus(ctx, width, height);
      break;
    case 'neptune':
      paintNeptune(ctx, width, height);
      break;
  }

  return finalizeTexture(canvas);
}

function paintMercury(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const fbm = createPeriodicNoise2D(101, 24, 12);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = fbm(u, v, 5);
      const base = 112 + n * 78;
      const idx = (y * w + x) * 4;
      data[idx] = Math.min(255, base * 1.04);
      data[idx + 1] = Math.min(255, base * 0.99);
      data[idx + 2] = Math.min(255, base * 0.93);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Overlapping impact craters with dark floors & bright ejecta rims
  const rand = mulberry32(109);
  for (let i = 0; i < 85; i++) {
    const cx = rand() * w;
    const cy = (0.08 + rand() * 0.84) * h;
    const r = 2 + Math.pow(rand(), 2.2) * 18;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
    grad.addColorStop(0, 'rgba(68, 63, 59, 0.55)');
    grad.addColorStop(0.72, 'rgba(92, 86, 80, 0.25)');
    grad.addColorStop(0.88, 'rgba(218, 212, 204, 0.45)');
    grad.addColorStop(1, 'rgba(180, 174, 166, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintVenus(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const fbm = createPeriodicNoise2D(202, 16, 10);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = (v - 0.5) * Math.PI;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const swirl = Math.sin(v * 14 + fbm(u, v, 3) * 4.5) * 0.5 + 0.5;
      const n = fbm(u + swirl * 0.08, v, 4);
      const polar = Math.pow(Math.abs(Math.sin(lat)), 3.0) * 0.18;
      const t = Math.min(1, Math.max(0, 0.55 * n + 0.45 * swirl + polar));

      const idx = (y * w + x) * 4;
      data[idx] = Math.round(184 + t * 62);
      data[idx + 1] = Math.round(140 + t * 72);
      data[idx + 2] = Math.round(78 + t * 64);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function paintEarth(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const landNoise = createPeriodicNoise2D(303, 12, 6);
  const detailNoise = createPeriodicNoise2D(307, 24, 12);
  const cloudNoise = createPeriodicNoise2D(311, 18, 9);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const absLat = Math.abs(v - 0.5) * 2; // 0 equator -> 1 poles
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const continent = landNoise(u, v, 5);
      const moisture = detailNoise(u + 0.25, v, 4);
      const clouds = cloudNoise(u * 1.15, v, 5);

      let r: number;
      let g: number;
      let b: number;

      if (absLat > 0.84 - (continent - 0.5) * 0.12) {
        // Polar ice caps
        r = 232;
        g = 240;
        b = 248;
      } else if (continent > 0.515) {
        // Landmasses: lush green forests, golden desert belts, alpine highlands
        const elev = (continent - 0.515) / 0.485;
        const arid = Math.max(0, 1 - Math.abs(absLat - 0.26) * 4.2) * (1 - moisture);
        const greenR = 38 + elev * 75;
        const greenG = 112 + elev * 32 - arid * 12;
        const greenB = 48 + elev * 22;

        const desertR = 194 + elev * 30;
        const desertG = 166 + elev * 20;
        const desertB = 108 + elev * 15;

        const mixArid = Math.min(1, arid * 1.4);
        r = greenR * (1 - mixArid) + desertR * mixArid;
        g = greenG * (1 - mixArid) + desertG * mixArid;
        b = greenB * (1 - mixArid) + desertB * mixArid;

        if (elev > 0.52) {
          const snow = Math.min(1, (elev - 0.52) * 3.0);
          r = r * (1 - snow) + 220 * snow;
          g = g * (1 - snow) + 225 * snow;
          b = b * (1 - snow) + 230 * snow;
        }
      } else {
        // Deep-to-coastal oceans
        const depth = Math.max(0, (0.515 - continent) / 0.515);
        r = 12 + (1 - depth) * 26;
        g = 48 + (1 - depth) * 78;
        b = 118 + (1 - depth) * 92;
      }

      // Translucent wispy cloud layer
      const cloudMask = Math.max(0, Math.min(1, (clouds - 0.54) * 3.2));
      r = r * (1 - cloudMask * 0.82) + 246 * cloudMask * 0.82;
      g = g * (1 - cloudMask * 0.82) + 250 * cloudMask * 0.82;
      b = b * (1 - cloudMask * 0.82) + 255 * cloudMask * 0.82;

      const idx = (y * w + x) * 4;
      data[idx] = Math.round(r);
      data[idx + 1] = Math.round(g);
      data[idx + 2] = Math.round(b);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function paintMars(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const fbm = createPeriodicNoise2D(404, 16, 8);
  const detail = createPeriodicNoise2D(409, 28, 14);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const absLat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = fbm(u, v, 5);
      const d = detail(u, v, 4);
      const idx = (y * w + x) * 4;

      if (absLat > 0.9 - (n - 0.5) * 0.08) {
        data[idx] = 236;
        data[idx + 1] = 230;
        data[idx + 2] = 224;
        data[idx + 3] = 255;
        continue;
      }

      const darkBasalt = n < 0.42 ? (0.42 - n) * 1.4 : 0;
      const dusty = Math.min(1, Math.max(0, 0.65 * n + 0.35 * d));
      data[idx] = Math.round(Math.max(70, (148 + dusty * 92) * (1 - darkBasalt * 0.38)));
      data[idx + 1] = Math.round(Math.max(36, (64 + dusty * 62) * (1 - darkBasalt * 0.42)));
      data[idx + 2] = Math.round(Math.max(24, (38 + dusty * 36) * (1 - darkBasalt * 0.38)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle Valles Marineris rift scar
  ctx.strokeStyle = 'rgba(72, 26, 16, 0.55)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.34, h * 0.53);
  ctx.bezierCurveTo(w * 0.44, h * 0.51, w * 0.52, h * 0.56, w * 0.62, h * 0.54);
  ctx.stroke();
}

function paintJupiter(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const turb = createPeriodicNoise2D(505, 24, 12);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  // Authentic multi-band Jovian zonal palette
  const palette: [number, number, number][] = [
    [164, 134, 108], // polar muted ochre
    [224, 206, 180], // cream zone
    [176, 108, 66],  // North temperate belt
    [234, 219, 194], // equatorial zone
    [186, 102, 58],  // South equatorial belt
    [218, 190, 152], // tropical zone
    [164, 118, 86],  // South temperate belt
    [146, 128, 114], // south polar
  ];

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const eddy = (turb(u, v, 4) - 0.5) * 0.055;
      const bandCoord = Math.min(0.999, Math.max(0, v + eddy)) * (palette.length - 1);
      const i0 = Math.floor(bandCoord);
      const i1 = Math.min(palette.length - 1, i0 + 1);
      const frac = bandCoord - i0;
      const fine = Math.sin((v + eddy * 1.4) * 52.0) * 10;

      let r = palette[i0][0] * (1 - frac) + palette[i1][0] * frac + fine;
      let g = palette[i0][1] * (1 - frac) + palette[i1][1] * frac + fine * 0.8;
      let b = palette[i0][2] * (1 - frac) + palette[i1][2] * frac + fine * 0.6;

      // Iconic Great Red Spot in southern tropical band
      const dx = (u - 0.62) / 0.068;
      const dy = (v - 0.63) / 0.045;
      const spotR2 = dx * dx + dy * dy;
      if (spotR2 < 1.0) {
        const spotStrength = Math.pow(1 - spotR2, 0.7);
        const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(dy, dx) * 2 + Math.sqrt(spotR2) * 8);
        r = r * (1 - spotStrength) + (214 + swirl * 24) * spotStrength;
        g = g * (1 - spotStrength) + (82 + swirl * 26) * spotStrength;
        b = b * (1 - spotStrength) + (54 + swirl * 18) * spotStrength;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function paintSaturn(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const turb = createPeriodicNoise2D(606, 18, 9);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const absLat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wisp = (turb(u, v, 3) - 0.5) * 0.024;
      const b1 = Math.sin((v + wisp) * 26) * 0.5 + 0.5;
      const b2 = Math.cos((v + wisp) * 11) * 0.5 + 0.5;
      const mixVal = b1 * 0.45 + b2 * 0.55;

      // Subtle cool olive-gold tint near Saturn's polar hexagon
      const polarCool = Math.pow(absLat, 3.2);
      const r = (206 + mixVal * 38) * (1 - polarCool * 0.25);
      const g = (182 + mixVal * 34) * (1 - polarCool * 0.16);
      const b = (128 + mixVal * 32) * (1 - polarCool * 0.06);

      const idx = (y * w + x) * 4;
      data[idx] = Math.round(r);
      data[idx + 1] = Math.round(g);
      data[idx + 2] = Math.round(b);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function paintUranus(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const turb = createPeriodicNoise2D(707, 14, 7);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const polar = Math.pow(Math.abs(v - 0.5) * 2, 2.2);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const band = Math.sin(v * 14 + turb(u, v, 3) * 1.4) * 0.5 + 0.5;
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(115 + band * 26 + polar * 32);
      data[idx + 1] = Math.round(205 + band * 22 + polar * 22);
      data[idx + 2] = Math.round(224 + band * 18 + polar * 16);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function paintNeptune(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const turb = createPeriodicNoise2D(808, 18, 9);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = turb(u, v, 4);
      const band = Math.sin(v * 20 + n * 2.4) * 0.5 + 0.5;

      let r = 34 + band * 26;
      let g = 74 + band * 48;
      let b = 188 + band * 52;

      // High-altitude bright methane cirrus streaks
      const streak = Math.max(0, n - 0.68) * 3.1 * Math.pow(Math.sin(v * 28), 2);
      r += streak * 120;
      g += streak * 130;
      b += streak * 80;

      // Great Dark Spot
      const dx = (u - 0.35) / 0.06;
      const dy = (v - 0.58) / 0.04;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1) {
        const k = (1 - d2) * 0.55;
        r *= 1 - k;
        g *= 1 - k * 0.85;
        b *= 1 - k * 0.45;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.min(255, Math.round(r));
      data[idx + 1] = Math.min(255, Math.round(g));
      data[idx + 2] = Math.min(255, Math.round(b));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Procedural cratered Moon texture.
 */
export function createMoonTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const fbm = createPeriodicNoise2D(909, 16, 8);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n = fbm(u, v, 4);
      const maria = n < 0.46 ? 0.72 : 1.0;
      const lum = (130 + n * 82) * maria;
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(lum);
      data[idx + 1] = Math.round(lum * 1.01);
      data[idx + 2] = Math.round(lum * 1.04);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const rand = mulberry32(911);
  for (let i = 0; i < 40; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const r = 1.5 + rand() * 8;
    ctx.fillStyle = 'rgba(70, 74, 82, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas);
}

/**
 * Radial 1D-mapped translucent texture for Saturn's rings (C, B, Cassini Division, A, Encke Gap).
 */
export function createSaturnRingTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 16;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  for (let x = 0; x < w; x++) {
    const t = x / (w - 1); // 0 = inner edge, 1 = outer edge
    let alpha = 0;
    let r = 216;
    let g = 194;
    let b = 152;

    if (t < 0.16) {
      // Faint inner C ring
      alpha = 0.22 * Math.sin((t / 0.16) * Math.PI * 0.5);
      r = 168;
      g = 152;
      b = 128;
    } else if (t < 0.58) {
      // Bright dense B ring with fine ringlets
      const ripple = 0.85 + 0.15 * Math.sin(t * 165) * Math.cos(t * 63);
      alpha = 0.88 * ripple;
      r = 228 + Math.sin(t * 95) * 14;
      g = 204 + Math.sin(t * 95) * 12;
      b = 156 + Math.sin(t * 95) * 10;
    } else if (t < 0.66) {
      // Cassini Division (dark translucent gap)
      alpha = 0.08;
      r = 110;
      g = 100;
      b = 85;
    } else if (t < 0.96) {
      // A ring with Encke gap around t = 0.87
      const encke = Math.abs(t - 0.87) < 0.014 ? 0.18 : 1.0;
      const ripple = 0.88 + 0.12 * Math.sin(t * 190);
      alpha = 0.66 * encke * ripple;
      r = 208;
      g = 188;
      b = 152;
    } else {
      // Outer fade / faint F ring
      alpha = (1 - (t - 0.96) / 0.04) * 0.35;
    }

    ctx.fillStyle = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a smooth radial glow sprite texture for photon pulses, markers, and highlights.
 */
export function createRadialGlowTexture(
  innerColor = '#ffffff',
  midColor = '#38bdf8',
  outerColor = 'rgba(56, 189, 248, 0)',
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.28, midColor);
  grad.addColorStop(1.0, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a crisp glass-pill Simplified Chinese label sprite for planets & annotations.
 */
export function createLabelSprite(
  title: string,
  accentHex = '#38bdf8',
  subtitle?: string,
): { sprite: THREE.Sprite; texture: THREE.CanvasTexture; material: THREE.SpriteMaterial } {
  const canvas = document.createElement('canvas');
  const width = subtitle ? 300 : 220;
  const height = subtitle ? 92 : 64;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const padX = 12;
  const padY = 8;
  const boxW = width - padX * 2;
  const boxH = height - padY * 2;
  const radius = boxH * 0.42;

  ctx.clearRect(0, 0, width, height);

  // Frosted deep-space pill background
  ctx.beginPath();
  ctx.roundRect(padX, padY, boxW, boxH, radius);
  ctx.fillStyle = 'rgba(7, 13, 28, 0.78)';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  // Accent indicator dot
  ctx.beginPath();
  ctx.arc(padX + 24, height / 2, 6, 0, Math.PI * 2);
  ctx.fillStyle = accentHex;
  ctx.fill();

  // Simplified Chinese primary label
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '600 26px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  if (subtitle) {
    ctx.fillText(title, padX + 42, height * 0.37);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 18px "Consolas", "Microsoft YaHei", monospace';
    ctx.fillText(subtitle, padX + 42, height * 0.71);
  } else {
    ctx.fillText(title, padX + 42, height / 2 + 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 25;
  const aspect = width / height;
  const baseScale = subtitle ? 2.5 : 1.75;
  sprite.scale.set(baseScale * aspect, baseScale, 1);

  return { sprite, texture, material };
}
