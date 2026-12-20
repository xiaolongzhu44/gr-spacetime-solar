import * as THREE from 'three';
import { keplerEllipsePoint } from '../../physics/grMath';
import {
  PLANET_BODIES,
  SOLAR_BODY_MAP,
  SOLAR_SCENE_BOUNDS,
} from '../../physics/solarData';
import type {
  BodyId,
  MassSource,
  PlanetId,
  SolarBodyData,
  SolarFocusBody,
} from '../../types/simulation';
import {
  createLabelSprite,
  createMoonTexture,
  createPlanetTexture,
  createSaturnRingTexture,
} from './planetTextures';
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  ATMOSPHERE_VERTEX_SHADER,
  CORONA_FRAGMENT_SHADER,
  CORONA_VERTEX_SHADER,
  SUN_FRAGMENT_SHADER,
  SUN_VERTEX_SHADER,
} from './shaders';

interface PlanetRuntime {
  data: SolarBodyData;
  id: PlanetId;
  orbitGroup: THREE.Group;
  tiltGroup: THREE.Group;
  mesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  orbitLine: THREE.LineLoop | null;
  labelSprite: THREE.Sprite;
  labelTexture: THREE.CanvasTexture;
  labelMaterial: THREE.SpriteMaterial;
  texture: THREE.CanvasTexture;
  meanAnomalyRad: number;
  position: THREE.Vector3;
  // Optional Earth features
  atmosphereMesh?: THREE.Mesh;
  moonPivot?: THREE.Group;
  moonMesh?: THREE.Mesh;
  moonTexture?: THREE.CanvasTexture;
  moonOrbitLine?: THREE.LineLoop;
  moonLabel?: { sprite: THREE.Sprite; texture: THREE.CanvasTexture; material: THREE.SpriteMaterial };
  // Optional Saturn rings
  ringMesh?: THREE.Mesh;
  ringTexture?: THREE.CanvasTexture;
}

/**
 * Solve Kepler's Equation M = E - e * sin(E) via 4 Newton-Raphson iterations.
 */
function solveKeplerEquation(meanAnomaly: number, eccentricity: number): number {
  let E = meanAnomaly + eccentricity * Math.sin(meanAnomaly);
  for (let i = 0; i < 4; i++) {
    const f = E - eccentricity * Math.sin(E) - meanAnomaly;
    const fPrime = 1 - eccentricity * Math.cos(E);
    E -= f / fPrime;
  }
  return E;
}

/**
 * Fix Three.js RingGeometry UVs to map U radially from 0 (inner) to 1 (outer) for 1D ring textures.
 */
