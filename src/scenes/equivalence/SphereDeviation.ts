import * as THREE from 'three';
import {
  computeGeodesicDeviation,
  evaluateDeviationSurface,
  type GeodesicDeviationResult,
} from '../../physics/grMath';
import type { DeviationGeometry, Vec3 } from '../../types/simulation';
import {
  HudBadgeSprite,
  VectorArrow3D,
  createGlowTexture,
  disposeObject3D,
} from './labelUtils';

const MANIFOLD_RADIUS = 3.2;
const MAX_TRAIL_PTS = 72;
const SEP_ARC_SEGS = 24;

function buildManifoldGroup(geometry: DeviationGeometry): THREE.Group {
  const group = new THREE.Group();
  const uSegs = geometry === 'sphere' ? 48 : 36;
  const vSegs = geometry === 'sphere' ? 32 : 36;

  // 1. Translucent shaded surface mesh from evaluateDeviationSurface
  const vertCount = (uSegs + 1) * (vSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const cA =
    geometry === 'sphere'
      ? new THREE.Color('#1e3a8a')
      : geometry === 'flat'
        ? new THREE.Color('#0f2942')
        : new THREE.Color('#4c1d95');
  const cB =
    geometry === 'sphere'
      ? new THREE.Color('#0284c7')
      : geometry === 'flat'
        ? new THREE.Color('#0e7490')
        : new THREE.Color('#be185d');
  const tmpColor = new THREE.Color();

  for (let iu = 0; iu <= uSegs; iu++) {
    const u = (iu / uSegs) * 2 - 1;
    for (let iv = 0; iv <= vSegs; iv++) {
      const v = (iv / vSegs) * 2 - 1;
      const p = evaluateDeviationSurface(geometry, u, v, MANIFOLD_RADIUS);
      const idx = (iu * (vSegs + 1) + iv) * 3;
      positions[idx] = p.x;
      positions[idx + 1] = p.y;
      positions[idx + 2] = p.z;

      const t = geometry === 'sphere' ? (v + 1) * 0.5 : (u * u + v * v) * 0.5;
      tmpColor.lerpColors(cA, cB, Math.min(1, Math.max(0, t)));
      colors[idx] = tmpColor.r;
      colors[idx + 1] = tmpColor.g;
      colors[idx + 2] = tmpColor.b;
    }
  }

  for (let iu = 0; iu < uSegs; iu++) {
    for (let iv = 0; iv < vSegs; iv++) {
      const a = iu * (vSegs + 1) + iv;
      const b = (iu + 1) * (vSegs + 1) + iv;
      const c = (iu + 1) * (vSegs + 1) + (iv + 1);
      const d = iu * (vSegs + 1) + (iv + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const surfGeo = new THREE.BufferGeometry();
  surfGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  surfGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  surfGeo.setIndex(indices);
  surfGeo.computeVertexNormals();

  const surfMat = new THREE.MeshPhongMaterial({
    vertexColors: true,
    transparent: true,
    opacity: geometry === 'sphere' ? 0.42 : 0.36,
    side: THREE.DoubleSide,
    shininess: 48,
    depthWrite: false,
  });
  const surfMesh = new THREE.Mesh(surfGeo, surfMat);
  surfMesh.renderOrder = 1;
  group.add(surfMesh);

  // 2. Luminous wireframe coordinate grid lines
  const gridColor =
    geometry === 'sphere' ? 0x38bdf8 : geometry === 'flat' ? 0x2dd4bf : 0xe879f9;
  const gridLineMat = new THREE.LineBasicMaterial({
    color: gridColor,
    transparent: true,
    opacity: 0.34,
  });

  const uLines = geometry === 'sphere' ? 16 : 13;
  const vLines = geometry === 'sphere' ? 11 : 13;
  const gridSegs: number[] = [];

  for (let i = 0; i < uLines; i++) {
    const u = (i / (uLines - 1)) * 2 - 1;
    for (let j = 0; j < vSegs; j++) {
      const v0 = (j / vSegs) * 2 - 1;
      const v1 = ((j + 1) / vSegs) * 2 - 1;
      const p0 = evaluateDeviationSurface(geometry, u, v0, MANIFOLD_RADIUS);
      const p1 = evaluateDeviationSurface(geometry, u, v1, MANIFOLD_RADIUS);
      gridSegs.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
    }
  }
  for (let j = 0; j < vLines; j++) {
    const v = (j / (vLines - 1)) * 2 - 1;
    for (let i = 0; i < uSegs; i++) {
      const u0 = (i / uSegs) * 2 - 1;
      const u1 = ((i + 1) / uSegs) * 2 - 1;
      const p0 = evaluateDeviationSurface(geometry, u0, v, MANIFOLD_RADIUS);
      const p1 = evaluateDeviationSurface(geometry, u1, v, MANIFOLD_RADIUS);
      gridSegs.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
    }
  }

  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridSegs, 3));
  group.add(new THREE.LineSegments(gridGeo, gridLineMat));

  // 3. Geometry-specific pedagogical landmarks
  if (geometry === 'sphere') {
    // Highlighted Equator launch circle (lat = 0)
    const eqPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const ang = (i / 72) * Math.PI * 2;
      eqPts.push(
        new THREE.Vector3(
          Math.sin(ang) * (MANIFOLD_RADIUS + 0.025),
          0,
          Math.cos(ang) * (MANIFOLD_RADIUS + 0.025),
        ),
      );
    }
    const eqLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(eqPts),
      new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85 }),
    );
    group.add(eqLine);

    // North Pole convergence beacon
    const poleMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    );
    poleMesh.position.set(0, MANIFOLD_RADIUS + 0.03, 0);
    group.add(poleMesh);

    const poleGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#fef9c3', '#f59e0b'),
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    poleGlow.position.set(0, MANIFOLD_RADIUS + 0.04, 0);
    poleGlow.scale.set(1.1, 1.1, 1);
    group.add(poleGlow);
  } else if (geometry === 'flat') {
    // Starting baseline at z = -length*0.5
    const zStart = -(MANIFOLD_RADIUS * 2.2) * 0.5;
    const basePts = [
      new THREE.Vector3(-MANIFOLD_RADIUS * 1.1, 0.03, zStart),
      new THREE.Vector3(MANIFOLD_RADIUS * 1.1, 0.03, zStart),
    ];
    group.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(basePts),
        new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.88 }),
      ),
    );
  } else {
    // Saddle starting baseline along z = 0 ridge
    const basePts: THREE.Vector3[] = [];
    const extent = MANIFOLD_RADIUS * 1.45;
    const rs = extent;
    for (let i = 0; i <= 40; i++) {
      const u = (i / 40) * 2 - 1;
      const x = u * extent;
      const y = (-x * x) / (2 * rs) + 0.04;
      basePts.push(new THREE.Vector3(x, y, 0));
    }
    group.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(basePts),
        new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.88 }),
      ),
    );
  }

  return group;
}

