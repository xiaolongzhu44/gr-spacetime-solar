import * as THREE from 'three';
import {
  gravitationalTimeDilation,
  orbitalTimeDilation,
} from '../../physics/grMath';
import {
  PHYSICS_CONSTANTS,
  SOLAR_BODIES,
  SOLAR_BODY_MAP,
} from '../../physics/solarData';
import type { BodyId, ClockTelemetry } from '../../types/simulation';

const { AU, M_SUN, R_SUN } = PHYSICS_CONSTANTS;

interface ClockBillboard {
  id: 'sun' | 'mercury' | 'earth' | 'jupiter' | 'distant';
  titleZh: string;
  accentColor: string;
  realRate: number;
  offsetPpm: number;
  visualProperAngle: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
  sprite: THREE.Sprite;
}

/**
 * Floating 3D billboard relativistic clock faces comparing proper time rates across
 * gravitational potential depths (Near Sun, Mercury, Earth, Jupiter, Distant Flat Space),
 * plus exact physical `ClockTelemetry[]` computation for all 9 solar system bodies.
 */
export class RelativisticClocks {
  public readonly group = new THREE.Group();

  private readonly billboards: ClockBillboard[] = [];
  private readonly bodyClockStates: Map<
    BodyId,
    {
      nameZh: string;
      properTimeRate: number;
      timeDilationOffsetPpm: number;
      coordinateTimeSec: number;
      properTimeSec: number;
    }
  > = new Map();

  private visualCoordAngle = 0;
  private redrawAccumulator = 0;

  constructor() {
    // 1. Initialize exact physical clock rates for all 9 bodies
    for (const body of SOLAR_BODIES) {
      let rate: number;
      if (body.id === 'sun') {
        rate = gravitationalTimeDilation(R_SUN, M_SUN);
      } else {
        // Combined solar gravitational + orbital special-relativistic time dilation
        rate = orbitalTimeDilation(
          body.semiMajorAxisAU * AU,
          body.meanOrbitalSpeedMs,
          M_SUN,
        );
      }
      this.bodyClockStates.set(body.id, {
        nameZh: body.nameZh,
        properTimeRate: rate,
        timeDilationOffsetPpm: (1 - rate) * 1e6,
        coordinateTimeSec: 0,
        properTimeSec: 0,
      });
    }

    // 2. Build 5 floating 3D billboard clocks at iconic radial depths
    const specs: Array<{
      id: ClockBillboard['id'];
      titleZh: string;
      accentColor: string;
      realRate: number;
    }> = [
      {
        id: 'sun',
        titleZh: '太阳表面钟',
        accentColor: '#f59e0b',
        realRate: this.bodyClockStates.get('sun')!.properTimeRate,
      },
      {
        id: 'mercury',
        titleZh: '水星轨道钟',
        accentColor: '#fb923c',
        realRate: this.bodyClockStates.get('mercury')!.properTimeRate,
      },
      {
        id: 'earth',
        titleZh: '地球轨道钟',
        accentColor: '#38bdf8',
        realRate: this.bodyClockStates.get('earth')!.properTimeRate,
      },
      {
        id: 'jupiter',
        titleZh: '木星轨道钟',
        accentColor: '#a78bfa',
        realRate: this.bodyClockStates.get('jupiter')!.properTimeRate,
      },
      {
        id: 'distant',
        titleZh: '平直空间参考钟',
        accentColor: '#34d399',
        realRate: 1.0,
      },
    ];

    for (const spec of specs) {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 290;
      const ctx = canvas.getContext('2d')!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;

      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(4.1, 4.95, 1);
      sprite.renderOrder = 22;
      this.group.add(sprite);

      const bb: ClockBillboard = {
        id: spec.id,
        titleZh: spec.titleZh,
        accentColor: spec.accentColor,
        realRate: spec.realRate,
        offsetPpm: (1 - spec.realRate) * 1e6,
        visualProperAngle: 0,
        canvas,
        ctx,
        texture,
        material,
        sprite,
      };
      this.drawClockFace(bb, 1.0);
      this.billboards.push(bb);
    }
  }

  /**
   * Compute exaggerated visual clock hand speed so gravitational slowdown is immediately legible
   * while remaining monotonically faithful to the exact Schwarzschild potential depth.
   */
  private computeVisualClockRate(realRate: number, relativisticBoost: number): number {
    if (realRate >= 1) return 1.0;
    const realDelta = 1 - realRate; // e.g., 2.12e-6 at Sun, 3.8e-8 at Mercury
    // Logarithmic + linear blend so even Mercury/Earth show perceptible lag next to distant flat space
    const boostNorm = Math.log10(Math.max(1, relativisticBoost)) / 5; // 0..1
    const amplified =
      realDelta * Math.min(250000, relativisticBoost * 6) +
      Math.pow(realDelta * 1e6, 0.35) * 0.14 * boostNorm;
    return Math.max(0.28, 1 - Math.min(0.72, amplified));
  }

  private drawClockFace(bb: ClockBillboard, visualRate: number): void {
    const { ctx, canvas } = bb;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Translucent dark-glass instrument card
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 20);
    ctx.fillStyle = 'rgba(6, 12, 26, 0.84)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = bb.accentColor;
    ctx.stroke();

    const cx = w / 2;
    const cy = 112;
    const radius = 76;