function buildRadialRingGeometry(
  innerRadius: number,
  outerRadius: number,
  thetaSegments = 96,
): THREE.RingGeometry {
  const geo = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const span = Math.max(1e-5, outerRadius - innerRadius);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const u = (r - innerRadius) / span;
    uv.setXY(i, Math.min(1, Math.max(0, u)), 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Manages the Sun, all 8 planets, Earth's Moon, Saturn's Rings, orbital paths,
 * Simplified Chinese floating labels, selection halo, and clickable hit volumes.
 */
export class CelestialSystem {
  public readonly group = new THREE.Group();
  public readonly clickableMeshes: THREE.Object3D[] = [];

  private readonly sunMesh: THREE.Mesh;
  private readonly sunMaterial: THREE.ShaderMaterial;
  private readonly coronaMesh: THREE.Mesh;
  private readonly coronaMaterial: THREE.ShaderMaterial;
  private readonly sunLabel: {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
    material: THREE.SpriteMaterial;
  };
  private readonly sunLight: THREE.PointLight;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly planets = new Map<PlanetId, PlanetRuntime>();
  private readonly selectionRing: THREE.Mesh;
  private readonly selectionRingMat: THREE.MeshBasicMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Staggered initial orbital phase angles so the Solar System looks balanced on load
  private readonly initialPhases: Record<PlanetId, number> = {
    mercury: 0,
    venus: 1.18,
    earth: 2.35,
    mars: 4.15,
    jupiter: 0.72,
    saturn: 3.65,
    uranus: 5.15,
    neptune: 2.05,
  };

  constructor() {
    // 1. Lighting: warm solar PointLight + soft cosmic fill so night sides stay legible
    this.sunLight = new THREE.PointLight(0xfff1d6, 3.2, 260, 0.28);
    this.sunLight.position.set(0, 0, 0);
    this.group.add(this.sunLight);

    this.ambientLight = new THREE.AmbientLight(0x4b6285, 0.65);
    this.group.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0x7aa2d8, 0x1e293b, 0.48);
    this.group.add(this.hemiLight);

    // 2. Sun with animated GLSL plasma shader
    const sunData = SOLAR_BODY_MAP.sun;
    const sunGeo = new THREE.SphereGeometry(sunData.visualRadius, 64, 48);
    this.disposables.push(sunGeo);
    this.sunMaterial = new THREE.ShaderMaterial({
      vertexShader: SUN_VERTEX_SHADER,
      fragmentShader: SUN_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
      },
    });
    this.sunMesh = new THREE.Mesh(sunGeo, this.sunMaterial);
    this.sunMesh.userData.bodyId = 'sun' satisfies BodyId;
    this.sunMesh.renderOrder = 8;
    this.group.add(this.sunMesh);
    this.clickableMeshes.push(this.sunMesh);

    // Volumetric animated corona billboard
    const coronaGeo = new THREE.PlaneGeometry(sunData.visualRadius * 5.4, sunData.visualRadius * 5.4);
    this.disposables.push(coronaGeo);
    this.coronaMaterial = new THREE.ShaderMaterial({
      vertexShader: CORONA_VERTEX_SHADER,
      fragmentShader: CORONA_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coronaMesh = new THREE.Mesh(coronaGeo, this.coronaMaterial);
    this.coronaMesh.renderOrder = 9;
    this.group.add(this.coronaMesh);

    this.sunLabel = createLabelSprite(sunData.nameZh, '#fbbf24', 'r_s = 2.95 km');
    this.sunLabel.sprite.position.set(0, sunData.visualRadius + 2.4, 0);
    this.group.add(this.sunLabel.sprite);

    // 3. Build all 8 planets
    for (const body of PLANET_BODIES) {
      const planetId = body.id as PlanetId;
      const runtime = this.createPlanet(body, planetId);
      this.planets.set(planetId, runtime);
    }

    // 4. Selection highlight halo ring (orbits around the currently focused body)
    const selGeo = new THREE.RingGeometry(1.32, 1.48, 64);
    selGeo.rotateX(-Math.PI / 2);
    this.disposables.push(selGeo);
    this.selectionRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(selGeo, this.selectionRingMat);
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 14;
    this.group.add(this.selectionRing);
  }

  private createPlanet(body: SolarBodyData, id: PlanetId): PlanetRuntime {
    const orbitGroup = new THREE.Group();
    // Apply subtle authentic orbital inclination (scaled 0.45x so inner wells stay visually clear)
    const incRad = THREE.MathUtils.degToRad(body.inclinationDeg * 0.45);
    orbitGroup.rotation.z = incRad;
    this.group.add(orbitGroup);

    // Tilt group moves along the orbit; holds planet sphere, rings, atmosphere, moon
    const tiltGroup = new THREE.Group();
    orbitGroup.add(tiltGroup);

    const texture = createPlanetTexture(id);
    const sphereGeo = new THREE.SphereGeometry(body.visualRadius, 40, 32);
    this.disposables.push(sphereGeo);

    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: id === 'earth' ? 0.55 : id === 'jupiter' || id === 'saturn' ? 0.72 : 0.84,
      metalness: 0.04,
      emissive: new THREE.Color(body.color),
      emissiveIntensity: 0.06,
    });
    this.disposables.push(mat);

    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.rotation.z = THREE.MathUtils.degToRad(body.axialTiltDeg);
    mesh.userData.bodyId = id satisfies BodyId;
    mesh.renderOrder = 10;
    tiltGroup.add(mesh);

    // Generous invisible raycast hit sphere so small inner planets are effortless to click
    const hitRadius = Math.max(body.visualRadius * 1.9, 1.35);
    const hitGeo = new THREE.SphereGeometry(hitRadius, 12, 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(hitGeo, hitMat);
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.userData.bodyId = id satisfies BodyId;
    tiltGroup.add(hitMesh);
    this.clickableMeshes.push(hitMesh);

    // Standard orbital ellipse path for Venus..Neptune (Mercury uses GR rosette + optional Newtonian ellipse)
    let orbitLine: THREE.LineLoop | null = null;
    if (id !== 'mercury') {
      const segs = 160;
      const pts: number[] = [];
      for (let i = 0; i < segs; i++) {
        const E = (i / segs) * Math.PI * 2;
        const pt = keplerEllipsePoint(body.visualSemiMajorAxis, body.eccentricity, E);
        pts.push(pt.x, 0, pt.y);
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(body.color),
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.disposables.push(lineGeo, lineMat);
      orbitLine = new THREE.LineLoop(lineGeo, lineMat);
      orbitLine.renderOrder = 4;
      orbitGroup.add(orbitLine);
    }

    // Simplified Chinese floating label
    const label = createLabelSprite(body.nameZh, body.color);
    label.sprite.position.set(0, body.visualRadius + 1.35, 0);
    tiltGroup.add(label.sprite);

    const runtime: PlanetRuntime = {
      data: body,
      id,
      orbitGroup,
      tiltGroup,
      mesh,
      hitMesh,
      orbitLine,
      labelSprite: label.sprite,
      labelTexture: label.texture,
      labelMaterial: label.material,
      texture,
      meanAnomalyRad: this.initialPhases[id],
      position: new THREE.Vector3(),
    };

    // Earth atmospheric Rayleigh Fresnel rim & orbiting Moon
    if (id === 'earth') {
      const atmoGeo = new THREE.SphereGeometry(body.visualRadius * 1.12, 32, 24);
      const atmoMat = new THREE.ShaderMaterial({
        vertexShader: ATMOSPHERE_VERTEX_SHADER,
        fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(0x4fc3ff) },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      this.disposables.push(atmoGeo, atmoMat);
      runtime.atmosphereMesh = new THREE.Mesh(atmoGeo, atmoMat);
      runtime.atmosphereMesh.renderOrder = 11;
      tiltGroup.add(runtime.atmosphereMesh);

      if (body.moon) {
        const moonPivot = new THREE.Group();
        moonPivot.rotation.z = THREE.MathUtils.degToRad(5.14);
        tiltGroup.add(moonPivot);

        const moonTex = createMoonTexture();
        const moonGeo = new THREE.SphereGeometry(body.moon.visualRadius, 24, 18);
        const moonMat = new THREE.MeshStandardMaterial({
          map: moonTex,
          roughness: 0.92,
          metalness: 0.02,
          emissive: new THREE.Color(0x94a3b8),
          emissiveIntensity: 0.06,
        });
        this.disposables.push(moonGeo, moonMat);
        const moonMesh = new THREE.Mesh(moonGeo, moonMat);
        moonMesh.position.set(body.moon.visualOrbitRadius, 0, 0);
        moonMesh.renderOrder = 10;
        moonPivot.add(moonMesh);

        // Subtle lunar orbit ring
        const mPts: number[] = [];
        for (let i = 0; i < 64; i++) {
          const a = (i / 64) * Math.PI * 2;
          mPts.push(
            Math.cos(a) * body.moon.visualOrbitRadius,
            0,
            Math.sin(a) * body.moon.visualOrbitRadius,
          );
        }
        const mGeo = new THREE.BufferGeometry();
        mGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPts, 3));
        const mMat = new THREE.LineBasicMaterial({
          color: 0xcbd5e1,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        });
        this.disposables.push(mGeo, mMat);
        const moonOrbitLine = new THREE.LineLoop(mGeo, mMat);
        moonPivot.add(moonOrbitLine);

        const moonLabel = createLabelSprite(body.moon.nameZh, '#cbd5e1');
        moonLabel.sprite.scale.multiplyScalar(0.62);
        moonLabel.sprite.position.set(0, body.moon.visualRadius + 0.55, 0);
        moonMesh.add(moonLabel.sprite);

        runtime.moonPivot = moonPivot;
        runtime.moonMesh = moonMesh;
        runtime.moonTexture = moonTex;
        runtime.moonOrbitLine = moonOrbitLine;
        runtime.moonLabel = moonLabel;
      }
    }

    // Saturn translucent tilted ring system
    if (body.rings) {
      const ringGeo = buildRadialRingGeometry(
        body.rings.innerRadiusVisual,
        body.rings.outerRadiusVisual,
        96,
      );
      const ringTex = createSaturnRingTexture();
      const ringMat = new THREE.MeshStandardMaterial({
        map: ringTex,
        transparent: true,
        opacity: body.rings.opacity,
        roughness: 0.78,
        metalness: 0.05,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.disposables.push(ringGeo, ringMat);
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.rotation.y = THREE.MathUtils.degToRad(body.rings.tiltDeg);
      ringMesh.renderOrder = 11;
      tiltGroup.add(ringMesh);
      runtime.ringMesh = ringMesh;
      runtime.ringTexture = ringTex;
    }

    return runtime;
  }

  /**
   * Advance all planets, Sun plasma shader, corona billboard, Moon, labels, and selection halo.
   * Mercury's 2D position `(mercuryXZ.x, mercuryXZ.y)` comes directly from the RK4 GR integrator.
   */
  public update(params: {
    dtSim: number;
    elapsedSec: number;
    camera: THREE.Camera;
    mercuryXZ: { x: number; y: number };
    showOrbits: boolean;
    showLabels: boolean;
    focusBody: SolarFocusBody;
  }): void {
    const { dtSim, elapsedSec, camera, mercuryXZ, showOrbits, showLabels, focusBody } = params;

    // 1. Update Sun shader & corona billboard facing camera
    this.sunMaterial.uniforms.uTime.value = elapsedSec;
    this.coronaMaterial.uniforms.uTime.value = elapsedSec;
    this.sunMesh.rotation.y = elapsedSec * 0.08;
    this.coronaMesh.quaternion.copy(camera.quaternion);
    this.sunLabel.sprite.visible = showLabels;

    // 2. Update planets
    for (const p of this.planets.values()) {
      if (p.id === 'mercury') {
        p.tiltGroup.position.set(mercuryXZ.x, 0, mercuryXZ.y);
      } else {
        const omega = (2 * Math.PI) / p.data.visualOrbitalPeriodSec;
        p.meanAnomalyRad = (p.meanAnomalyRad + omega * dtSim) % (Math.PI * 2);
        const E = solveKeplerEquation(p.meanAnomalyRad, p.data.eccentricity);
        const pt = keplerEllipsePoint(p.data.visualSemiMajorAxis, p.data.eccentricity, E);
        p.tiltGroup.position.set(pt.x, 0, pt.y);
      }

      // Spin around tilted axis
      const spinSpeed = p.id === 'jupiter' || p.id === 'saturn' ? 0.95 : 0.45;
      p.mesh.rotation.y += dtSim * spinSpeed;

      // Update world position cache
      p.tiltGroup.getWorldPosition(p.position);

      if (p.orbitLine) {
        p.orbitLine.visible = showOrbits;
      }
      p.labelSprite.visible = showLabels;

      // Earth's Moon
      if (p.moonPivot && p.data.moon) {
        const moonOmega = (2 * Math.PI) / p.data.moon.visualOrbitPeriodSec;
        p.moonPivot.rotation.y += moonOmega * dtSim;
        if (p.moonOrbitLine) p.moonOrbitLine.visible = showOrbits;
        if (p.moonLabel) {
          p.moonLabel.sprite.visible = showLabels && focusBody === 'earth';
        }
      }
    }

    // 3. Selection halo ring around focused body
    if (focusBody === 'overview') {
      this.selectionRing.visible = false;
    } else {
      const targetPos = this.getBodyWorldPosition(focusBody);
      const bodyData = SOLAR_BODY_MAP[focusBody];
      const pulse = 1.0 + 0.06 * Math.sin(elapsedSec * 3.5);
      const rScale = bodyData.visualRadius * pulse;
      this.selectionRing.visible = true;
      this.selectionRing.position.copy(targetPos);
      this.selectionRing.scale.set(rScale, 1, rScale);
      this.selectionRing.rotation.y = elapsedSec * 0.6;
      this.selectionRingMat.color.set(bodyData.color);
    }
  }

  /**
   * Build live MassSource list for `evaluateSpacetimeWell` and `evaluateLatticeDisplacement`.
   */
  public getMassSources(): MassSource[] {
    const sun = SOLAR_BODY_MAP.sun;
    const sources: MassSource[] = [
      {
        id: 'sun',
        x: 0,
        y: 0,
        z: 0,
        visualMass: sun.visualMassWeight,
        softeningRadius: sun.visualSofteningRadius,
        schwarzschildVisual: SOLAR_SCENE_BOUNDS.sunVisualSchwarzschild,
      },
    ];

    for (const p of this.planets.values()) {
      sources.push({
        id: p.id,
        x: p.position.x,
        y: p.position.y,
        z: p.position.z,
        visualMass: p.data.visualMassWeight,
        softeningRadius: p.data.visualSofteningRadius,
        schwarzschildVisual: p.data.visualRadius * 0.25,
      });
    }
    return sources;
  }

  public getBodyWorldPosition(id: BodyId): THREE.Vector3 {
    if (id === 'sun') return new THREE.Vector3(0, 0, 0);
    const p = this.planets.get(id);
    return p ? p.position.clone() : new THREE.Vector3();
  }

  public dispose(): void {
    this.sunMaterial.dispose();
    this.coronaMaterial.dispose();
    this.sunLabel.texture.dispose();
    this.sunLabel.material.dispose();
    this.selectionRingMat.dispose();

    for (const p of this.planets.values()) {
      p.texture.dispose();
      p.labelTexture.dispose();
      p.labelMaterial.dispose();
      p.moonTexture?.dispose();
      p.moonLabel?.texture.dispose();
      p.moonLabel?.material.dispose();
      p.ringTexture?.dispose();
    }

    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