/**
 * Create a reusable dynamic glowing trail ribbon for a geodesic path.
 */
function createTrailRibbon(maxPoints: number, color: number, emissive: number): {
  mesh: THREE.Mesh;
  positions: Float32Array;
} {
  const maxSegs = maxPoints - 1;
  const positions = new Float32Array(maxPoints * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < maxSegs; i++) {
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
    emissiveIntensity: 0.95,
    roughness: 0.25,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 8;
  return { mesh, positions };
}

/**
 * Update a geodesic trail ribbon so it lies cleanly tangent to the manifold surface.
 */
function updateTrailRibbon(
  pts: Vec3[],
  geometry: DeviationGeometry,
  positions: Float32Array,
  geo: THREE.BufferGeometry,
  halfWidth = 0.075,
): void {
  const count = Math.min(pts.length, MAX_TRAIL_PTS);
  if (count < 2) {
    geo.setDrawRange(0, 0);
    return;
  }

  const pPrev = new THREE.Vector3();
  const pCurr = new THREE.Vector3();
  const pNext = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const side = new THREE.Vector3();
  const rs = MANIFOLD_RADIUS * 1.45;

  for (let i = 0; i < count; i++) {
    const c = pts[i];
    const pr = pts[Math.max(0, i - 1)];
    const nx = pts[Math.min(count - 1, i + 1)];
    pCurr.set(c.x, c.y, c.z);
    pPrev.set(pr.x, pr.y, pr.z);
    pNext.set(nx.x, nx.y, nx.z);

    tan.subVectors(pNext, pPrev);
    if (tan.lengthSq() < 1e-10) {
      tan.set(0, 1, 0);
    } else {
      tan.normalize();
    }

    if (geometry === 'sphere') {
      normal.copy(pCurr).normalize();
    } else if (geometry === 'flat') {
      normal.set(0, 1, 0);
    } else {
      // Saddle y = (z^2 - x^2)/(2*rs) -> normal proportional to (x/rs, 1, -z/rs)
      normal.set(c.x / rs, 1, -c.z / rs).normalize();
    }

    side.crossVectors(tan, normal);
    if (side.lengthSq() < 1e-8) {
      side.set(1, 0, 0);
    } else {
      side.normalize();
    }
    side.multiplyScalar(halfWidth);

    // Slight surface lift along normal to prevent z-fighting
    const lift = normal.clone().multiplyScalar(0.045);
    const idx = i * 6;
    positions[idx] = pCurr.x - side.x + lift.x;
    positions[idx + 1] = pCurr.y - side.y + lift.y;
    positions[idx + 2] = pCurr.z - side.z + lift.z;

    positions[idx + 3] = pCurr.x + side.x + lift.x;
    positions[idx + 4] = pCurr.y + side.y + lift.y;
    positions[idx + 5] = pCurr.z + side.z + lift.z;
  }

  geo.setDrawRange(0, (count - 1) * 6);
  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Experiment C: 曲面测地线偏差实验 (Geodesic Deviation on Sphere / Flat / Saddle).
 */
export class SphereDeviationExperiment {
  public readonly root: THREE.Group;

  // Pre-built manifold groups
  private readonly manifolds: Record<DeviationGeometry, THREE.Group>;

  // Two luminous travelers + trail ribbons
  private readonly traveler1: THREE.Group;
  private readonly traveler2: THREE.Group;
  private readonly trail1Ribbon: THREE.Mesh;
  private readonly trail1Pos: Float32Array;
  private readonly trail2Ribbon: THREE.Mesh;
  private readonly trail2Pos: Float32Array;

  // Initial parallel velocity arrows (at launch points)
  private readonly initVel1: VectorArrow3D;
  private readonly initVel2: VectorArrow3D;

  // Live tangent velocity arrows (on travelers)
  private readonly liveVel1: VectorArrow3D;
  private readonly liveVel2: VectorArrow3D;

  // Tidal acceleration arrows (-K * xi)
  private readonly tidalArrow1: VectorArrow3D;
  private readonly tidalArrow2: VectorArrow3D;

  // Glowing geodesic separation arc xi connecting head1 <-> head2
  private readonly sepArcLine: THREE.Line;
  private readonly sepArcPositions: Float32Array;

  // Floating HUD badges
  private readonly titleBadge: HudBadgeSprite;
  private readonly sepBadge: HudBadgeSprite;
  private readonly launchBadge: HudBadgeSprite;
  private readonly poleBadge: HudBadgeSprite;

  constructor() {
    this.root = new THREE.Group();

    // 1. Pre-build all 3 curvature manifolds for instantaneous switching
    this.manifolds = {
      sphere: buildManifoldGroup('sphere'),
      flat: buildManifoldGroup('flat'),
      saddle: buildManifoldGroup('saddle'),
    };
    this.root.add(this.manifolds.sphere, this.manifolds.flat, this.manifolds.saddle);

    // 2. Two glowing geodesic travelers
    this.traveler1 = this.createTraveler(0xfbbf24, 0xf59e0b, '#fef9c3', '#f59e0b');
    this.traveler2 = this.createTraveler(0x22d3ee, 0x06b6d4, '#cffafe', '#06b6d4');
    this.root.add(this.traveler1, this.traveler2);

    // Trail ribbons
    const t1 = createTrailRibbon(MAX_TRAIL_PTS, 0xfbbf24, 0xf59e0b);
    this.trail1Ribbon = t1.mesh;
    this.trail1Pos = t1.positions;
    const t2 = createTrailRibbon(MAX_TRAIL_PTS, 0x22d3ee, 0x06b6d4);
    this.trail2Ribbon = t2.mesh;
    this.trail2Pos = t2.positions;
    this.root.add(this.trail1Ribbon, this.trail2Ribbon);

    // 3. Initial parallel velocity arrows + live tangent arrows + tidal arrows
    this.initVel1 = new VectorArrow3D(0x34d399, 0.032, 0.085);
    this.initVel2 = new VectorArrow3D(0x34d399, 0.032, 0.085);
    this.liveVel1 = new VectorArrow3D(0xfef08a, 0.04, 0.105);
    this.liveVel2 = new VectorArrow3D(0x67e8f9, 0.04, 0.105);
    this.tidalArrow1 = new VectorArrow3D(0xf43f5e, 0.042, 0.11);
    this.tidalArrow2 = new VectorArrow3D(0xf43f5e, 0.042, 0.11);

    this.root.add(
      this.initVel1.group,
      this.initVel2.group,
      this.liveVel1.group,
      this.liveVel2.group,
      this.tidalArrow1.group,
      this.tidalArrow2.group,
    );

    // 4. Separation vector curve xi
    this.sepArcPositions = new Float32Array((SEP_ARC_SEGS + 1) * 3);
    const sepGeo = new THREE.BufferGeometry();
    sepGeo.setAttribute('position', new THREE.BufferAttribute(this.sepArcPositions, 3));
    this.sepArcLine = new THREE.Line(
      sepGeo,
      new THREE.LineBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0.96,
      }),
    );
    this.sepArcLine.renderOrder = 10;
    this.root.add(this.sepArcLine);

    // 5. Floating HUD badges
    this.titleBadge = new HudBadgeSprite({
      text: '正曲率球面 (K > 0) · 平行测地线汇聚相撞',
      subtext: '两名出发时严格平行的行者从不转向，却因空间弯曲在北极碰撞！',
      accentColor: '#38bdf8',
      scale: 1.85,
    });
    this.titleBadge.sprite.position.set(0, 4.15, 0);
    this.root.add(this.titleBadge.sprite);

    this.sepBadge = new HudBadgeSprite({
      text: '间距 ξ = 2.24',
      subtext: '潮汐加速度 D²ξ/ds² = -Kξ',
      accentColor: '#f472b6',
      scale: 1.38,
    });
    this.root.add(this.sepBadge.sprite);

    this.launchBadge = new HudBadgeSprite({
      text: '严格平行出发 (90°)',
      accentColor: '#34d399',
      scale: 1.22,
    });
    this.root.add(this.launchBadge.sprite);

    this.poleBadge = new HudBadgeSprite({
      text: '北极汇聚点 · 碰撞!',
      accentColor: '#fbbf24',
      scale: 1.18,
    });
    this.poleBadge.sprite.position.set(1.65, MANIFOLD_RADIUS + 0.22, 0);
    this.root.add(this.poleBadge.sprite);
  }

  private createTraveler(
    color: number,
    emissive: number,
    glowInner: string,
    glowOuter: string,
  ): THREE.Group {
    const group = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 24, 24),
      new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.35,
      }),
    );
    group.add(sphere);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture(glowInner, glowOuter),
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.set(0.95, 0.95, 1);
    group.add(halo);
    return group;
  }

  public update(params: {
    geometry: DeviationGeometry;
    progress: number;
  }): GeodesicDeviationResult {
    const { geometry, progress } = params;
    const p = Math.min(1, Math.max(0, progress));

    // Toggle visible manifold
    this.manifolds.sphere.visible = geometry === 'sphere';
    this.manifolds.flat.visible = geometry === 'flat';
    this.manifolds.saddle.visible = geometry === 'saddle';
    this.poleBadge.sprite.visible = geometry === 'sphere';

    const result = computeGeodesicDeviation(geometry, p, 64, MANIFOLD_RADIUS);
    const { geodesic1, geodesic2, head1, head2 } = result;

    // Surface lift for markers
    const liftPoint = (pt: Vec3, amount = 0.08): THREE.Vector3 => {
      const v = new THREE.Vector3(pt.x, pt.y, pt.z);
      if (geometry === 'sphere') {
        const n = v.clone().normalize();
        return v.addScaledVector(n, amount);
      }
      if (geometry === 'flat') {
        return v.add(new THREE.Vector3(0, amount, 0));
      }
      const rs = MANIFOLD_RADIUS * 1.45;
      const n = new THREE.Vector3(pt.x / rs, 1, -pt.z / rs).normalize();
      return v.addScaledVector(n, amount);
    };

    const h1 = liftPoint(head1, 0.11);
    const h2 = liftPoint(head2, 0.11);
    this.traveler1.position.copy(h1);
    this.traveler2.position.copy(h2);

    // Update trail ribbons
    updateTrailRibbon(geodesic1, geometry, this.trail1Pos, this.trail1Ribbon.geometry);
    updateTrailRibbon(geodesic2, geometry, this.trail2Pos, this.trail2Ribbon.geometry);

    // Initial parallel velocity arrows at launch points
    const s1 = liftPoint(geodesic1[0], 0.09);
    const s2 = liftPoint(geodesic2[0], 0.09);
    if (geometry === 'sphere') {
      this.initVel1.setOriginAndVector(s1, new THREE.Vector3(0, 1.05, 0));
      this.initVel2.setOriginAndVector(s2, new THREE.Vector3(0, 1.05, 0));
      this.launchBadge.sprite.position.set(0, -0.32, MANIFOLD_RADIUS + 0.32);
    } else if (geometry === 'flat') {
      this.initVel1.setOriginAndVector(s1, new THREE.Vector3(0, 0, 1.2));
      this.initVel2.setOriginAndVector(s2, new THREE.Vector3(0, 0, 1.2));
      this.launchBadge.sprite.position.set(0, 0.45, s1.z - 0.55);
    } else {
      this.initVel1.setOriginAndVector(s1, new THREE.Vector3(0, 0, 1.15));
      this.initVel2.setOriginAndVector(s2, new THREE.Vector3(0, 0, 1.15));
      this.launchBadge.sprite.position.set(0, 0.52, -0.55);
    }

    // Live tangent velocity arrows along each geodesic
    const computeTangent = (pts: Vec3[]): THREE.Vector3 => {
      if (pts.length < 2) return new THREE.Vector3(0, 1, 0);
      const a = pts[pts.length - 2];
      const b = pts[pts.length - 1];
      const v = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      if (v.lengthSq() < 1e-10) {
        return geometry === 'sphere' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      }
      return v.normalize().multiplyScalar(1.05);
    };
    this.liveVel1.setOriginAndVector(h1, computeTangent(geodesic1));
    this.liveVel2.setOriginAndVector(h2, computeTangent(geodesic2));

    // Separation vector curve xi hugging the manifold surface
    const showSep = result.separation > 0.05;
    this.sepArcLine.visible = showSep;
    const midpoint = new THREE.Vector3();

    if (showSep) {
      const rs = MANIFOLD_RADIUS * 1.45;
      for (let i = 0; i <= SEP_ARC_SEGS; i++) {
        const f = i / SEP_ARC_SEGS;
        let px = head1.x * (1 - f) + head2.x * f;
        let py = head1.y * (1 - f) + head2.y * f;
        let pz = head1.z * (1 - f) + head2.z * f;

        if (geometry === 'sphere') {
          // Project onto sphere at constant latitude
          const v = new THREE.Vector3(px, py, pz);
          const horizLen = Math.hypot(v.x, v.z);
          const targetHoriz = Math.sqrt(Math.max(0, MANIFOLD_RADIUS * MANIFOLD_RADIUS - head1.y * head1.y));
          if (horizLen > 1e-5) {
            px = (v.x / horizLen) * targetHoriz;
            pz = (v.z / horizLen) * targetHoriz;
          }
          py = head1.y;
          const lifted = liftPoint({ x: px, y: py, z: pz }, 0.09);
          px = lifted.x;
          py = lifted.y;
          pz = lifted.z;
        } else if (geometry === 'saddle') {
          py = (pz * pz - px * px) / (2 * rs) + 0.11;
        } else {
          py = 0.12;
        }

        this.sepArcPositions[i * 3] = px;
        this.sepArcPositions[i * 3 + 1] = py;
        this.sepArcPositions[i * 3 + 2] = pz;
        if (i === Math.floor(SEP_ARC_SEGS / 2)) {
          midpoint.set(px, py, pz);
        }
      }
      this.sepArcLine.geometry.attributes.position.needsUpdate = true;
    } else {
      midpoint.copy(h1).add(h2).multiplyScalar(0.5);
    }

    // Tidal acceleration arrows: inward on Sphere (K > 0), zero on Flat, outward on Saddle (K < 0)
    if (geometry === 'sphere' && result.separation > 0.28) {
      const toCenter = new THREE.Vector3().subVectors(h2, h1).normalize();
      const arrowLen = Math.min(0.85, Math.max(0.28, result.separation * 0.34));
      this.tidalArrow1.setColor(0xf97316);
      this.tidalArrow2.setColor(0xf97316);
      this.tidalArrow1.setOriginAndVector(h1, toCenter.clone().multiplyScalar(arrowLen));
      this.tidalArrow2.setOriginAndVector(h2, toCenter.clone().multiplyScalar(-arrowLen));
    } else if (geometry === 'saddle') {
      const outward = new THREE.Vector3().subVectors(h2, h1).normalize();
      const arrowLen = Math.min(1.0, 0.42 + p * 0.5);
      this.tidalArrow1.setColor(0xf43f5e);
      this.tidalArrow2.setColor(0xf43f5e);
      this.tidalArrow1.setOriginAndVector(h1, outward.clone().multiplyScalar(-arrowLen));
      this.tidalArrow2.setOriginAndVector(h2, outward.clone().multiplyScalar(arrowLen));
    } else {
      this.tidalArrow1.group.visible = false;
      this.tidalArrow2.group.visible = false;
    }

    // Update HUD badges
    const badgeOffset = geometry === 'sphere' ? new THREE.Vector3(0, 0.48, 0.52) : new THREE.Vector3(0, 0.85, 0);
    this.sepBadge.sprite.position.copy(midpoint).add(badgeOffset);

    if (geometry === 'sphere') {
      this.titleBadge.sprite.position.set(0, 4.15, 0);
      this.titleBadge.update({
        text: '正曲率球面 (K > 0) · 平行测地线相互吸引汇聚',
        subtext: '等价于质量产生的引力汇聚：无需「拉力」，几何曲率本身让路径碰撞',
        accentColor: '#38bdf8',
      });
      this.sepBadge.update({
        text: `间距 ξ = ${result.separation.toFixed(2)}  (汇聚角 ${result.convergenceAngleDeg.toFixed(1)}°)`,
        subtext: `潮汐加速度 D²ξ/ds² = ${result.tidalAcceleration.toFixed(3)} (向内汇聚)`,
        accentColor: '#fb923c',
      });
    } else if (geometry === 'flat') {
      this.titleBadge.sprite.position.set(0, 3.3, 0);
      this.titleBadge.update({
        text: '零曲率平面 (K = 0) · 欧氏几何平直时空',
        subtext: '无引力曲率时，初始平行的两条测地线间距恒定、永不相交',
        accentColor: '#2dd4bf',
      });
      this.sepBadge.update({
        text: `间距 ξ = ${result.separation.toFixed(2)} (恒定不变)`,
        subtext: '潮汐加速度 D²ξ/ds² = 0.000 (无时空曲率)',
        accentColor: '#2dd4bf',
      });
    } else {
      this.titleBadge.sprite.position.set(0, 3.85, 0);
      this.titleBadge.update({
        text: '负曲率鞍面 (K < 0) · 平行测地线指数发散',
        subtext: '负高斯曲率导致潮汐拉伸，就像沿径向排布的自由落体彼此远离',
        accentColor: '#e879f9',
      });
      this.sepBadge.update({
        text: `间距 ξ = ${result.separation.toFixed(2)}  (发散角 ${Math.abs(result.convergenceAngleDeg).toFixed(1)}°)`,
        subtext: `潮汐加速度 D²ξ/ds² = +${result.tidalAcceleration.toFixed(3)} (向外发散)`,
        accentColor: '#f43f5e',
      });
    }

    return result;
  }

  public dispose(): void {
    this.initVel1.dispose();
    this.initVel2.dispose();
    this.liveVel1.dispose();
    this.liveVel2.dispose();
    this.tidalArrow1.dispose();
    this.tidalArrow2.dispose();
    this.titleBadge.dispose();
    this.sepBadge.dispose();
    this.launchBadge.dispose();
    this.poleBadge.dispose();
    disposeObject3D(this.root);
  }
}
