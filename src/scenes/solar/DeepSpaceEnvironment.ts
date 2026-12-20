import * as THREE from 'three';
import { SOLAR_SCENE_BOUNDS } from '../../physics/solarData';
import {
  NEBULA_FRAGMENT_SHADER,
  NEBULA_VERTEX_SHADER,
  STARFIELD_FRAGMENT_SHADER,
  STARFIELD_VERTEX_SHADER,
} from './shaders';

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Museum-grade deep-space backdrop:
 * - Procedural galactic Milky Way nebula sky dome
 * - Multi-spectral twinkling 4,200-star background field
 * - Subtle astronomical ecliptic compass ring around the spacetime sheet perimeter
 */
export class DeepSpaceEnvironment {
  public readonly group = new THREE.Group();

  private readonly nebulaGeo: THREE.SphereGeometry;
  private readonly nebulaMat: THREE.ShaderMaterial;
  private readonly starGeo: THREE.BufferGeometry;
  private readonly starMat: THREE.ShaderMaterial;
  private readonly compassGeo: THREE.BufferGeometry;
  private readonly compassMat: THREE.LineBasicMaterial;
  private readonly compassRingGeo: THREE.BufferGeometry;
  private readonly compassRingMat: THREE.LineBasicMaterial;

  constructor(pixelRatio = 1) {
    // 1. Procedural Nebula Sky Dome
    this.nebulaGeo = new THREE.SphereGeometry(340, 48, 32);
    this.nebulaMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const nebulaMesh = new THREE.Mesh(this.nebulaGeo, this.nebulaMat);
    nebulaMesh.renderOrder = -10;
    this.group.add(nebulaMesh);

    // 2. Multi-Layer Spectral Starfield
    const starCount = 4200;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);
    const rand = seededRandom(20261220);

    // Realistic astronomical spectral color distribution (O/B blue-white -> M warm orange)
    const spectralPalette: [number, number, number][] = [
      [0.68, 0.82, 1.0],  // O/B blue-white
      [0.88, 0.93, 1.0],  // A white-blue
      [1.0, 0.98, 0.94],  // F pure white
      [1.0, 0.93, 0.78],  // G solar yellow-white
      [1.0, 0.80, 0.58],  // K warm amber
      [1.0, 0.68, 0.48],  // M soft red-orange
    ];

    // Galactic plane basis vectors matching nebula shader normal
    const galNormal = new THREE.Vector3(0.28, 0.86, -0.42).normalize();
    const tmpRight = new THREE.Vector3(1, 0, 0).cross(galNormal).normalize();
    const tmpForward = galNormal.clone().cross(tmpRight).normalize();

    for (let i = 0; i < starCount; i++) {
      // 45% concentrated near the galactic plane, 55% isotropic celestial sphere
      const inBand = i < starCount * 0.45;
      let dir: THREE.Vector3;
      if (inBand) {
        const lon = rand() * Math.PI * 2;
        // Gaussian-like latitude concentration
        const lat = (rand() + rand() + rand() - 1.5) * 0.34;
        const cosLat = Math.cos(lat);
        dir = tmpRight
          .clone()
          .multiplyScalar(Math.cos(lon) * cosLat)
          .addScaledVector(tmpForward, Math.sin(lon) * cosLat)
          .addScaledVector(galNormal, Math.sin(lat))
          .normalize();
      } else {
        const u = rand() * 2 - 1;
        const theta = rand() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        dir = new THREE.Vector3(s * Math.cos(theta), u, s * Math.sin(theta));
      }

      const radius = 155 + rand() * 155;
      positions[i * 3] = dir.x * radius;
      positions[i * 3 + 1] = dir.y * radius;
      positions[i * 3 + 2] = dir.z * radius;

      const spec = spectralPalette[Math.floor(rand() * spectralPalette.length)];
      const brightness = 0.48 + Math.pow(rand(), 1.8) * 0.52;
      colors[i * 3] = spec[0] * brightness;
      colors[i * 3 + 1] = spec[1] * brightness;
      colors[i * 3 + 2] = spec[2] * brightness;

      sizes[i] = 1.0 + Math.pow(rand(), 3.4) * 3.8;
      phases[i] = rand() * Math.PI * 2;
    }

    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERTEX_SHADER,
      fragmentShader: STARFIELD_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
      },
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const stars = new THREE.Points(this.starGeo, this.starMat);
    stars.renderOrder = -5;
    this.group.add(stars);

    // 3. Subtle Ecliptic Astronomical Perimeter Compass Ring
    const rimR = SOLAR_SCENE_BOUNDS.spacetimeSheetRadius + 0.6;
    const rimY = -1.25;
    const ringPts: number[] = [];
    const ringSegs = 144;
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      ringPts.push(Math.cos(a) * rimR, rimY, Math.sin(a) * rimR);
    }
    this.compassRingGeo = new THREE.BufferGeometry();
    this.compassRingGeo.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));
    this.compassRingMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.group.add(new THREE.Line(this.compassRingGeo, this.compassRingMat));

    const tickPts: number[] = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const a = (deg * Math.PI) / 180;
      const major = deg % 30 === 0;
      const rIn = rimR - (major ? 1.8 : 0.7);
      const rOut = rimR + (major ? 1.2 : 0.3);
      tickPts.push(
        Math.cos(a) * rIn,
        rimY,
        Math.sin(a) * rIn,
        Math.cos(a) * rOut,
        rimY,
        Math.sin(a) * rOut,
      );
    }
    this.compassGeo = new THREE.BufferGeometry();
    this.compassGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
    this.compassMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.group.add(new THREE.LineSegments(this.compassGeo, this.compassMat));
  }

  public update(elapsedTimeSec: number): void {
    this.starMat.uniforms.uTime.value = elapsedTimeSec;
  }

  public setPixelRatio(pixelRatio: number): void {
    this.starMat.uniforms.uPixelRatio.value = pixelRatio;
  }

  public dispose(): void {
    this.nebulaGeo.dispose();
    this.nebulaMat.dispose();
    this.starGeo.dispose();
    this.starMat.dispose();
    this.compassGeo.dispose();
    this.compassMat.dispose();
    this.compassRingGeo.dispose();
    this.compassRingMat.dispose();
  }
}
