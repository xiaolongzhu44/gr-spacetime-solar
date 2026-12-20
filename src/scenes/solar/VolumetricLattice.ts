import * as THREE from 'three';
import { evaluateLatticeDisplacement } from '../../physics/grMath';
import { SOLAR_SCENE_BOUNDS } from '../../physics/solarData';
import type { MassSource, Vec3 } from '../../types/simulation';
import { createRadialGlowTexture } from './planetTextures';

/**
 * Compute smooth astrophysical curvature heatmap RGB in [0, 1] matching the 2D sheet palette.
 */
function writeCurvatureColor(
  target: Float32Array,
  offset: number,
  curvature: number,
  showHeatmap: boolean,
  edgeFade: number,
): void {
  let r: number;
  let g: number;
  let b: number;

  if (!showHeatmap) {
    r = 0.14 + curvature * 0.38;
    g = 0.56 + curvature * 0.36;
    b = 0.88 + curvature * 0.12;
  } else if (curvature < 0.3) {
    const t = curvature / 0.3;
    r = 0.08 + t * 0.06;
    g = 0.36 + t * 0.44;
    b = 0.74 + t * 0.18;
  } else if (curvature < 0.65) {
    const t = (curvature - 0.3) / 0.35;
    r = 0.14 + t * 0.84;
    g = 0.80 - t * 0.06;
    b = 0.92 - t * 0.72;
  } else {
    const t = Math.min(1, (curvature - 0.65) / 0.35);
    r = 0.98;
    g = 0.74 - t * 0.44;
    b = 0.20 + t * 0.42;
  }

  const lum = (0.38 + 0.62 * curvature) * edgeFade;
  target[offset] = r * lum;
  target[offset + 1] = g * lum;
  target[offset + 2] = b * lum;
}

/**
 * Genuine 3D Volumetric Spacetime Lattice surrounding the Sun and inner/mid Solar System.
 * Deforms every subdivided lattice line radially inward in all 3 spatial dimensions via
 * `evaluateLatticeDisplacement`, busting the "2D rubber sheet only" misconception.
 */
export class VolumetricLattice {
  public readonly group = new THREE.Group();

  private readonly halfExtentXZ: number;
  private readonly halfExtentY: number;

  // Compact list of unique undeformed sample points along all lattice lines
  private readonly samplePoints: Vec3[] = [];
  private readonly sampleEdgeFade: Float32Array;
  private readonly displacedBuf: Float32Array;
  private readonly curvatureBuf: Float32Array;

  // Line segment index pairs referencing `samplePoints`
  private readonly segmentIndices: Uint32Array;
  private readonly linePositions: Float32Array;
  private readonly lineColors: Float32Array;
  private readonly lineGeometry: THREE.BufferGeometry;
  private readonly lineMaterial: THREE.LineBasicMaterial;
  private readonly lineMesh: THREE.LineSegments;

  // Glowing 3D lattice intersection nodes
  private readonly nodeSampleIndices: Uint32Array;
  private readonly nodePositions: Float32Array;
  private readonly nodeColors: Float32Array;
  private readonly nodeGeometry: THREE.BufferGeometry;
  private readonly nodeTexture: THREE.CanvasTexture;
  private readonly nodeMaterial: THREE.PointsMaterial;
  private readonly nodePoints: THREE.Points;

