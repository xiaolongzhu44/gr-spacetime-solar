import * as THREE from 'three';

export interface BadgeOptions {
  text: string;
  subtext?: string;
  accentColor?: string;
  bgColor?: string;
  textColor?: string;
  fontSize?: number;
  scale?: number;
  depthTest?: boolean;
}

/**
 * High-DPI CanvasTexture HUD badge sprite with efficient in-place updates
 * (redraws canvas only when content or accent color changes).
 */
export class HudBadgeSprite {
  public readonly sprite: THREE.Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.SpriteMaterial;
  private lastKey = '';
  private baseScale: number;

  constructor(options: BadgeOptions) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 768;
    this.canvas.height = 144;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context for HUD badge');
    }
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      depthTest: options.depthTest ?? false,
    });

    this.sprite = new THREE.Sprite(this.material);
    this.sprite.renderOrder = 20;
    this.baseScale = options.scale ?? 1.4;

    this.update(options);
  }

  public update(options: BadgeOptions): void {
    const {
      text,
      subtext = '',
      accentColor = '#38bdf8',
      bgColor = 'rgba(6, 12, 26, 0.86)',
      textColor = '#f8fafc',
      fontSize = 30,
      scale = this.baseScale,
    } = options;

    this.baseScale = scale;
    const key = `${text}|${subtext}|${accentColor}|${bgColor}|${textColor}|${fontSize}`;
    if (key === this.lastKey) {
      return;
    }
    this.lastKey = key;

    const ctx = this.ctx;
    const fontFamily =
      '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "JetBrains Mono", system-ui, sans-serif';

    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    const mainW = ctx.measureText(text).width;
    let subW = 0;
    const subFontSize = Math.round(fontSize * 0.72);
    if (subtext) {
      ctx.font = `500 ${subFontSize}px ${fontFamily}`;
      subW = ctx.measureText(subtext).width;
    }

    const padX = 28;
    const padY = subtext ? 18 : 16;
    const maxAllowedTextW = this.canvas.width - padX * 2 - 24;
    const textW = Math.min(maxAllowedTextW, Math.max(mainW, subW));
    const boxW = Math.min(this.canvas.width - 12, Math.max(170, textW + padX * 2));
    const boxH = subtext ? fontSize + subFontSize + padY * 2 + 8 : fontSize + padY * 2;

    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    const x0 = (cw - boxW) * 0.5;
    const y0 = (ch - boxH) * 0.5;
    const radius = 16;

    // Outer subtle glow
    ctx.save();
    ctx.shadowColor = accentColor;
    ctx.shadowBlur = 14;
    ctx.fillStyle = bgColor;
    drawRoundedRect(ctx, x0, y0, boxW, boxH, radius);
    ctx.fill();
    ctx.restore();

    // Crisp border
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, x0, y0, boxW, boxH, radius);
    ctx.stroke();

    // Left accent bar
    ctx.fillStyle = accentColor;
    drawRoundedRect(ctx, x0 + 8, y0 + 10, 6, boxH - 20, 3);
    ctx.fill();

    // Main text (auto-clamped maxWidth so long Chinese subtitles never clip)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    if (subtext) {
      ctx.fillText(text, cw * 0.5 + 3, ch * 0.5 - subFontSize * 0.52, maxAllowedTextW);
      ctx.fillStyle = accentColor;
      ctx.font = `600 ${subFontSize}px ${fontFamily}`;
      ctx.fillText(subtext, cw * 0.5 + 3, ch * 0.5 + fontSize * 0.56, maxAllowedTextW);
    } else {
      ctx.fillText(text, cw * 0.5 + 3, ch * 0.5 + 1, maxAllowedTextW);
    }

    this.texture.needsUpdate = true;

    const aspect = cw / ch;
    this.sprite.scale.set(scale * aspect * 0.36, scale * 0.36, 1);
  }

  public dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}

/**
 * Animated glowing analog clock sprite for visualizing gravitational time dilation.
 */
export class MiniClockSprite {
  public readonly sprite: THREE.Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly material: THREE.SpriteMaterial;
  private readonly accentColor: string;
  private lastBucket = -1;

