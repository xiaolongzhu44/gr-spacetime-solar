import * as THREE from 'three';
import {
  computeChristoffelGeodesicTerms,
  evaluateGeodesicSurfacePoint,
  freeFallHeightAtTime,
  freeFallTotalTime,
  sampleFreeFallGeodesicWorldline,
  sampleGroundWorldline,
} from '../../physics/grMath';
import { PHYSICS_CONSTANTS } from '../../physics/solarData';
import type { Vec3 } from '../../types/simulation';
import {
  HudBadgeSprite,
  MiniClockSprite,
  VectorArrow3D,
  createGlowTexture,
  disposeObject3D,
} from './labelUtils';

const H0 = 10.0;
const G_ACCEL = PHYSICS_CONSTANTS.G_EARTH;
const TOTAL_T = freeFallTotalTime(H0, G_ACCEL);
const VISUAL_HEIGHT_SPAN = 7.0;

const SURFACE_U_SEGS = 48; // time segments
const SURFACE_V_SEGS = 32; // height segments
const WORLDLINE_SEGS = 72;

function toThree(v: Vec3, out: THREE.Vector3): THREE.Vector3 {
  return out.set(v.x, v.y, v.z);
}

/**
 * Helper to create a dynamic flat ribbon mesh along a 3D polyline (zero allocations on update).
 */
function createRibbonMesh(segments: number, color: number, emissive: number): {
  mesh: THREE.Mesh;
  positions: Float32Array;
} {
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  return { mesh, positions };
}

/**
 * Update a ribbon buffer in-place from a list of 3D centerline points.
 */