  constructor(halfExtentXZ: number = SOLAR_SCENE_BOUNDS.latticeHalfExtent - 2) {
    this.halfExtentXZ = halfExtentXZ;
    this.halfExtentY = 18;

    const nx = 9;
    const ny = 5;
    const nz = 9;
    const subXZ = 16; // subdivisions along each X and Z lattice rod for silky 3D curves
    const subY = 10; // subdivisions along each vertical Y lattice rod

    const xCoords = Array.from({ length: nx }, (_, i) => -this.halfExtentXZ + (i / (nx - 1)) * 2 * this.halfExtentXZ);
    const yCoords = Array.from({ length: ny }, (_, i) => -this.halfExtentY + (i / (ny - 1)) * 2 * this.halfExtentY);
    const zCoords = Array.from({ length: nz }, (_, i) => -this.halfExtentXZ + (i / (nz - 1)) * 2 * this.halfExtentXZ);

    const segPairs: number[] = [];
    const nodeIdxList: number[] = [];

    // 1. Register intersection nodes first so we can render glowing dots at grid vertices
    const nodeKeyToIdx = new Map<string, number>();
    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
          const x = xCoords[ix];
          const y = yCoords[iy];
          const z = zCoords[iz];
          const idx = this.samplePoints.length;
          this.samplePoints.push({ x, y, z });
          nodeKeyToIdx.set(`${ix},${iy},${iz}`, idx);
          // Skip exact center (0,0,0) inside the Sun
          if (Math.hypot(x, y, z) > 3.8) {
            nodeIdxList.push(idx);
          }
        }
      }
    }

    const addRod = (start: Vec3, end: Vec3, subdivisions: number, startIdx: number, endIdx: number) => {
      let prev = startIdx;
      for (let s = 1; s < subdivisions; s++) {
        const t = s / subdivisions;
        const curr = this.samplePoints.length;
        this.samplePoints.push({
          x: start.x + (end.x - start.x) * t,
          y: start.y + (end.y - start.y) * t,
          z: start.z + (end.z - start.z) * t,
        });
        segPairs.push(prev, curr);
        prev = curr;
      }
      segPairs.push(prev, endIdx);
    };

    // 2. X-aligned rods
    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        // Subdivide each cell-to-cell span smoothly (2 sub-steps per cell = 16 per rod)
        const stepsPerCell = Math.max(2, Math.round(subXZ / (nx - 1)));
        for (let ix = 0; ix < nx - 1; ix++) {
          const i0 = nodeKeyToIdx.get(`${ix},${iy},${iz}`)!;
          const i1 = nodeKeyToIdx.get(`${ix + 1},${iy},${iz}`)!;
          addRod(this.samplePoints[i0], this.samplePoints[i1], stepsPerCell, i0, i1);
        }
      }
    }

    // 3. Z-aligned rods
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const stepsPerCell = Math.max(2, Math.round(subXZ / (nz - 1)));
        for (let iz = 0; iz < nz - 1; iz++) {
          const i0 = nodeKeyToIdx.get(`${ix},${iy},${iz}`)!;
          const i1 = nodeKeyToIdx.get(`${ix},${iy},${iz + 1}`)!;
          addRod(this.samplePoints[i0], this.samplePoints[i1], stepsPerCell, i0, i1);
        }
      }
    }

    // 4. Y-aligned vertical rods
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const stepsPerCell = Math.max(2, Math.round(subY / (ny - 1)));
        for (let iy = 0; iy < ny - 1; iy++) {
          const i0 = nodeKeyToIdx.get(`${ix},${iy},${iz}`)!;
          const i1 = nodeKeyToIdx.get(`${ix},${iy + 1},${iz}`)!;
          addRod(this.samplePoints[i0], this.samplePoints[i1], stepsPerCell, i0, i1);
        }
      }
    }

    const numSamples = this.samplePoints.length;
    this.displacedBuf = new Float32Array(numSamples * 3);
    this.curvatureBuf = new Float32Array(numSamples);
    this.sampleEdgeFade = new Float32Array(numSamples);

    const maxR = Math.hypot(this.halfExtentXZ, this.halfExtentY, this.halfExtentXZ);
    for (let i = 0; i < numSamples; i++) {
      const p = this.samplePoints[i];
      const normDist = Math.hypot(p.x / this.halfExtentXZ, p.y / (this.halfExtentY * 1.15), p.z / this.halfExtentXZ);
      // Soft elliptical corner fade so the 3D lattice feels atmospheric rather than a hard box
      const fade = Math.max(0.14, 1 - Math.pow(Math.min(1, normDist / 1.48), 2.2));
      this.sampleEdgeFade[i] = fade * (0.85 + 0.15 * (1 - Math.hypot(p.x, p.y, p.z) / maxR));
    }

    this.segmentIndices = new Uint32Array(segPairs);
    const segVertCount = this.segmentIndices.length;
    this.linePositions = new Float32Array(segVertCount * 3);
    this.lineColors = new Float32Array(segVertCount * 3);

    this.lineGeometry = new THREE.BufferGeometry();
    this.lineGeometry.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    this.lineGeometry.setAttribute('color', new THREE.BufferAttribute(this.lineColors, 3));

    this.lineMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lineMesh = new THREE.LineSegments(this.lineGeometry, this.lineMaterial);
    this.lineMesh.renderOrder = 4;
    this.group.add(this.lineMesh);

    // Intersection glowing nodes
    this.nodeSampleIndices = new Uint32Array(nodeIdxList);
    this.nodePositions = new Float32Array(this.nodeSampleIndices.length * 3);
    this.nodeColors = new Float32Array(this.nodeSampleIndices.length * 3);
    this.nodeGeometry = new THREE.BufferGeometry();
    this.nodeGeometry.setAttribute('position', new THREE.BufferAttribute(this.nodePositions, 3));
    this.nodeGeometry.setAttribute('color', new THREE.BufferAttribute(this.nodeColors, 3));

    this.nodeTexture = createRadialGlowTexture('#ffffff', '#7dd3fc', 'rgba(56, 189, 248, 0)');
    this.nodeMaterial = new THREE.PointsMaterial({
      size: 0.72,
      map: this.nodeTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.nodePoints = new THREE.Points(this.nodeGeometry, this.nodeMaterial);
    this.nodePoints.renderOrder = 5;
    this.group.add(this.nodePoints);
  }

  /**
   * Recompute 3D volumetric spatial contraction every frame using `evaluateLatticeDisplacement`.
   */
  public update(
    masses: readonly MassSource[],
    exaggeration: number,
    showHeatmap: boolean,
    opacityScale = 1.0,
  ): void {
    const numSamples = this.samplePoints.length;

    for (let i = 0; i < numSamples; i++) {
      const sample = evaluateLatticeDisplacement(this.samplePoints[i], masses, exaggeration);
      const b3 = i * 3;
      this.displacedBuf[b3] = sample.displaced.x;
      this.displacedBuf[b3 + 1] = sample.displaced.y;
      this.displacedBuf[b3 + 2] = sample.displaced.z;
      this.curvatureBuf[i] = sample.curvature;
    }

    // Populate line segment vertex buffers
    const segLen = this.segmentIndices.length;
    for (let i = 0; i < segLen; i++) {
      const sIdx = this.segmentIndices[i];
      const src = sIdx * 3;
      const dst = i * 3;
      this.linePositions[dst] = this.displacedBuf[src];
      this.linePositions[dst + 1] = this.displacedBuf[src + 1];
      this.linePositions[dst + 2] = this.displacedBuf[src + 2];

      writeCurvatureColor(
        this.lineColors,
        dst,
        this.curvatureBuf[sIdx],
        showHeatmap,
        this.sampleEdgeFade[sIdx],
      );
    }

    (this.lineGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.lineGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.lineMaterial.opacity = 0.64 * opacityScale;

    // Populate lattice intersection node points
    const nodeLen = this.nodeSampleIndices.length;
    for (let i = 0; i < nodeLen; i++) {
      const sIdx = this.nodeSampleIndices[i];
      const src = sIdx * 3;
      const dst = i * 3;
      this.nodePositions[dst] = this.displacedBuf[src];
      this.nodePositions[dst + 1] = this.displacedBuf[src + 1];
      this.nodePositions[dst + 2] = this.displacedBuf[src + 2];

      writeCurvatureColor(
        this.nodeColors,
        dst,
        Math.min(1, this.curvatureBuf[sIdx] * 1.15 + 0.08),
        showHeatmap,
        this.sampleEdgeFade[sIdx],
      );
    }

    (this.nodeGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.nodeGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.nodeMaterial.opacity = 0.86 * opacityScale;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public dispose(): void {
    this.lineGeometry.dispose();
    this.lineMaterial.dispose();
    this.nodeGeometry.dispose();
    this.nodeMaterial.dispose();
    this.nodeTexture.dispose();
  }
}