  constructor(accentColor: string, scale = 0.72) {
    this.accentColor = accentColor;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 128;
    this.canvas.height = 128;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context for clock sprite');
    }
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });
    this.sprite = new THREE.Sprite(this.material);
    this.sprite.scale.set(scale, scale, 1);
    this.sprite.renderOrder = 18;
    this.setPhase(0);
  }

  public setPhase(radians: number): void {
    // Quantize to 60 visual positions per revolution to reduce redundant uploads
    const normalized = ((radians % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const bucket = Math.floor((normalized / (Math.PI * 2)) * 60);
    if (bucket === this.lastBucket) return;
    this.lastBucket = bucket;

    const ctx = this.ctx;
    const cx = 64;
    const cy = 64;
    const r = 46;
    ctx.clearRect(0, 0, 128, 128);

    // Dial background
    ctx.save();
    ctx.shadowColor = this.accentColor;
    ctx.shadowBlur = 12;
    ctx.fillStyle = 'rgba(6, 12, 28, 0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Rim
    ctx.strokeStyle = this.accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    // 12 hour ticks
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rIn = i % 3 === 0 ? r - 11 : r - 7;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * rIn, cy - Math.cos(a) * rIn);
      ctx.lineTo(cx + Math.sin(a) * (r - 2), cy - Math.cos(a) * (r - 2));
      ctx.stroke();
    }

    // Fast hand
    const angle = (bucket / 60) * Math.PI * 2;
    ctx.strokeStyle = this.accentColor;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(angle) * (r - 12), cy - Math.cos(angle) * (r - 12));
    ctx.stroke();

    // Slow hand (1/6 speed)
    const slowAngle = angle / 6;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(slowAngle) * (r - 22), cy - Math.cos(slowAngle) * (r - 22));
    ctx.stroke();

    // Center hub
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Create a soft radial glow texture for particles, beacons, and thruster cores.
 */
export function createGlowTexture(innerHex = '#ffffff', midHex = '#38bdf8'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.28, midHex);
    grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sleek 3D vector arrow with cylinder shaft + cone tip, reusable without per-frame allocations.
 */
export class VectorArrow3D {
  public readonly group: THREE.Group;
  private readonly shaft: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly shaftRadius: number;
  private readonly headRadius: number;
  private readonly headLengthRatio: number;
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(color: number, shaftRadius = 0.036, headRadius = 0.095, headLengthRatio = 0.28) {
    this.shaftRadius = shaftRadius;
    this.headRadius = headRadius;
    this.headLengthRatio = headLengthRatio;

    this.material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.3,
    });

    const shaftGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, 1, 12);
    shaftGeo.translate(0, 0.5, 0);
    this.shaft = new THREE.Mesh(shaftGeo, this.material);

    const headGeo = new THREE.ConeGeometry(headRadius, 1, 16);
    headGeo.translate(0, 0.5, 0);
    this.head = new THREE.Mesh(headGeo, this.material);

    this.group = new THREE.Group();
    this.group.add(this.shaft, this.head);
  }

  public setColor(color: number): void {
    this.material.color.setHex(color);
    this.material.emissive.setHex(color);
  }

  public setOriginAndVector(origin: THREE.Vector3, vec: THREE.Vector3): void {
    const len = vec.length();
    if (len < 1e-4) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.copy(origin);

    this.tmpDir.copy(vec).multiplyScalar(1 / len);
    if (this.tmpDir.y < -0.9999) {
      this.tmpQuat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    } else {
      this.tmpQuat.setFromUnitVectors(this.up, this.tmpDir);
    }
    this.group.quaternion.copy(this.tmpQuat);

    const headLen = Math.min(len * 0.45, Math.max(this.headRadius * 2.1, len * this.headLengthRatio));
    const shaftLen = Math.max(0.001, len - headLen);

    this.shaft.scale.set(1, shaftLen, 1);
    this.head.position.set(0, shaftLen, 0);
    this.head.scale.set(1, headLen, 1);
  }

  public setEndpoints(from: THREE.Vector3, to: THREE.Vector3): void {
    this.tmpDir.subVectors(to, from);
    this.setOriginAndVector(from, this.tmpDir);
  }

  public getRadius(): number {
    return this.shaftRadius;
  }

  public dispose(): void {
    this.shaft.geometry.dispose();
    this.head.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Create a deep-space multi-colored starfield background.
 */
export function createStarfield(count = 1400, minR = 32, maxR = 95): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color('#e2e8f0'),
    new THREE.Color('#bae6fd'),
    new THREE.Color('#fde68a'),
    new THREE.Color('#c7d2fe'),
  ];

  // Deterministic pseudo-random sequence for crisp visual stability
  let seed = 133791;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const r = minR + rand() * (maxR - minR);
    const sqrtTerm = Math.sqrt(Math.max(0, 1 - u * u));

    positions[i * 3] = r * sqrtTerm * Math.cos(phi);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sqrtTerm * Math.sin(phi);

    const c = palette[Math.floor(rand() * palette.length)];
    const brightness = 0.55 + rand() * 0.45;
    colors[i * 3] = c.r * brightness;
    colors[i * 3 + 1] = c.g * brightness;
    colors[i * 3 + 2] = c.b * brightness;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.24,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    sizeAttenuation: true,
    depthWrite: false,
  });

  return new THREE.Points(geometry, material);
}

/**
 * Recursively dispose all geometries, materials, and attached textures in a Three.js hierarchy.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const meshLike = obj as THREE.Mesh | THREE.Line | THREE.Points | THREE.Sprite;
    if ('geometry' in meshLike && meshLike.geometry) {
      meshLike.geometry.dispose();
    }
    if ('material' in meshLike && meshLike.material) {
      const mats = Array.isArray(meshLike.material) ? meshLike.material : [meshLike.material];
      for (const mat of mats) {
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}