function updateRibbonFromPoints(
  pts: Vec3[],
  positions: Float32Array,
  halfWidth: number,
  geo: THREE.BufferGeometry,
): void {
  const n = pts.length;
  const pPrev = new THREE.Vector3();
  const pCurr = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const refAxis = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i < n; i++) {
    toThree(pts[i], pCurr);
    toThree(pts[Math.max(0, i - 1)], pPrev);
    toThree(pts[Math.min(n - 1, i + 1)], pNext);

    tangent.subVectors(pNext, pPrev);
    if (tangent.lengthSq() < 1e-10) {
      tangent.set(1, 0, 0);
    } else {
      tangent.normalize();
    }

    side.crossVectors(tangent, refAxis);
    if (side.lengthSq() < 1e-6) {
      side.set(0, 1, 0);
    } else {
      side.normalize();
    }
    side.multiplyScalar(halfWidth);

    // Slight forward Z offset (+0.03) so ribbon sits crisply above the translucent sheet
    const zLift = 0.035;
    const idx = i * 6;
    positions[idx] = pCurr.x - side.x;
    positions[idx + 1] = pCurr.y - side.y;
    positions[idx + 2] = pCurr.z - side.z + zLift;

    positions[idx + 3] = pCurr.x + side.x;
    positions[idx + 4] = pCurr.y + side.y;
    positions[idx + 5] = pCurr.z + side.z + zLift;
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Experiment B: 测地线如何变成自由落体重力加速度 (Free-Fall Geodesic Spacetime Lab).
 */
export class GeodesicSpacetimeExperiment {
  public readonly root: THREE.Group;

  // Curved / morphing spacetime sheet & coordinate grid
  private readonly sheetMesh: THREE.Mesh;
  private readonly sheetPositions: Float32Array;
  private readonly sheetColors: Float32Array;
  private readonly hGridLines: THREE.Line[] = [];
  private readonly tGridLines: THREE.Line[] = [];

  // Free-fall geodesic worldline (golden-amber)
  private readonly geodesicRibbon: THREE.Mesh;
  private readonly geodesicRibbonPos: Float32Array;
  private readonly geodesicCoreLine: THREE.Line;
  private readonly geodesicCorePos: Float32Array;
  private readonly fallingMarker: THREE.Group;

  // Ground observer worldline (cyan-emerald)
  private readonly groundGroup: THREE.Group;
  private readonly groundRibbon: THREE.Mesh;
  private readonly groundRibbonPos: Float32Array;
  private readonly groundCoreLine: THREE.Line;
  private readonly groundCorePos: Float32Array;
  private readonly groundMarker: THREE.Group;
  private readonly groundNormalArrow: VectorArrow3D;

  // Christoffel & tangent vectors
  private readonly tangentArrow: VectorArrow3D;
  private readonly christoffelArrow: VectorArrow3D;

  // Mini gravitational time-dilation clocks along top (h=10m) vs bottom (h=0m)
  private readonly topClocks: MiniClockSprite[] = [];
  private readonly bottomClocks: MiniClockSprite[] = [];
  private readonly clockFractions = [0.16, 0.5, 0.84];

  // Synchronized 1D vertical drop column on the left
  private readonly dropColumnGroup: THREE.Group;
  private readonly ghostSphere: THREE.Group;
  private readonly ghostTrailLine: THREE.Line;
  private readonly ghostTrailPos: Float32Array;
  private readonly connectorLine: THREE.Line;
  private readonly connectorPos: Float32Array;

  // Floating HUD badges
  private readonly modeTitleBadge: HudBadgeSprite;
  private readonly fallAccelBadge: HudBadgeSprite;
  private readonly groundAccelBadge: HudBadgeSprite;
  private readonly christoffelBadge: HudBadgeSprite;
  private readonly topClockLabel: HudBadgeSprite;
  private readonly bottomClockLabel: HudBadgeSprite;
  private readonly drop1dLabel: HudBadgeSprite;
  private readonly timeAxisLabel: HudBadgeSprite;

  // Internal cached state
  private lastMorph = -1;
  private clockPhaseTop = 0;
  private clockPhaseBottom = 0;

  constructor() {
    this.root = new THREE.Group();

    // ------------------------------------------------------------------
    // 1. Curved (h, t) Spacetime Sheet Mesh with Time-Dilation Vertex Colors
    // ------------------------------------------------------------------
    const vertCount = (SURFACE_U_SEGS + 1) * (SURFACE_V_SEGS + 1);
    this.sheetPositions = new Float32Array(vertCount * 3);
    this.sheetColors = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let iu = 0; iu < SURFACE_U_SEGS; iu++) {
      for (let iv = 0; iv < SURFACE_V_SEGS; iv++) {
        const a = iu * (SURFACE_V_SEGS + 1) + iv;
        const b = (iu + 1) * (SURFACE_V_SEGS + 1) + iv;
        const c = (iu + 1) * (SURFACE_V_SEGS + 1) + (iv + 1);
        const d = iu * (SURFACE_V_SEGS + 1) + (iv + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    // Color gradient along altitude h: slower clock near ground (deep indigo-violet) -> faster clock higher up (bright cyan-teal)
    const cBottom = new THREE.Color('#4c1d95'); // slower time near ground h = 0
    const cMid = new THREE.Color('#1d4ed8');
    const cTop = new THREE.Color('#06b6d4'); // faster time higher up h = 10m
    const tmpCol = new THREE.Color();

    for (let iu = 0; iu <= SURFACE_U_SEGS; iu++) {
      for (let iv = 0; iv <= SURFACE_V_SEGS; iv++) {
        const fracH = iv / SURFACE_V_SEGS;
        if (fracH < 0.5) {
          tmpCol.lerpColors(cBottom, cMid, fracH * 2);
        } else {
          tmpCol.lerpColors(cMid, cTop, (fracH - 0.5) * 2);
        }
        const idx = (iu * (SURFACE_V_SEGS + 1) + iv) * 3;
        this.sheetColors[idx] = tmpCol.r;
        this.sheetColors[idx + 1] = tmpCol.g;
        this.sheetColors[idx + 2] = tmpCol.b;
      }
    }

    const sheetGeo = new THREE.BufferGeometry();
    sheetGeo.setAttribute('position', new THREE.BufferAttribute(this.sheetPositions, 3));
    sheetGeo.setAttribute('color', new THREE.BufferAttribute(this.sheetColors, 3));
    sheetGeo.setIndex(indices);

    const sheetMat = new THREE.MeshPhongMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      shininess: 40,
      depthWrite: false,
    });
    this.sheetMesh = new THREE.Mesh(sheetGeo, sheetMat);
    this.sheetMesh.renderOrder = 1;
    this.root.add(this.sheetMesh);

    // Constant-height grid lines (h = 0, 2, 4, 6, 8, 10 m)
    const hLineCount = 6;
    for (let i = 0; i < hLineCount; i++) {
      const fracH = i / (hLineCount - 1);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array((SURFACE_U_SEGS + 1) * 3), 3),
      );
      const lineColor = new THREE.Color().lerpColors(
        new THREE.Color('#a78bfa'),
        new THREE.Color('#38bdf8'),
        fracH,
      );
      const mat = new THREE.LineBasicMaterial({
        color: lineColor,
        transparent: true,
        opacity: i === 0 || i === hLineCount - 1 ? 0.78 : 0.42,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 3;
      this.hGridLines.push(line);
      this.root.add(line);
    }

    // Constant-time slice lines (11 slices across [0, T])
    const tLineCount = 11;
    for (let i = 0; i < tLineCount; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array((SURFACE_V_SEGS + 1) * 3), 3),
      );
      const mat = new THREE.LineBasicMaterial({
        color: i === 0 || i === tLineCount - 1 ? 0x7dd3fc : 0x64748b,
        transparent: true,
        opacity: i === 0 || i === tLineCount - 1 ? 0.72 : 0.36,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 3;
      this.tGridLines.push(line);
      this.root.add(line);
    }

    // ------------------------------------------------------------------
    // 2. Free-Fall Geodesic Worldline (Golden-Amber Straight Geodesic -> Parabola)
    // ------------------------------------------------------------------
    const geoRibbon = createRibbonMesh(WORLDLINE_SEGS, 0xfbbf24, 0xf59e0b);
    this.geodesicRibbon = geoRibbon.mesh;
    this.geodesicRibbonPos = geoRibbon.positions;
    this.root.add(this.geodesicRibbon);

    this.geodesicCorePos = new Float32Array((WORLDLINE_SEGS + 1) * 3);
    const geoCoreGeo = new THREE.BufferGeometry();
    geoCoreGeo.setAttribute('position', new THREE.BufferAttribute(this.geodesicCorePos, 3));
    this.geodesicCoreLine = new THREE.Line(
      geoCoreGeo,
      new THREE.LineBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0.98 }),
    );
    this.geodesicCoreLine.renderOrder = 7;
    this.root.add(this.geodesicCoreLine);

    // Moving glowing golden sphere (falling apple / test mass)
    this.fallingMarker = new THREE.Group();
    const fallSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 28, 28),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.4,
      }),
    );
    this.fallingMarker.add(fallSphere);
    const fallHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#fef9c3', '#f59e0b'),
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    fallHalo.scale.set(1.15, 1.15, 1);
    this.fallingMarker.add(fallHalo);
    this.root.add(this.fallingMarker);

    // ------------------------------------------------------------------
    // 3. Ground Observer Worldline (Cyan-Emerald Upward-Accelerating Curve)
    // ------------------------------------------------------------------
    this.groundGroup = new THREE.Group();
    this.root.add(this.groundGroup);

    const gRibbon = createRibbonMesh(WORLDLINE_SEGS, 0x22d3ee, 0x06b6d4);
    this.groundRibbon = gRibbon.mesh;
    this.groundRibbonPos = gRibbon.positions;
    this.groundGroup.add(this.groundRibbon);

    this.groundCorePos = new Float32Array((WORLDLINE_SEGS + 1) * 3);
    const gCoreGeo = new THREE.BufferGeometry();
    gCoreGeo.setAttribute('position', new THREE.BufferAttribute(this.groundCorePos, 3));
    this.groundCoreLine = new THREE.Line(
      gCoreGeo,
      new THREE.LineBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.95 }),
    );
    this.groundCoreLine.renderOrder = 7;
    this.groundGroup.add(this.groundCoreLine);

    this.groundMarker = new THREE.Group();
    const gSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0891b2,
        emissiveIntensity: 0.8,
        roughness: 0.25,
        metalness: 0.35,
      }),
    );
    this.groundMarker.add(gSphere);
    this.groundGroup.add(this.groundMarker);

    // Upward normal-force vector (+1.00 g) on the ground observer
    this.groundNormalArrow = new VectorArrow3D(0x22d3ee, 0.045, 0.12);
    this.groundGroup.add(this.groundNormalArrow.group);

    // ------------------------------------------------------------------
    // 4. Parallel-Transported 4-Velocity Tangent & Christoffel Vectors
    // ------------------------------------------------------------------
    this.tangentArrow = new VectorArrow3D(0xfef08a, 0.048, 0.13);
    this.christoffelArrow = new VectorArrow3D(0xf43f5e, 0.046, 0.125);
    this.root.add(this.tangentArrow.group, this.christoffelArrow.group);

    // ------------------------------------------------------------------
    // 5. Mini Gravitational Time-Dilation Clocks (Top vs Bottom Edges)
    // ------------------------------------------------------------------
    for (let i = 0; i < this.clockFractions.length; i++) {
      const topClock = new MiniClockSprite('#38bdf8', 0.68);
      const botClock = new MiniClockSprite('#c084fc', 0.68);
      this.topClocks.push(topClock);
      this.bottomClocks.push(botClock);
      this.root.add(topClock.sprite, botClock.sprite);
    }

    // ------------------------------------------------------------------
    // 6. Synchronized 1D Vertical Drop Column (Left Comparison Axis)
    // ------------------------------------------------------------------
    this.dropColumnGroup = new THREE.Group();
    const colX = -7.25;
    this.root.add(this.dropColumnGroup);

    // Sleek vertical glass altitude rail from h = 0 (-3.5) to h = 10 (+3.5)
    const railGeo = new THREE.CylinderGeometry(0.032, 0.032, VISUAL_HEIGHT_SPAN + 0.2, 12);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
    });
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(colX, 0, 0);
    this.dropColumnGroup.add(rail);

    // Ground disc at bottom of 1D drop column
    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.62, 0.08, 24),
      new THREE.MeshStandardMaterial({
        color: 0x0e7490,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.5,
      }),
    );
    baseDisc.position.set(colX, -VISUAL_HEIGHT_SPAN * 0.5 - 0.04, 0);
    this.dropColumnGroup.add(baseDisc);

    // Meter tick rings at h = 0, 2, 4, 6, 8, 10 m
    const tickGeo = new THREE.BoxGeometry(0.32, 0.025, 0.04);
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    for (let hm = 0; hm <= 10; hm += 2) {
      const ty = (hm / H0 - 0.5) * VISUAL_HEIGHT_SPAN;
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.position.set(colX + 0.14, ty, 0);
      this.dropColumnGroup.add(tick);
    }

    // Ghost sphere dropping in 1D synchronized with 2D spacetime worldline
    this.ghostSphere = new THREE.Group();
    const gBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 24, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.75,
        transparent: true,
        opacity: 0.92,
      }),
    );
    this.ghostSphere.add(gBall);
    this.dropColumnGroup.add(this.ghostSphere);

    this.ghostTrailPos = new Float32Array(2 * 3);
    const ghostTrailGeo = new THREE.BufferGeometry();
    ghostTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.ghostTrailPos, 3));
    this.ghostTrailLine = new THREE.Line(
      ghostTrailGeo,
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.6 }),
    );
    this.dropColumnGroup.add(this.ghostTrailLine);

    // Dashed projection line connecting 1D vertical drop sphere to 2D spacetime sphere
    this.connectorPos = new Float32Array(2 * 3);
    const connGeo = new THREE.BufferGeometry();
    connGeo.setAttribute('position', new THREE.BufferAttribute(this.connectorPos, 3));
    this.connectorLine = new THREE.Line(
      connGeo,
      new THREE.LineDashedMaterial({
        color: 0xfde68a,
        dashSize: 0.24,
        gapSize: 0.16,
        transparent: true,
        opacity: 0.65,
      }),
    );
    this.root.add(this.connectorLine);

    // ------------------------------------------------------------------
    // 7. Floating HUD Badges & Labels
    // ------------------------------------------------------------------
    this.modeTitleBadge = new HudBadgeSprite({
      text: '弯曲时空度规视图 · 自由落体 = 直线测地线',
      subtext: '拖动「时空展开」滑块，看同一条测地线如何变成抛物线！',
      accentColor: '#fbbf24',
      scale: 2.55,
    });
    this.modeTitleBadge.sprite.position.set(-0.4, 6.45, 0);
    this.root.add(this.modeTitleBadge.sprite);

    this.fallAccelBadge = new HudBadgeSprite({
      text: '自由落体: 0.00 g',
      subtext: '切矢 u^μ 平行移动不偏转',
      accentColor: '#fbbf24',
      scale: 1.72,
    });
    this.root.add(this.fallAccelBadge.sprite);

    this.groundAccelBadge = new HudBadgeSprite({
      text: '地面观测者: +1.00 g',
      subtext: '受地表推力向上弯曲偏离测地线',
      accentColor: '#22d3ee',
      scale: 1.68,
    });
    this.groundGroup.add(this.groundAccelBadge.sprite);

    this.christoffelBadge = new HudBadgeSprite({
      text: '-c²Γʳₜₜ = -9.81 m/s²',
      subtext: '克里斯托费尔联络项 (视在重力)',
      accentColor: '#f43f5e',
      scale: 1.65,
    });
    this.root.add(this.christoffelBadge.sprite);

    this.topClockLabel = new HudBadgeSprite({
      text: '高处 h=10m · 时钟走得更快',
      accentColor: '#38bdf8',
      scale: 1.55,
    });
    this.bottomClockLabel = new HudBadgeSprite({
      text: '地面 h=0m · 引力时间膨胀较慢',
      accentColor: '#c084fc',
      scale: 1.55,
    });
    this.root.add(this.topClockLabel.sprite, this.bottomClockLabel.sprite);

    this.drop1dLabel = new HudBadgeSprite({
      text: '1D 现实空间下落',
      subtext: 'h(t) = 10 - ½gt²',
      accentColor: '#fbbf24',
      scale: 1.55,
    });
    this.drop1dLabel.sprite.position.set(colX, VISUAL_HEIGHT_SPAN * 0.5 + 1.05, 0);
    this.dropColumnGroup.add(this.drop1dLabel.sprite);

    this.timeAxisLabel = new HudBadgeSprite({
      text: '时间轴 t (0 → 1.43 s)',
      accentColor: '#94a3b8',
      scale: 1.45,
    });
    this.root.add(this.timeAxisLabel.sprite);

    // Initialize geometry at morph = 0
    this.rebuildSurfaceGeometry(0);
  }

  private rebuildSurfaceGeometry(morph: number): void {
    this.lastMorph = morph;

    // 1. Update spacetime sheet surface vertices
    for (let iu = 0; iu <= SURFACE_U_SEGS; iu++) {
      const t = (iu / SURFACE_U_SEGS) * TOTAL_T;
      for (let iv = 0; iv <= SURFACE_V_SEGS; iv++) {
        const h = (iv / SURFACE_V_SEGS) * H0;
        const p = evaluateGeodesicSurfacePoint(t, h, morph);
        const idx = (iu * (SURFACE_V_SEGS + 1) + iv) * 3;
        this.sheetPositions[idx] = p.x;
        this.sheetPositions[idx + 1] = p.y;
        this.sheetPositions[idx + 2] = p.z;
      }
    }
    this.sheetMesh.geometry.attributes.position.needsUpdate = true;
    this.sheetMesh.geometry.computeVertexNormals();

    // 2. Update constant-height lines
    for (let i = 0; i < this.hGridLines.length; i++) {
      const h = (i / (this.hGridLines.length - 1)) * H0;
      const line = this.hGridLines[i];
      const attr = line.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let iu = 0; iu <= SURFACE_U_SEGS; iu++) {
        const t = (iu / SURFACE_U_SEGS) * TOTAL_T;
        const p = evaluateGeodesicSurfacePoint(t, h, morph);
        arr[iu * 3] = p.x;
        arr[iu * 3 + 1] = p.y;
        arr[iu * 3 + 2] = p.z + 0.012;
      }
      attr.needsUpdate = true;
    }

    // 3. Update constant-time slice lines
    for (let i = 0; i < this.tGridLines.length; i++) {
      const t = (i / (this.tGridLines.length - 1)) * TOTAL_T;
      const line = this.tGridLines[i];
      const attr = line.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let iv = 0; iv <= SURFACE_V_SEGS; iv++) {
        const h = (iv / SURFACE_V_SEGS) * H0;
        const p = evaluateGeodesicSurfacePoint(t, h, morph);
        arr[iv * 3] = p.x;
        arr[iv * 3 + 1] = p.y;
        arr[iv * 3 + 2] = p.z + 0.012;
      }
      attr.needsUpdate = true;
    }

    // 4. Update free-fall geodesic ribbon & core line
    const geoPts = sampleFreeFallGeodesicWorldline(morph, WORLDLINE_SEGS);
    updateRibbonFromPoints(geoPts, this.geodesicRibbonPos, 0.095, this.geodesicRibbon.geometry);
    for (let i = 0; i < geoPts.length; i++) {
      this.geodesicCorePos[i * 3] = geoPts[i].x;
      this.geodesicCorePos[i * 3 + 1] = geoPts[i].y;
      this.geodesicCorePos[i * 3 + 2] = geoPts[i].z + 0.05;
    }
    this.geodesicCoreLine.geometry.attributes.position.needsUpdate = true;

    // 5. Update ground worldline ribbon & core line
    const gPts = sampleGroundWorldline(morph, WORLDLINE_SEGS);
    updateRibbonFromPoints(gPts, this.groundRibbonPos, 0.08, this.groundRibbon.geometry);
    for (let i = 0; i < gPts.length; i++) {
      this.groundCorePos[i * 3] = gPts[i].x;
      this.groundCorePos[i * 3 + 1] = gPts[i].y;
      this.groundCorePos[i * 3 + 2] = gPts[i].z + 0.05;
    }
    this.groundCoreLine.geometry.attributes.position.needsUpdate = true;

    // 6. Position top & bottom time-dilation clocks along surface edges
    for (let i = 0; i < this.clockFractions.length; i++) {
      const t = this.clockFractions[i] * TOTAL_T;
      const pTop = evaluateGeodesicSurfacePoint(t, H0, morph);
      const pBot = evaluateGeodesicSurfacePoint(t, 0, morph);
      this.topClocks[i].sprite.position.set(pTop.x, pTop.y + 0.52, pTop.z + 0.12);
      this.bottomClocks[i].sprite.position.set(pBot.x, pBot.y - 0.55, pBot.z + 0.12);
    }

    // Position edge labels cleanly so they NEVER overlap the top title banner or bottom TelemetryHUD
    const pTopQuarter = evaluateGeodesicSurfacePoint(0.28 * TOTAL_T, H0, morph);
    const pBotMid = evaluateGeodesicSurfacePoint(0.45 * TOTAL_T, 0, morph);
    this.topClockLabel.sprite.position.set(pTopQuarter.x - 0.2, pTopQuarter.y + 1.2, pTopQuarter.z + 0.15);
    this.bottomClockLabel.sprite.position.set(pBotMid.x - 0.8, pBotMid.y - 1.25, pBotMid.z + 0.15);

    const pEnd = evaluateGeodesicSurfacePoint(TOTAL_T, 0, morph);
    this.timeAxisLabel.sprite.position.set(pEnd.x - 0.4, pEnd.y - 1.15, pEnd.z + 0.2);

    // Update mode title badge based on morph
    if (morph < 0.22) {
      this.modeTitleBadge.update({
        text: '弯曲时空视图 (morph=0) · 自由落体 = 直线测地线',
        subtext: '物体沿时空直线匀速前行，是地面在向上加速撞向苹果！',
        accentColor: '#fbbf24',
      });
    } else if (morph > 0.78) {
      this.modeTitleBadge.update({
        text: '平直坐标投影 (morph=1) · 经典抛物线 h(t) = h₀ - ½gt²',
        subtext: '强行把弯曲时空展平后，原本笔直的测地线投影成向下加速的抛物线',
        accentColor: '#38bdf8',
      });
    } else {
      this.modeTitleBadge.update({
        text: `时空坐标展开中 (${Math.round(morph * 100)}%) · 同一条世界线`,
        subtext: '物理世界线从未改变，改变的只是坐标系投影方式！',
        accentColor: '#c084fc',
      });
    }
  }

  public update(params: {
    morph: number;
    progress: number;
    showGroundWorldline: boolean;
    showAccelerometers: boolean;
    showChristoffelVectors: boolean;
    dt: number;
    playing: boolean;
  }): {
    tSec: number;
    hMeters: number;
    velocityMs: number;
    christoffel: ReturnType<typeof computeChristoffelGeodesicTerms>;
  } {
    const {
      morph,
      progress,
      showGroundWorldline,
      showAccelerometers,
      showChristoffelVectors,
      dt,
      playing,
    } = params;

    const clampedMorph = Math.min(1, Math.max(0, morph));
    const clampedProg = Math.min(1, Math.max(0, progress));

    if (Math.abs(clampedMorph - this.lastMorph) > 1e-4) {
      this.rebuildSurfaceGeometry(clampedMorph);
    }

    // Animate gravitational time-dilation clocks (top ticks visibly faster than ground!)
    if (playing) {
      this.clockPhaseTop += dt * 2.25;
      this.clockPhaseBottom += dt * 1.15;
    }
    for (let i = 0; i < this.topClocks.length; i++) {
      this.topClocks[i].setPhase(this.clockPhaseTop + i * 0.45);
      this.bottomClocks[i].setPhase(this.clockPhaseBottom + i * 0.45);
    }

    // Current physical kinematics along free-fall geodesic
    const tSec = clampedProg * TOTAL_T;
    const hMeters = Math.max(0, freeFallHeightAtTime(tSec, H0, G_ACCEL));
    const velocityMs = -G_ACCEL * tSec;
    const christoffel = computeChristoffelGeodesicTerms(hMeters);

    // 1. Falling object position on spacetime surface
    const pFallRaw = evaluateGeodesicSurfacePoint(tSec, hMeters, clampedMorph);
    const pFall = new THREE.Vector3(pFallRaw.x, pFallRaw.y, pFallRaw.z + 0.08);
    this.fallingMarker.position.copy(pFall);

    // 2. Ground observer position & upward normal-force vector
    this.groundGroup.visible = showGroundWorldline;
    const pGroundRaw = evaluateGeodesicSurfacePoint(tSec, 0, clampedMorph);
    const pGround = new THREE.Vector3(pGroundRaw.x, pGroundRaw.y, pGroundRaw.z + 0.08);
    this.groundMarker.position.copy(pGround);

    const pGroundUpRaw = evaluateGeodesicSurfacePoint(tSec, 1.4, clampedMorph);
    const upDir = new THREE.Vector3(
      pGroundUpRaw.x - pGroundRaw.x,
      pGroundUpRaw.y - pGroundRaw.y,
      pGroundUpRaw.z - pGroundRaw.z,
    );
    if (upDir.lengthSq() > 1e-6) {
      upDir.normalize().multiplyScalar(1.45);
    } else {
      upDir.set(0, 1.45, 0);
    }
    this.groundNormalArrow.setOriginAndVector(pGround, upDir);

    // 3. Tangent 4-velocity vector u^μ & Christoffel acceleration vector -c²Γʳₜₜ
    this.tangentArrow.group.visible = showChristoffelVectors;
    this.christoffelArrow.group.visible = showChristoffelVectors;
    this.christoffelBadge.sprite.visible = showChristoffelVectors;

    if (showChristoffelVectors) {
      const epsT = 0.015 * TOTAL_T;
      const tA = Math.max(0, tSec - epsT * 0.5);
      const tB = Math.min(TOTAL_T, tA + epsT);
      const pA = evaluateGeodesicSurfacePoint(tA, freeFallHeightAtTime(tA, H0, G_ACCEL), clampedMorph);
      const pB = evaluateGeodesicSurfacePoint(tB, freeFallHeightAtTime(tB, H0, G_ACCEL), clampedMorph);
      const tanVec = new THREE.Vector3(pB.x - pA.x, pB.y - pA.y, pB.z - pA.z);
      if (tanVec.lengthSq() > 1e-8) {
        tanVec.normalize().multiplyScalar(1.85);
      } else {
        tanVec.set(1.85, 0, 0);
      }
      this.tangentArrow.setOriginAndVector(pFall, tanVec);

      // Christoffel vector points in -h direction along the surface (coordinate acceleration = -g)
      const hBelow = Math.max(0, hMeters - 1.2);
      const hAbove = Math.min(H0, hMeters + 1.2);
      const pBelow = evaluateGeodesicSurfacePoint(tSec, hBelow, clampedMorph);
      const pAbove = evaluateGeodesicSurfacePoint(tSec, hAbove, clampedMorph);
      const downH = new THREE.Vector3(
        pBelow.x - pAbove.x,
        pBelow.y - pAbove.y,
        pBelow.z - pAbove.z,
      );
      if (downH.lengthSq() > 1e-8) {
        downH.normalize().multiplyScalar(1.45);
      } else {
        downH.set(0, -1.45, 0);
      }
      this.christoffelArrow.setOriginAndVector(pFall, downH);

      const tip = pFall.clone().add(downH);
      this.christoffelBadge.sprite.position.set(tip.x + 1.15, tip.y - 0.15, tip.z + 0.2);
      this.christoffelBadge.update({
        text: `-c²Γʳₜₜ = ${christoffel.connectionTerm.toFixed(2)} m/s²`,
        subtext:
          clampedMorph < 0.35
            ? '弯曲度规导致坐标向下偏折'
            : '展开投影后即视在重力加速度 -g',
        accentColor: '#f43f5e',
      });
    }

    // 4. Accelerometer badges
    this.fallAccelBadge.sprite.visible = showAccelerometers;
    if (showAccelerometers) {
      this.fallAccelBadge.sprite.position.set(pFall.x, pFall.y + 0.92, pFall.z + 0.25);
      this.fallAccelBadge.update({
        text: `自由落体: 0.00 g  (h=${hMeters.toFixed(1)}m)`,
        subtext:
          clampedMorph < 0.35
            ? '沿直线测地线无受力飞行'
            : `速度 v = ${velocityMs.toFixed(1)} m/s`,
        accentColor: '#fbbf24',
      });
    }

    this.groundAccelBadge.sprite.visible = showAccelerometers && showGroundWorldline;
    if (showAccelerometers && showGroundWorldline) {
      this.groundAccelBadge.sprite.position.set(pGround.x + 1.45, pGround.y - 0.65, pGround.z + 0.35);
      this.groundAccelBadge.update({
        text: '地面观测者: +1.00 g',
        subtext: clampedMorph < 0.35 ? '地表支持力使世界线向上弯曲' : '静止地面坐标系 h = 0 m',
        accentColor: '#22d3ee',
      });
    }

    // 5. Synchronized 1D Vertical Drop Column & Dashed Connector
    const colX = -7.25;
    const ghostY = (hMeters / H0 - 0.5) * VISUAL_HEIGHT_SPAN;
    const topY = VISUAL_HEIGHT_SPAN * 0.5;
    this.ghostSphere.position.set(colX, ghostY, 0);

    this.ghostTrailPos[0] = colX;
    this.ghostTrailPos[1] = topY;
    this.ghostTrailPos[2] = 0;
    this.ghostTrailPos[3] = colX;
    this.ghostTrailPos[4] = ghostY;
    this.ghostTrailPos[5] = 0;
    this.ghostTrailLine.geometry.attributes.position.needsUpdate = true;

    this.connectorPos[0] = colX + 0.22;
    this.connectorPos[1] = ghostY;
    this.connectorPos[2] = 0;
    this.connectorPos[3] = pFall.x;
    this.connectorPos[4] = pFall.y;
    this.connectorPos[5] = pFall.z;
    this.connectorLine.geometry.attributes.position.needsUpdate = true;
    this.connectorLine.computeLineDistances();

    return {
      tSec,
      hMeters,
      velocityMs,
      christoffel,
    };
  }

  public dispose(): void {
    this.groundNormalArrow.dispose();
    this.tangentArrow.dispose();
    this.christoffelArrow.dispose();
    for (const c of this.topClocks) c.dispose();
    for (const c of this.bottomClocks) c.dispose();
    this.modeTitleBadge.dispose();
    this.fallAccelBadge.dispose();
    this.groundAccelBadge.dispose();
    this.christoffelBadge.dispose();
    this.topClockLabel.dispose();
    this.bottomClockLabel.dispose();
    this.drop1dLabel.dispose();
    this.timeAxisLabel.dispose();
    disposeObject3D(this.root);
  }
}