    // Dial glow ring
    const dialGrad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius);
    dialGrad.addColorStop(0, 'rgba(15, 23, 42, 0.92)');
    dialGrad.addColorStop(1, 'rgba(30, 41, 59, 0.72)');
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = dialGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = bb.accentColor;
    ctx.stroke();

    // 12 hour tick marks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const major = i % 3 === 0;
      const rIn = radius - (major ? 14 : 9);
      const rOut = radius - 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      ctx.lineWidth = major ? 3 : 1.6;
      ctx.strokeStyle = major ? '#e2e8f0' : '#64748b';
      ctx.stroke();
    }

    // Ghost reference coordinate-time hand (distant flat space, faint emerald/cyan)
    if (bb.id !== 'distant') {
      const refA = this.visualCoordAngle - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(refA) * (radius - 16), cy + Math.sin(refA) * (radius - 16));
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Local proper-time hand (solid luminous hand)
    const propA = bb.visualProperAngle - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(propA) * (radius - 14), cy + Math.sin(propA) * (radius - 14));
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = bb.accentColor;
    ctx.stroke();

    // Slow minute hand for tactile watch feel
    const minA = bb.visualProperAngle / 12 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(minA) * (radius - 32), cy + Math.sin(minA) * (radius - 32));
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    // Center hub pin
    ctx.beginPath();
    ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Title in Simplified Chinese
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 22px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText(bb.titleZh, cx, 218);

    // Exact physical slowdown + visual rate indicator
    ctx.font = '600 17px "Consolas", "Microsoft YaHei", monospace';
    if (bb.id === 'distant') {
      ctx.fillStyle = '#34d399';
      ctx.fillText('dτ/dt = 1.000000', cx, 246);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 15px "Microsoft YaHei", sans-serif';
      ctx.fillText('渐近平直基准 (0 ppm)', cx, 268);
    } else {
      ctx.fillStyle = bb.accentColor;
      const ppmText =
        bb.offsetPpm >= 0.1
          ? `-${bb.offsetPpm.toFixed(2)} ppm`
          : `-${bb.offsetPpm.toFixed(4)} ppm`;
      ctx.fillText(`变慢 ${ppmText}`, cx, 246);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 15px "Consolas", "Microsoft YaHei", monospace';
      ctx.fillText(`演示速率 ${(visualRate * 100).toFixed(0)}%`, cx, 268);
    }

    bb.texture.needsUpdate = true;
  }

  /**
   * Advance proper-time accumulators and position/redraw the 3D clock billboards.
   */
  public update(params: {
    dtSim: number;
    dtReal: number;
    visible: boolean;
    relativisticBoost: number;
    getBodyPosition: (id: BodyId) => THREE.Vector3;
  }): void {
    const { dtSim, dtReal, visible, relativisticBoost, getBodyPosition } = params;
    this.group.visible = visible;

    // 1. Advance exact physical proper time for telemetry (scaled in simulation days -> seconds)
    // At timeScale = 1, 1 sim second corresponds to ~11 Earth days (Mercury period 88d / 8s)
    const physicalSimSec = dtSim * (SOLAR_BODY_MAP.mercury.orbitalPeriodDays / SOLAR_BODY_MAP.mercury.visualOrbitalPeriodSec) * PHYSICS_CONSTANTS.SECONDS_PER_DAY;
    for (const entry of this.bodyClockStates.values()) {
      entry.coordinateTimeSec += physicalSimSec;
      entry.properTimeSec += physicalSimSec * entry.properTimeRate;
    }

    // 2. Advance visual watch hands
    const omegaHand = dtSim > 0 ? 1.85 : 0; // ~1 full revolution every 3.4s at timeScale=1
    this.visualCoordAngle = (this.visualCoordAngle + omegaHand * dtSim) % (Math.PI * 24);

    for (const bb of this.billboards) {
      const visualRate = this.computeVisualClockRate(bb.realRate, relativisticBoost);
      bb.visualProperAngle =
        (bb.visualProperAngle + omegaHand * dtSim * visualRate) % (Math.PI * 24);

      // Anchor each billboard above its corresponding celestial body or distant space
      if (bb.id === 'sun') {
        bb.sprite.position.set(5.4, 4.6, -2.5);
      } else if (bb.id === 'distant') {
        bb.sprite.position.set(-34, 5.2, 24);
      } else {
        const pos = getBodyPosition(bb.id);
        const rVis = SOLAR_BODY_MAP[bb.id].visualRadius;
        bb.sprite.position.set(pos.x, pos.y + rVis + 3.4, pos.z);
      }
    }

    // Throttle offscreen 2D canvas redraws to ~15 Hz for ultra-lightweight 60 FPS WebGL rendering
    if (visible) {
      this.redrawAccumulator += dtReal;
      if (this.redrawAccumulator >= 0.065) {
        this.redrawAccumulator = 0;
        for (const bb of this.billboards) {
          const visualRate = this.computeVisualClockRate(bb.realRate, relativisticBoost);
          this.drawClockFace(bb, visualRate);
        }
      }
    }
  }

  public getTelemetryClocks(): ClockTelemetry[] {
    const list: ClockTelemetry[] = [];
    for (const body of SOLAR_BODIES) {
      const st = this.bodyClockStates.get(body.id)!;
      list.push({
        bodyId: body.id,
        nameZh: st.nameZh,
        properTimeRate: st.properTimeRate,
        timeDilationOffsetPpm: st.timeDilationOffsetPpm,
        coordinateTimeSec: st.coordinateTimeSec,
        properTimeSec: st.properTimeSec,
        lagSec: Math.max(0, st.coordinateTimeSec - st.properTimeSec),
      });
    }
    return list;
  }

  public dispose(): void {
    for (const bb of this.billboards) {
      bb.texture.dispose();
      bb.material.dispose();
    }
  }
}
