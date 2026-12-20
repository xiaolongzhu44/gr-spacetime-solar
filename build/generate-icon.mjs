/**
 * Pure Node.js generator for multi-size Windows icon (build/icon.ico)
 * and 256x256 PNG (build/icon.png) — zero external dependencies.
 *
 * Depicts a luminous golden Sun suspended in a glowing cyan Flamm's paraboloid
 * spacetime curvature funnel against a deep cosmic obsidian backdrop (#040711).
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------- Pure PNG encoder (RGBA, 8-bit, color type 6) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Multi-size PNG-in-ICO packer ----------

function encodeICO(entries) {
  // entries: Array<{ size: number, png: Buffer }>
  const count = entries.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + count * dirEntrySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (ICO)
  header.writeUInt16LE(count, 4);

  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(dirEntrySize);
    dir[0] = size >= 256 ? 0 : size; // width (0 means 256)
    dir[1] = size >= 256 ? 0 : size; // height (0 means 256)
    dir[2] = 0; // color palette count
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // color planes
    dir.writeUInt16LE(32, 6); // bits per pixel
    dir.writeUInt32LE(png.length, 8); // image data size
    dir.writeUInt32LE(offset, 12); // image data offset
    offset += png.length;
    dirBuffers.push(dir);
    dataBuffers.push(png);
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

// ---------- Procedural Vector-like Renderer (SSAA) ----------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  let t = lenSq > 1e-9 ? (wx * vx + wy * vy) / lenSq : 0;
  t = clamp(t, 0, 1);
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

// Project a 3D point on the Flamm's paraboloid funnel onto normalized [-1, 1] icon coordinates
function projectFunnel(x3, y3, z3) {
  // Elevated 3D view looking into the spacetime gravity well
  const tilt = 0.56; // ~32 deg pitch
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const yp = y3 * cosT - z3 * sinT;
  const zp = y3 * sinT + z3 * cosT;

  const camDist = 3.4;
  const persp = camDist / (camDist - zp * 0.52);

  return {
    x: x3 * persp,
    y: -yp * persp - 0.04, // centered nicely inside rounded tile
    depth: zp,
  };
}

// Build geometry segments for the cyan spacetime curvature funnel
function buildSpacetimeSegments(size) {
  const segments = [];
  const funnelDepth = (r) => {
    // Smooth Flamm-like paraboloid gravity well centered inside the badge
    return -0.78 / Math.sqrt(r * r + 0.16) + 0.56;
  };

  // Concentric latitude rings (outermost ring cleanly bounds all radial meridians)
  const ringRadii = size <= 24 ? [0.24, 0.52, 0.82] : [0.20, 0.36, 0.53, 0.70, 0.86];
  const rMin = ringRadii[0];
  const rMax = ringRadii[ringRadii.length - 1];
  const ringSteps = 56;
  for (let ri = 0; ri < ringRadii.length; ri++) {
    const r = ringRadii[ri];
    const y3 = funnelDepth(r);
    const heat = clamp(1 - (r - rMin) / (rMax - rMin), 0, 1); // hotter near well throat
    for (let i = 0; i < ringSteps; i++) {
      const a0 = (i / ringSteps) * Math.PI * 2;
      const a1 = ((i + 1) / ringSteps) * Math.PI * 2;
      const p0 = projectFunnel(Math.cos(a0) * r, y3, Math.sin(a0) * r);
      const p1 = projectFunnel(Math.cos(a1) * r, y3, Math.sin(a1) * r);
      segments.push({
        ax: p0.x,
        ay: p0.y,
        bx: p1.x,
        by: p1.y,
        heat,
        weight: ri === 0 ? 1.15 : ri === ringRadii.length - 1 ? 1.05 : 0.9,
      });
    }
  }

  // Radial meridian curves descending cleanly from outer ring to inner throat ring
  const radialCount = size <= 24 ? 8 : 12;
  const radialSteps = 16;
  for (let k = 0; k < radialCount; k++) {
    const angle = (k / radialCount) * Math.PI * 2 + Math.PI / radialCount;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    for (let s = 0; s < radialSteps; s++) {
      const t0 = s / radialSteps;
      const t1 = (s + 1) / radialSteps;
      const r0 = rMin + (rMax - rMin) * t0;
      const r1 = rMin + (rMax - rMin) * t1;
      const p0 = projectFunnel(ca * r0, funnelDepth(r0), sa * r0);
      const p1 = projectFunnel(ca * r1, funnelDepth(r1), sa * r1);
      const heat = clamp(1 - (t0 + t1) * 0.5, 0, 1);
      segments.push({
        ax: p0.x,
        ay: p0.y,
        bx: p1.x,
        by: p1.y,
        heat,
        weight: 0.86,
      });
    }
  }

  return segments;
}

// Signed distance to a rounded square in [-1, 1]^2
function sdRoundedBox(x, y, bx, by, r) {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const segments = buildSpacetimeSegments(size);

  // Adaptive supersampling & line thickness so 16px and 256px both look razor sharp
  const ss = size <= 32 ? 3 : 2;
  const baseLineWidth = size <= 16 ? 0.055 : size <= 32 ? 0.036 : size <= 64 ? 0.024 : 0.017;
  const glowWidth = baseLineWidth * 2.9;

  // Sun position hovering above the deep gravity well center
  const sunX = 0.0;
  const sunY = -0.22;
  const sunRadius = size <= 24 ? 0.25 : 0.22;

  // Accent orbiting planet (Earth-like cyan-blue marble on upper-right rim)
  const planetX = 0.54;
  const planetY = -0.44;
  const planetRadius = size <= 24 ? 0.075 : 0.062;

  // Subtle background stars
  const stars = [
    { x: -0.68, y: -0.64, r: 0.022, b: 0.9 },
    { x: 0.69, y: -0.62, r: 0.018, b: 0.8 },
    { x: -0.52, y: -0.74, r: 0.014, b: 0.65 },
    { x: 0.36, y: -0.72, r: 0.015, b: 0.7 },
    { x: -0.74, y: -0.34, r: 0.014, b: 0.55 },
  ];

  // Precompute segment bounding boxes for fast pixel rejection
  const pad = glowWidth * 1.4;
  const segBounds = segments.map((s) => ({
    ...s,
    minX: Math.min(s.ax, s.bx) - pad,
    maxX: Math.max(s.ax, s.bx) + pad,
    minY: Math.min(s.ay, s.by) - pad,
    maxY: Math.max(s.ay, s.by) + pad,
  }));

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = ((px + (sx + 0.5) / ss) / size) * 2 - 1;
          const v = ((py + (sy + 0.5) / ss) / size) * 2 - 1;

          // Rounded cosmic badge silhouette
          const boxDist = sdRoundedBox(u, v, 0.94, 0.94, 0.24);
          const aaEdge = 2.0 / size;
          const alphaMask = 1 - smoothstep(-aaEdge, aaEdge, boxDist);

          if (alphaMask <= 0.001) {
            continue;
          }

          // Deep obsidian-cosmos gradient backdrop
          const bgRad = Math.hypot(u, v + 0.1);
          let r = 4 + 14 * Math.exp(-bgRad * bgRad * 1.5);
          let g = 7 + 24 * Math.exp(-bgRad * bgRad * 1.3);
          let b = 17 + 44 * Math.exp(-bgRad * bgRad * 1.15);

          // Subtle cyan-blue inner nebula glow around the gravity well
          const wellGlow = Math.exp(-((u * u) / 0.55 + ((v - 0.14) * (v - 0.14)) / 0.35));
          r += 8 * wellGlow;
          g += 36 * wellGlow;
          b += 68 * wellGlow;

          // Stars (only visible on >=32px for clarity)
          if (size >= 32) {
            for (const st of stars) {
              const d = Math.hypot(u - st.x, v - st.y);
              if (d < st.r * 2.5) {
                const intensity = Math.exp(-(d * d) / (st.r * st.r)) * st.b;
                r += 210 * intensity;
                g += 235 * intensity;
                b += 255 * intensity;
              }
            }
          }

          // Accumulate glowing Flamm's paraboloid spacetime grid
          let gridCore = 0;
          let gridGlow = 0;
          let gridHeat = 0;

          for (let i = 0; i < segBounds.length; i++) {
            const seg = segBounds[i];
            if (u < seg.minX || u > seg.maxX || v < seg.minY || v > seg.maxY) {
              continue;
            }
            const d = distToSegment(u, v, seg.ax, seg.ay, seg.bx, seg.by);
            const lw = baseLineWidth * seg.weight;
            const gw = glowWidth * seg.weight;

            if (d < gw) {
              const core = (1 - smoothstep(lw * 0.35, lw, d)) * 0.95;
              const halo = Math.exp(-(d * d) / (gw * gw * 0.22)) * 0.42;
              const contrib = core + halo;
              if (contrib > gridCore + gridGlow) {
                gridHeat = seg.heat;
              }
              gridCore = Math.max(gridCore, core);
              gridGlow = Math.max(gridGlow, halo);
            }
          }

          // Clip grid softly near outer badge border
          const innerMask = 1 - smoothstep(-0.07, -0.01, boxDist);
          gridCore *= innerMask;
          gridGlow *= innerMask;

          // Cyan outer grid -> warm violet-gold near the gravity well throat
          const cr = 34 + 195 * gridHeat * gridHeat;
          const cg = 211 - 35 * gridHeat + 20 * (1 - gridHeat);
          const cb = 245 - 110 * gridHeat * gridHeat;

          r += cr * (gridCore * 0.92 + gridGlow * 0.55);
          g += cg * (gridCore * 0.92 + gridGlow * 0.55);
          b += cb * (gridCore * 0.92 + gridGlow * 0.55);

          // Orbiting planet accent (skipped on 16px to avoid visual clutter)
          if (size >= 24) {
            const pd = Math.hypot(u - planetX, v - planetY);
            if (pd < planetRadius * 2.4) {
              const pHalo = Math.exp(-(pd * pd) / (planetRadius * planetRadius * 1.4)) * 0.55;
              r += 60 * pHalo;
              g += 190 * pHalo;
              b += 255 * pHalo;
              if (pd < planetRadius) {
                // Lit from the Sun (bottom-left direction)
                const nx = (u - planetX) / planetRadius;
                const ny = (v - planetY) / planetRadius;
                const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
                const lx = -0.65;
                const ly = 0.35;
                const lz = 0.67;
                const diff = clamp(nx * lx + ny * ly + nz * lz, 0.15, 1.0);
                const pEdge = 1 - smoothstep(planetRadius - aaEdge, planetRadius + aaEdge * 0.5, pd);
                const pr = 56 * diff + 25;
                const pg = 185 * diff + 35;
                const pb = 250 * diff + 15;
                r = r * (1 - pEdge) + pr * pEdge;
                g = g * (1 - pEdge) + pg * pEdge;
                b = b * (1 - pEdge) + pb * pEdge;
              }
            }
          }

          // Luminous Golden Sun (corona + blazing photosphere)
          const sd = Math.hypot(u - sunX, v - sunY);
          // Wide warm golden corona
          const corona1 = Math.exp(-(sd * sd) / (sunRadius * sunRadius * 3.8));
          const corona2 = Math.exp(-(sd * sd) / (sunRadius * sunRadius * 1.45));
          r += 255 * corona1 * 0.42 + 255 * corona2 * 0.65;
          g += 145 * corona1 * 0.42 + 195 * corona2 * 0.65;
          b += 25 * corona1 * 0.35 + 55 * corona2 * 0.55;

          // Solid glowing Sun sphere with limb darkening -> molten gold rim
          if (sd < sunRadius + aaEdge) {
            const sEdge = 1 - smoothstep(sunRadius - aaEdge, sunRadius + aaEdge, sd);
            const normR = clamp(sd / sunRadius, 0, 1);
            const centerBright = Math.pow(1 - normR * normR, 0.45);
            const sr = 255;
            const sg = 158 + 95 * centerBright;
            const sb = 32 + 198 * Math.pow(centerBright, 1.8);
            r = r * (1 - sEdge) + sr * sEdge;
            g = g * (1 - sEdge) + sg * sEdge;
            b = b * (1 - sEdge) + sb * sEdge;
          }

          // Sleek subtle glowing cyan rim border around the rounded badge
          const rimWidth = size <= 24 ? 0.055 : 0.028;
          const rimDist = Math.abs(boxDist + rimWidth * 0.55);
          const rim = (1 - smoothstep(0, rimWidth, rimDist)) * 0.72;
          r += 48 * rim;
          g += 195 * rim;
          b += 245 * rim;

          accR += clamp(r, 0, 255) * alphaMask;
          accG += clamp(g, 0, 255) * alphaMask;
          accB += clamp(b, 0, 255) * alphaMask;
          accA += alphaMask;
        }
      }

      const samples = ss * ss;
      const outA = accA / samples;
      const idx = (py * size + px) * 4;
      if (outA > 1e-4) {
        rgba[idx] = Math.round(clamp(accR / accA, 0, 255));
        rgba[idx + 1] = Math.round(clamp(accG / accA, 0, 255));
        rgba[idx + 2] = Math.round(clamp(accB / accA, 0, 255));
        rgba[idx + 3] = Math.round(clamp(outA * 255, 0, 255));
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return rgba;
}

// ---------- Main ----------

const sizes = [16, 32, 48, 64, 128, 256];
const entries = [];

for (const size of sizes) {
  const rgba = renderIcon(size);
  const png = encodePNG(size, size, rgba);
  entries.push({ size, png });
  if (size === 256) {
    const pngPath = path.join(__dirname, 'icon.png');
    fs.writeFileSync(pngPath, png);
    console.log(`Generated ${pngPath} (${png.length} bytes)`);
  }
}

const icoBuf = encodeICO(entries);
const icoPath = path.join(__dirname, 'icon.ico');
fs.writeFileSync(icoPath, icoBuf);
console.log(
  `Generated ${icoPath} (${icoBuf.length} bytes, sizes: ${sizes.join('/')})`
);
