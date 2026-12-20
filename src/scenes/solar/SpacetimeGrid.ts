import * as THREE from 'three';
import { evaluateSpacetimeWell } from '../../physics/grMath';
import { SOLAR_SCENE_BOUNDS } from '../../physics/solarData';
import type { MassSource } from '../../types/simulation';
import {
  SPACETIME_GRID_FRAGMENT_SHADER,
  SPACETIME_GRID_VERTEX_SHADER,
} from './shaders';

/**
 * 2D Flamm's Paraboloid Spacetime Embedding Mesh.
 * Dynamically deforms every frame in response to the Sun and all orbiting planets
 * via `evaluateSpacetimeWell`, with screen-space anti-aliased coordinate lines and
 * curvature heatmap shading.
 */
export class SpacetimeGrid {
  public readonly group = new THREE.Group();

  private readonly yBaseOffset = -1.25;
  private readonly gridCount: number;
  private readonly baseXZ: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;

  // Vertical plumb tethers linking each orbiting planet to its local spacetime dimple
  private readonly maxPlanets = 8;
  private readonly tetherPositions: Float32Array;
  private readonly tetherColors: Float32Array;
  private readonly tetherGeometry: THREE.BufferGeometry;
  private readonly tetherMaterial: THREE.LineBasicMaterial;
  private readonly tetherLines: THREE.LineSegments;

  constructor(segments = 92, sheetRadius: number = SOLAR_SCENE_BOUNDS.spacetimeSheetRadius) {
    this.gridCount = segments + 1;
    const vertCount = this.gridCount * this.gridCount;

    const positions = new Float32Array(vertCount * 3);
    const curvatures = new Float32Array(vertCount);
    this.baseXZ = new Float32Array(vertCount * 2);

    // Non-linear radial warp concentrates vertex resolution near the Sun's steep Flamm throat
    // while keeping world-space shader grid lines razor-straight and uniformly spaced.
    const warpAxis = (t: number): number => {
      const s = Math.sign(t);
      const a = Math.abs(t);
      return s * (0.32 * a + 0.68 * Math.pow(a, 1.62)) * sheetRadius;
    };

    let vIdx = 0;
    for (let iz = 0; iz < this.gridCount; iz++) {
      const tz = (iz / segments) * 2 - 1;
      const wz = warpAxis(tz);
      for (let ix = 0; ix < this.gridCount; ix++) {
        const tx = (ix / segments) * 2 - 1;
        const wx = warpAxis(tx);

        this.baseXZ[vIdx * 2] = wx;
        this.baseXZ[vIdx * 2 + 1] = wz;

        positions[vIdx * 3] = wx;
        positions[vIdx * 3 + 1] = this.yBaseOffset;
        positions[vIdx * 3 + 2] = wz;
        curvatures[vIdx] = 0;
        vIdx++;
      }
    }

    // Triangle indices wound CCW looking down from +Y so normals point upward
    const indices: number[] = [];
    for (let iz = 0; iz < segments; iz++) {
      for (let ix = 0; ix < segments; ix++) {
        const a = iz * this.gridCount + ix;
        const b = a + 1;
        const c = a + this.gridCount;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aCurvature', new THREE.BufferAttribute(curvatures, 1));
    this.geometry.setIndex(indices);
    this.geometry.computeVertexNormals();

    this.material = new THREE.ShaderMaterial({
      vertexShader: SPACETIME_GRID_VERTEX_SHADER,
      fragmentShader: SPACETIME_GRID_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uSheetRadius: { value: sheetRadius },
        uShowHeatmap: { value: 1.0 },
        uOpacity: { value: 0.94 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);

    // Subtle vertical dimple-anchor lines for orbiting planets
    this.tetherPositions = new Float32Array(this.maxPlanets * 2 * 3);
    this.tetherColors = new Float32Array(this.maxPlanets * 2 * 3);
    this.tetherGeometry = new THREE.BufferGeometry();
    this.tetherGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.tetherPositions, 3),
    );
    this.tetherGeometry.setAttribute('color', new THREE.BufferAttribute(this.tetherColors, 3));
    this.tetherMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.tetherLines = new THREE.LineSegments(this.tetherGeometry, this.tetherMaterial);
    this.tetherLines.renderOrder = 3;
    this.group.add(this.tetherLines);
  }

  /**
   * Re-evaluate exact Flamm's paraboloid + planetary dimple surface every frame.
   */
  public update(
    masses: readonly MassSource[],
    exaggeration: number,
    showHeatmap: boolean,
    elapsedTimeSec: number,
    opacityScale = 1.0,
  ): void {
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const curvAttr = this.geometry.getAttribute('aCurvature') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const curvArr = curvAttr.array as Float32Array;
    const count = curvArr.length;

    for (let i = 0; i < count; i++) {
      const x = this.baseXZ[i * 2];
      const z = this.baseXZ[i * 2 + 1];
      const sample = evaluateSpacetimeWell(x, z, masses, exaggeration);
      posArr[i * 3 + 1] = this.yBaseOffset + sample.height;
      curvArr[i] = sample.curvature;
    }

    posAttr.needsUpdate = true;
    curvAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();

    this.material.uniforms.uTime.value = elapsedTimeSec;
    this.material.uniforms.uShowHeatmap.value = showHeatmap ? 1.0 : 0.0;
    this.material.uniforms.uOpacity.value = 0.94 * opacityScale;

    // Update planet-to-dimple vertical tethers
    let pIdx = 0;
    for (const m of masses) {
      if (m.id === 'sun' || pIdx >= this.maxPlanets) continue;
      const sample = evaluateSpacetimeWell(m.x, m.z, masses, exaggeration);
      const topY = m.y ?? 0;
      const botY = this.yBaseOffset + sample.height;

      const base = pIdx * 6;
      this.tetherPositions[base] = m.x;
      this.tetherPositions[base + 1] = topY;
      this.tetherPositions[base + 2] = m.z;
      this.tetherPositions[base + 3] = m.x;
      this.tetherPositions[base + 4] = botY;
      this.tetherPositions[base + 5] = m.z;

      // Fade from cyan top to warm dimple tint at bottom
      this.tetherColors[base] = 0.35;
      this.tetherColors[base + 1] = 0.82;
      this.tetherColors[base + 2] = 1.0;
      this.tetherColors[base + 3] = showHeatmap ? 0.96 : 0.25;
      this.tetherColors[base + 4] = showHeatmap ? 0.65 : 0.72;
      this.tetherColors[base + 5] = showHeatmap ? 0.28 : 0.98;
      pIdx++;
    }
    this.tetherGeometry.setDrawRange(0, pIdx * 2);
    (this.tetherGeometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.tetherGeometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    this.tetherMaterial.opacity = 0.42 * opacityScale;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.tetherGeometry.dispose();
    this.tetherMaterial.dispose();
  }
}
