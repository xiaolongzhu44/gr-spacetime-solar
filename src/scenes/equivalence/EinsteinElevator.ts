import * as THREE from 'three';
import { evaluateElevatorKinematics, type ElevatorKinematics } from '../../physics/grMath';
import type { ElevatorExperiment, ElevatorState } from '../../types/simulation';
import {
  HudBadgeSprite,
  VectorArrow3D,
  createGlowTexture,
  disposeObject3D,
} from './labelUtils';

const CABIN_W = 4.0;
const CABIN_H = 4.0;
const CABIN_D = 3.0;
const FLOOR_Y = -CABIN_H * 0.5; // -2.0 -> maps local y in [0, 4] to [-2, +2]

function localToWorldY(localY: number): number {
  return FLOOR_Y + localY;
}

/**
 * Create a crisp vertical meter-ruler CanvasTexture (0m to 4m).
 */
function createRulerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(8, 17, 36, 0.85)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

    // 4 meters tall, tick every 0.2m
    const totalMeters = 4.0;
    for (let i = 0; i <= 20; i++) {
      const m = (i / 20) * totalMeters;
      const py = canvas.height - (i / 20) * (canvas.height - 28) - 14;
      const isMajor = i % 5 === 0;
      const isHalf = i % 5 === 0 ? false : i % 2 === 0;

      ctx.strokeStyle = isMajor ? '#38bdf8' : 'rgba(148, 163, 184, 0.65)';
      ctx.lineWidth = isMajor ? 3 : 1.5;
      const tickLen = isMajor ? 48 : isHalf ? 30 : 18;
      ctx.beginPath();
      ctx.moveTo(canvas.width - 6, py);
      ctx.lineTo(canvas.width - 6 - tickLen, py);
      ctx.stroke();

      if (isMajor) {
        ctx.fillStyle = '#e0f2fe';
        ctx.font = '700 28px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${m.toFixed(0)}m`, 14, py);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Create a stylized procedural Earth dome texture for planetary ground / gravity well context.
 */
function createEarthTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep ocean gradient
    const ocean = ctx.createLinearGradient(0, 0, 0, 256);
    ocean.addColorStop(0, '#1d4ed8');
    ocean.addColorStop(0.5, '#0f3a7a');
    ocean.addColorStop(1, '#082048');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle latitude/longitude coordinate grid
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Stylized continental patches
    const blobs = [
      { x: 110, y: 90, rx: 58, ry: 28, rot: 0.2 },
      { x: 240, y: 120, rx: 72, ry: 34, rot: -0.15 },
      { x: 375, y: 85, rx: 64, ry: 30, rot: 0.25 },
      { x: 430, y: 165, rx: 48, ry: 24, rot: -0.3 },
      { x: 165, y: 175, rx: 45, ry: 22, rot: 0.1 },
    ];
    for (const b of blobs) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, b.rx);
      grad.addColorStop(0, 'rgba(34, 197, 94, 0.72)');
      grad.addColorStop(0.7, 'rgba(21, 128, 61, 0.55)');
      grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.rx, b.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft atmospheric cloud wisps
    ctx.fillStyle = 'rgba(224, 242, 254, 0.18)';
    for (let i = 0; i < 12; i++) {
      const cx = (i * 53 + 24) % 512;
      const cy = 40 + ((i * 37) % 176);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 42, 7, 0.08 * (i % 3 - 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Create a glowing stylized 3D feather mesh group (vane + curved rachis spine).
 */
function createFeatherMesh(): THREE.Group {
  const group = new THREE.Group();

  // Central shaft (rachis)
  const shaftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.28, -0.05, 0),
    new THREE.Vector3(-0.08, 0.02, 0),
    new THREE.Vector3(0.12, 0.05, 0),
    new THREE.Vector3(0.30, 0.01, 0),
  ]);
  const shaftGeo = new THREE.TubeGeometry(shaftCurve, 16, 0.014, 8, false);
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xbae6fd,
    emissiveIntensity: 0.75,
    roughness: 0.25,
  });
  group.add(new THREE.Mesh(shaftGeo, shaftMat));

  // Tapered feather vane shape
  const vaneShape = new THREE.Shape();
  vaneShape.moveTo(-0.18, 0);
  vaneShape.quadraticCurveTo(-0.05, 0.12, 0.14, 0.085);
  vaneShape.quadraticCurveTo(0.28, 0.045, 0.32, 0.005);
  vaneShape.quadraticCurveTo(0.26, -0.065, 0.10, -0.085);
  vaneShape.quadraticCurveTo(-0.07, -0.09, -0.18, 0);

  const vaneGeo = new THREE.ShapeGeometry(vaneShape, 16);
  const vaneMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.55,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    roughness: 0.3,
  });
  const vane = new THREE.Mesh(vaneGeo, vaneMat);
  vane.position.y = 0.02;
  group.add(vane);

  // Subtle soft glow halo sprite
  const haloTex = createGlowTexture('#ffffff', '#38bdf8');
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(0.7, 0.45, 1);
  group.add(halo);

  return group;
}

/**
 * Experiment A: 爱因斯坦电梯与等效原理 (Einstein Elevator & Equivalence Principle).
 */
export class EinsteinElevatorExperiment {
  public readonly root: THREE.Group;

  // Cabin structural & scale visuals
  private readonly cabinGroup: THREE.Group;
  private readonly floorPadMat: THREE.MeshStandardMaterial;
  private readonly floorAccelArrowLeft: VectorArrow3D;
  private readonly floorAccelArrowRight: VectorArrow3D;

  // Drop objects (heavy apple/ball + feather + tidal vertical pair)
  private readonly dropGroup: THREE.Group;
  private readonly ballGroup: THREE.Group;
  private readonly featherGroup: THREE.Group;
  private readonly tidalTopBall: THREE.Mesh;
  private readonly tidalBottomBall: THREE.Mesh;
  private readonly tidalHorizLeftBall: THREE.Mesh;
  private readonly tidalHorizRightBall: THREE.Mesh;
  private readonly tidalRingLine: THREE.Line;
  private readonly tidalRingPositions: Float32Array;
  private readonly tidalArrows: {
    left: VectorArrow3D;
    right: VectorArrow3D;
    top: VectorArrow3D;
    bottom: VectorArrow3D;
  };
  private readonly ballTrailLine: THREE.Line;
  private readonly featherTrailLine: THREE.Line;
  private readonly ballTrailPositions: Float32Array;
  private readonly featherTrailPositions: Float32Array;

  // Laser emitter, curved/straight beam, reference line, target hit spot, photon pulse
  private readonly laserGroup: THREE.Group;
  private readonly laserBeamLine: THREE.Line;
  private readonly laserBeamPositions: Float32Array;
  private readonly laserGlowTubePositions: Float32Array;
  private readonly laserGlowLine: THREE.Line;
  private readonly laserHitSpot: THREE.Mesh;
  private readonly laserHitHalo: THREE.Sprite;
  private readonly laserPulseSprite: THREE.Sprite;
  private readonly laserDeflectionBracket: THREE.Line;
  private readonly laserDeflectionBracketPos: Float32Array;

  // Mode-specific external environments
  private readonly earthGroup: THREE.Group;
  private readonly earthSphere: THREE.Mesh;
  private readonly tidalGravityLines: THREE.LineSegments;
  private readonly rocketGroup: THREE.Group;
  private readonly thrusterOuterCone: THREE.Mesh;
  private readonly thrusterInnerCone: THREE.Mesh;
  private readonly thrusterGlowSprite: THREE.Sprite;
  private readonly exhaustParticles: THREE.Points;
  private readonly exhaustPositions: Float32Array;
  private readonly starStreaks: THREE.LineSegments;
  private readonly starStreakPositions: Float32Array;
  private readonly freeFallCableGroup: THREE.Group;
  private readonly cableSparkSprite: THREE.Sprite;
  private readonly freeFallDriftLines: THREE.LineSegments;
  private readonly freeFallDriftPositions: Float32Array;

  // HUD badges
  private readonly floorAccelBadge: HudBadgeSprite;
  private readonly ballAccelBadge: HudBadgeSprite;
  private readonly modeTitleBadge: HudBadgeSprite;
  private readonly laserDeflectionBadge: HudBadgeSprite;
  private readonly tidalHorizBadge: HudBadgeSprite;
  private readonly tidalVertBadge: HudBadgeSprite;

  // Animation helpers
  private elapsedSec = 0;
  private readonly laserMaxSegments = 32;

  constructor() {
    this.root = new THREE.Group();
    this.cabinGroup = new THREE.Group();
    this.root.add(this.cabinGroup);

    // ------------------------------------------------------------------
    // 1. Futuristic Glass-Fronted Laboratory Cabin
    // ------------------------------------------------------------------
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.28,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });

    // Floor & ceiling slabs
    const slabGeo = new THREE.BoxGeometry(CABIN_W + 0.24, 0.14, CABIN_D + 0.24);
    const floorSlab = new THREE.Mesh(slabGeo, frameMat);
    floorSlab.position.y = FLOOR_Y - 0.07;
    this.cabinGroup.add(floorSlab);

    const ceilSlab = new THREE.Mesh(slabGeo, frameMat);
    ceilSlab.position.y = FLOOR_Y + CABIN_H + 0.07;
    this.cabinGroup.add(ceilSlab);

    // Four vertical metallic corner pillars + glowing cyan inner edge strips
    const pillarGeo = new THREE.BoxGeometry(0.11, CABIN_H, 0.11);
    const stripGeo = new THREE.BoxGeometry(0.025, CABIN_H - 0.1, 0.025);
    const corners: [number, number][] = [
      [-CABIN_W * 0.5, -CABIN_D * 0.5],
      [CABIN_W * 0.5, -CABIN_D * 0.5],
      [-CABIN_W * 0.5, CABIN_D * 0.5],
      [CABIN_W * 0.5, CABIN_D * 0.5],
    ];
    for (const [cx, cz] of corners) {
      const pillar = new THREE.Mesh(pillarGeo, frameMat);
      pillar.position.set(cx, 0, cz);
      this.cabinGroup.add(pillar);

      const strip = new THREE.Mesh(stripGeo, accentMat);
      strip.position.set(cx * 0.96, 0, cz * 0.96);
      this.cabinGroup.add(strip);
    }

    // Translucent glass side walls & back wall
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      emissive: 0x0c2448,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.24,
      roughness: 0.15,
      metalness: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(CABIN_W, CABIN_H), glassMat);
    backWall.position.set(0, 0, -CABIN_D * 0.5);
    this.cabinGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(CABIN_D, CABIN_H), glassMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-CABIN_W * 0.5, 0, 0);
    this.cabinGroup.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(CABIN_D, CABIN_H), glassMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(CABIN_W * 0.5, 0, 0);
    this.cabinGroup.add(rightWall);

    // Subtle interior horizontal meter grid lines on the back wall
    const backGridVerts: number[] = [];
    for (let m = 0; m <= 4; m++) {
      const y = localToWorldY(m);
      backGridVerts.push(-CABIN_W * 0.48, y, -CABIN_D * 0.49, CABIN_W * 0.48, y, -CABIN_D * 0.49);
    }
    for (let x = -1.5; x <= 1.5; x += 0.75) {
      backGridVerts.push(x, FLOOR_Y + 0.02, -CABIN_D * 0.49, x, FLOOR_Y + CABIN_H - 0.02, -CABIN_D * 0.49);
    }
    const backGridGeo = new THREE.BufferGeometry();
    backGridGeo.setAttribute('position', new THREE.Float32BufferAttribute(backGridVerts, 3));
    const backGridMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
    });
    this.cabinGroup.add(new THREE.LineSegments(backGridGeo, backGridMat));

    // Interior vertical meter ruler strip on back-left wall
    const rulerTex = createRulerTexture();
    const rulerMat = new THREE.MeshBasicMaterial({
      map: rulerTex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const rulerPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.62, CABIN_H - 0.12), rulerMat);
    rulerPlane.position.set(-CABIN_W * 0.5 + 0.34, 0, -CABIN_D * 0.48);
    this.cabinGroup.add(rulerPlane);

    // Glowing floor scale / accelerometer sensor pad
    this.floorPadMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.4,
    });
    const floorPad = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.055, 1.3), this.floorPadMat);
    floorPad.position.set(0, FLOOR_Y + 0.028, 0);
    this.cabinGroup.add(floorPad);

    // Upward normal-force / proper acceleration arrows beneath floor (for 1g modes)
    this.floorAccelArrowLeft = new VectorArrow3D(0x38bdf8, 0.045, 0.11);
    this.floorAccelArrowRight = new VectorArrow3D(0x38bdf8, 0.045, 0.11);
    this.floorAccelArrowLeft.setOriginAndVector(
      new THREE.Vector3(-1.05, FLOOR_Y - 1.15, 0),
      new THREE.Vector3(0, 0.95, 0),
    );
    this.floorAccelArrowRight.setOriginAndVector(
      new THREE.Vector3(1.05, FLOOR_Y - 1.15, 0),
      new THREE.Vector3(0, 0.95, 0),
    );
    this.cabinGroup.add(this.floorAccelArrowLeft.group, this.floorAccelArrowRight.group);

    // Overhead electromagnetic release clamps at y = 3.2m
    const clampGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.14, 16);
    const clampMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      metalness: 0.7,
      roughness: 0.3,
    });
    for (const cx of [-0.75, 0.75]) {
      const clamp = new THREE.Mesh(clampGeo, clampMat);
      clamp.position.set(cx, localToWorldY(3.52), 0);
      this.cabinGroup.add(clamp);
    }

    // ------------------------------------------------------------------
    // 2. Vacuum Drop Objects (Ball + Feather + Tidal 4-Sphere Set)
    // ------------------------------------------------------------------
    this.dropGroup = new THREE.Group();
    this.cabinGroup.add(this.dropGroup);

    // Heavy sphere / Einstein apple (metallic crimson-gold)
    this.ballGroup = new THREE.Group();
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 28, 28),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        metalness: 0.55,
        roughness: 0.2,
      }),
    );
    this.ballGroup.add(ballMesh);
    const ballHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#fef3c7', '#f59e0b'),
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ballHalo.scale.set(0.85, 0.85, 1);
    this.ballGroup.add(ballHalo);
    this.dropGroup.add(this.ballGroup);

    // Glowing vacuum feather
    this.featherGroup = createFeatherMesh();
    this.dropGroup.add(this.featherGroup);

    // Drop motion trails
    this.ballTrailPositions = new Float32Array(2 * 3);
    const ballTrailGeo = new THREE.BufferGeometry();
    ballTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.ballTrailPositions, 3));
    this.ballTrailLine = new THREE.Line(
      ballTrailGeo,
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55 }),
    );
    this.dropGroup.add(this.ballTrailLine);

    this.featherTrailPositions = new Float32Array(2 * 3);
    const featherTrailGeo = new THREE.BufferGeometry();
    featherTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.featherTrailPositions, 3));
    this.featherTrailLine = new THREE.Line(
      featherTrailGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 }),
    );
    this.dropGroup.add(this.featherTrailLine);

    // Tidal mode 4 spheres (2 horizontal cyan + 2 vertical amber)
    const tidalSphereGeo = new THREE.SphereGeometry(0.18, 24, 24);
    const tidalHorizMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.3,
    });
    const tidalVertMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
      roughness: 0.2,
      metalness: 0.3,
    });
    this.tidalHorizLeftBall = new THREE.Mesh(tidalSphereGeo, tidalHorizMat);
    this.tidalHorizRightBall = new THREE.Mesh(tidalSphereGeo, tidalHorizMat);
    this.tidalTopBall = new THREE.Mesh(tidalSphereGeo, tidalVertMat);
    this.tidalBottomBall = new THREE.Mesh(tidalSphereGeo, tidalVertMat);
    this.dropGroup.add(
      this.tidalHorizLeftBall,
      this.tidalHorizRightBall,
      this.tidalTopBall,
      this.tidalBottomBall,
    );

    // Glowing deforming tidal ellipse ring connecting the 4 spheres
    const tidalRingSegs = 48;
    this.tidalRingPositions = new Float32Array((tidalRingSegs + 1) * 3);
    const tidalRingGeo = new THREE.BufferGeometry();
    tidalRingGeo.setAttribute('position', new THREE.BufferAttribute(this.tidalRingPositions, 3));
    this.tidalRingLine = new THREE.Line(
      tidalRingGeo,
      new THREE.LineBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.8,
      }),
    );
    this.dropGroup.add(this.tidalRingLine);

    this.tidalArrows = {
      left: new VectorArrow3D(0x22d3ee, 0.032, 0.085),
      right: new VectorArrow3D(0x22d3ee, 0.032, 0.085),
      top: new VectorArrow3D(0xfbbf24, 0.032, 0.085),
      bottom: new VectorArrow3D(0xfbbf24, 0.032, 0.085),
    };
    this.dropGroup.add(
      this.tidalArrows.left.group,
      this.tidalArrows.right.group,
      this.tidalArrows.top.group,
      this.tidalArrows.bottom.group,
    );

    // ------------------------------------------------------------------
    // 3. Side-Mounted Laser Emitter, Reference Line & Target Wall
    // ------------------------------------------------------------------
    this.laserGroup = new THREE.Group();
    this.cabinGroup.add(this.laserGroup);

    const laserY = localToWorldY(CABIN_H * 0.65);

    // Laser emitter barrel on left wall
    const emitterBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.34, 16),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.8,
        roughness: 0.25,
      }),
    );
    emitterBody.rotation.z = -Math.PI / 2;
    emitterBody.position.set(-CABIN_W * 0.5 + 0.14, laserY, 0);
    this.laserGroup.add(emitterBody);

    const emitterLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.06, 16),
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xf43f5e,
        emissiveIntensity: 1.5,
      }),
    );
    emitterLens.rotation.z = -Math.PI / 2;
    emitterLens.position.set(-CABIN_W * 0.5 + 0.32, laserY, 0);
    this.laserGroup.add(emitterLens);

    // Opposite target wall strip & straight-line reference dashed line
    const targetStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 1.55, 0.42),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x0f172a,
        metalness: 0.5,
        roughness: 0.4,
      }),
    );
    targetStrip.position.set(CABIN_W * 0.5 - 0.03, laserY - 0.35, 0);
    this.laserGroup.add(targetStrip);

    // Straight horizontal reference dashed line at y = laserStartY
    const refLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-CABIN_W * 0.5 + 0.3, laserY, 0),
      new THREE.Vector3(CABIN_W * 0.5 - 0.05, laserY, 0),
    ]);
    const refLine = new THREE.Line(
      refLineGeo,
      new THREE.LineDashedMaterial({
        color: 0x94a3b8,
        dashSize: 0.16,
        gapSize: 0.12,
        transparent: true,
        opacity: 0.55,
      }),
    );
    refLine.computeLineDistances();
    this.laserGroup.add(refLine);

    // Bullseye ring on target wall at straight-line height
    const bullseye = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.095, 24),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide }),
    );
    bullseye.rotation.y = -Math.PI / 2;
    bullseye.position.set(CABIN_W * 0.5 - 0.06, laserY, 0);
    this.laserGroup.add(bullseye);

    // Curved/straight laser beam (core + subtle glow ribbon line)
    this.laserBeamPositions = new Float32Array((this.laserMaxSegments + 1) * 3);
    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute('position', new THREE.BufferAttribute(this.laserBeamPositions, 3));
    this.laserBeamLine = new THREE.Line(
      beamGeo,
      new THREE.LineBasicMaterial({ color: 0xffe4e6, transparent: true, opacity: 0.98 }),
    );
    this.laserGroup.add(this.laserBeamLine);

    this.laserGlowTubePositions = new Float32Array((this.laserMaxSegments + 1) * 3);
    const beamGlowGeo = new THREE.BufferGeometry();
    beamGlowGeo.setAttribute('position', new THREE.BufferAttribute(this.laserGlowTubePositions, 3));
    this.laserGlowLine = new THREE.Line(
      beamGlowGeo,
      new THREE.LineBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.laserGroup.add(this.laserGlowLine);

    // Traveling photon pulse sprite
    this.laserPulseSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#ffffff', '#fb7185'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.laserPulseSprite.scale.set(0.55, 0.55, 1);
    this.laserGroup.add(this.laserPulseSprite);

    // Hit spot on right target wall
    this.laserHitSpot = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e }),
    );
    this.laserGroup.add(this.laserHitSpot);

    this.laserHitHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#fff1f2', '#f43f5e'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.laserHitHalo.scale.set(0.55, 0.55, 1);
    this.laserGroup.add(this.laserHitHalo);

    // Vertical deflection bracket on right wall showing Delta y
    this.laserDeflectionBracketPos = new Float32Array(2 * 3);
    const bracketGeo = new THREE.BufferGeometry();
    bracketGeo.setAttribute('position', new THREE.BufferAttribute(this.laserDeflectionBracketPos, 3));
    this.laserDeflectionBracket = new THREE.Line(
      bracketGeo,
      new THREE.LineBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.9 }),
    );
    this.laserGroup.add(this.laserDeflectionBracket);

    // ------------------------------------------------------------------
    // 4. Environment A: Curved Planetary Earth Surface + Tidal Lines
    // ------------------------------------------------------------------
    this.earthGroup = new THREE.Group();
    this.root.add(this.earthGroup);

    const earthRadius = 11.0;
    const earthTex = createEarthTexture();
    this.earthSphere = new THREE.Mesh(
      new THREE.SphereGeometry(earthRadius, 56, 40),
      new THREE.MeshStandardMaterial({
        map: earthTex,
        roughness: 0.72,
        metalness: 0.08,
        emissive: 0x0c2d5e,
        emissiveIntensity: 0.35,
      }),
    );
    this.earthGroup.add(this.earthSphere);

    // Glowing atmospheric halo rim
    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(earthRadius * 1.018, 48, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.earthSphere.add(atmoMesh);

    // Converging radial gravity field lines (visible in tidal mode!)
    const radialVerts: number[] = [];
    const numRays = 7;
    for (let i = 0; i < numRays; i++) {
      const angle = ((i / (numRays - 1)) - 0.5) * 0.58;
      const rInner = 0.0;
      const rOuter = 9.5;
      // Centered at planet center (0, -7.8, 0) in tidal mode
      radialVerts.push(
        Math.sin(angle) * rInner,
        -7.8 + Math.cos(angle) * rInner,
        -0.3,
        Math.sin(angle) * rOuter,
        -7.8 + Math.cos(angle) * rOuter,
        -0.3,
      );
    }
    const radialGeo = new THREE.BufferGeometry();
    radialGeo.setAttribute('position', new THREE.Float32BufferAttribute(radialVerts, 3));
    this.tidalGravityLines = new THREE.LineSegments(
      radialGeo,
      new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
      }),
    );
    this.root.add(this.tidalGravityLines);

    // ------------------------------------------------------------------
    // 5. Environment B: Deep-Space Accelerating Rocket Thruster & Star Streaks
    // ------------------------------------------------------------------
    this.rocketGroup = new THREE.Group();
    this.root.add(this.rocketGroup);

    // Rocket nozzle bell mounted under floor slab
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.92, 0.85, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        metalness: 0.85,
        roughness: 0.25,
        side: THREE.DoubleSide,
      }),
    );
    nozzle.position.set(0, FLOOR_Y - 0.52, 0);
    this.rocketGroup.add(nozzle);

    // Outer plasma plume cone
    const outerConeGeo = new THREE.ConeGeometry(0.82, 3.2, 24, 1, true);
    outerConeGeo.rotateX(Math.PI); // tip pointing downward
    outerConeGeo.translate(0, -1.6, 0);
    this.thrusterOuterCone = new THREE.Mesh(
      outerConeGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.thrusterOuterCone.position.set(0, FLOOR_Y - 0.92, 0);
    this.rocketGroup.add(this.thrusterOuterCone);

    // Inner blue-white fusion core cone
    const innerConeGeo = new THREE.ConeGeometry(0.42, 2.25, 20, 1, true);
    innerConeGeo.rotateX(Math.PI);
    innerConeGeo.translate(0, -1.125, 0);
    this.thrusterInnerCone = new THREE.Mesh(
      innerConeGeo,
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.thrusterInnerCone.position.set(0, FLOOR_Y - 0.92, 0);
    this.rocketGroup.add(this.thrusterInnerCone);

    // Thruster bright glow sprite
    this.thrusterGlowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#ffffff', '#fb923c'),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.thrusterGlowSprite.position.set(0, FLOOR_Y - 1.35, 0);
    this.thrusterGlowSprite.scale.set(2.8, 2.8, 1);
    this.rocketGroup.add(this.thrusterGlowSprite);

    // Exhaust particles streaming downward
    const numExhaust = 70;
    this.exhaustPositions = new Float32Array(numExhaust * 3);
    for (let i = 0; i < numExhaust; i++) {
      const ang = (i * 2.3999) % (Math.PI * 2);
      const rad = 0.1 + ((i * 17) % 100) / 140;
      const depth = ((i * 31) % 100) / 100;
      this.exhaustPositions[i * 3] = Math.cos(ang) * rad * (0.4 + depth);
      this.exhaustPositions[i * 3 + 1] = FLOOR_Y - 0.95 - depth * 3.8;
      this.exhaustPositions[i * 3 + 2] = Math.sin(ang) * rad * (0.4 + depth);
    }
    const exhaustGeo = new THREE.BufferGeometry();
    exhaustGeo.setAttribute('position', new THREE.BufferAttribute(this.exhaustPositions, 3));
    this.exhaustParticles = new THREE.Points(
      exhaustGeo,
      new THREE.PointsMaterial({
        color: 0xfdba74,
        size: 0.14,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.rocketGroup.add(this.exhaustParticles);

    // Passing star streaks rushing downward in deep space (conveying upward 1g acceleration!)
    const numStreaks = 34;
    this.starStreakPositions = new Float32Array(numStreaks * 2 * 3);
    for (let i = 0; i < numStreaks; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = side * (3.2 + ((i * 29) % 100) / 16);
      const sy = -7 + ((i * 43) % 140) / 10;
      const sz = -6 + ((i * 19) % 100) / 12;
      this.starStreakPositions[i * 6] = sx;
      this.starStreakPositions[i * 6 + 1] = sy;
      this.starStreakPositions[i * 6 + 2] = sz;
      this.starStreakPositions[i * 6 + 3] = sx;
      this.starStreakPositions[i * 6 + 4] = sy + 0.65;
      this.starStreakPositions[i * 6 + 5] = sz;
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(this.starStreakPositions, 3));
    this.starStreaks = new THREE.LineSegments(
      streakGeo,
      new THREE.LineBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.5,
      }),
    );
    this.rocketGroup.add(this.starStreaks);

    // ------------------------------------------------------------------
    // 6. Environment C: Free-Fall Snapped Cable & Upward Parallax Streamers
    // ------------------------------------------------------------------
    this.freeFallCableGroup = new THREE.Group();
    this.root.add(this.freeFallCableGroup);

    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, FLOOR_Y + CABIN_H + 0.14, 0),
      new THREE.Vector3(0.08, FLOOR_Y + CABIN_H + 0.55, 0.04),
      new THREE.Vector3(-0.14, FLOOR_Y + CABIN_H + 0.95, -0.05),
      new THREE.Vector3(0.18, FLOOR_Y + CABIN_H + 1.28, 0.06),
    ]);
    const cableMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 16, 0.045, 8, false),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.3 }),
    );
    this.freeFallCableGroup.add(cableMesh);

    this.cableSparkSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture('#fef08a', '#f97316'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.cableSparkSprite.position.set(0.18, FLOOR_Y + CABIN_H + 1.28, 0.06);
    this.cableSparkSprite.scale.set(0.7, 0.7, 1);
    this.freeFallCableGroup.add(this.cableSparkSprite);

    const numDrift = 24;
    this.freeFallDriftPositions = new Float32Array(numDrift * 2 * 3);
    for (let i = 0; i < numDrift; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = side * (3.1 + ((i * 23) % 100) / 18);
      const sy = -6 + ((i * 37) % 120) / 10;
      const sz = -4 + ((i * 13) % 80) / 12;
      this.freeFallDriftPositions[i * 6] = sx;
      this.freeFallDriftPositions[i * 6 + 1] = sy;
      this.freeFallDriftPositions[i * 6 + 2] = sz;
      this.freeFallDriftPositions[i * 6 + 3] = sx;
      this.freeFallDriftPositions[i * 6 + 4] = sy - 0.55;
      this.freeFallDriftPositions[i * 6 + 5] = sz;
    }
    const driftGeo = new THREE.BufferGeometry();
    driftGeo.setAttribute('position', new THREE.BufferAttribute(this.freeFallDriftPositions, 3));
    this.freeFallDriftLines = new THREE.LineSegments(
      driftGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.38 }),
    );
    this.freeFallCableGroup.add(this.freeFallDriftLines);

    // ------------------------------------------------------------------
    // 7. Floating HUD Badges
    // ------------------------------------------------------------------
    this.floorAccelBadge = new HudBadgeSprite({
      text: '地板加速度计: +1.00 g',
      subtext: '向上固有加速度 +9.81 m/s²',
      accentColor: '#38bdf8',
      scale: 1.48,
    });
    this.floorAccelBadge.sprite.position.set(0, FLOOR_Y - 0.4, 1.35);
    this.cabinGroup.add(this.floorAccelBadge.sprite);

    this.ballAccelBadge = new HudBadgeSprite({
      text: '自由落体: 0.00 g',
      subtext: '真空同速下落 (惯性测地线)',
      accentColor: '#fbbf24',
      scale: 1.32,
    });
    this.cabinGroup.add(this.ballAccelBadge.sprite);

    this.modeTitleBadge = new HudBadgeSprite({
      text: '地球引力场 · g = 9.81 m/s²',
      subtext: '局域等效于 +1g 加速火箭',
      accentColor: '#38bdf8',
      scale: 1.72,
    });
    this.modeTitleBadge.sprite.position.set(0, FLOOR_Y + CABIN_H + 0.56, 0);
    this.cabinGroup.add(this.modeTitleBadge.sprite);

    this.laserDeflectionBadge = new HudBadgeSprite({
      text: '光线弯曲 Δy = 0.00 m',
      accentColor: '#fb7185',
      scale: 1.2,
    });
    this.laserGroup.add(this.laserDeflectionBadge.sprite);

    this.tidalHorizBadge = new HudBadgeSprite({
      text: '水平潮汐压缩 → ←',
      accentColor: '#22d3ee',
      scale: 1.15,
    });
    this.tidalVertBadge = new HudBadgeSprite({
      text: '径向潮汐拉伸 ↑ ↓',
      accentColor: '#fbbf24',
      scale: 1.15,
    });
    this.dropGroup.add(this.tidalHorizBadge.sprite, this.tidalVertBadge.sprite);
  }

  public update(params: {
    state: ElevatorState;
    experiment: ElevatorExperiment;
    progress: number;
    showAccelerometers: boolean;
    dt: number;
    playing: boolean;
  }): ElevatorKinematics {
    const { state, experiment, progress, showAccelerometers, dt, playing } = params;
    if (playing) {
      this.elapsedSec += dt;
    }

    const kin = evaluateElevatorKinematics(state, progress, CABIN_W, CABIN_H);
    const showDrop = experiment === 'drop' || experiment === 'both';
    const showLaser = experiment === 'laser' || experiment === 'both';
    const isTidal = state === 'tidal';

    // ------------------------------------------------------------------
    // 1. Environment visibility & dynamics per ElevatorState
    // ------------------------------------------------------------------
    const showEarth = state === 'earth_gravity' || state === 'free_fall' || state === 'tidal';
    this.earthGroup.visible = showEarth;
    this.rocketGroup.visible = state === 'rocket_accel';
    this.freeFallCableGroup.visible = state === 'free_fall';
    this.tidalGravityLines.visible = isTidal;

    if (state === 'earth_gravity') {
      // Planet surface directly under cabin floor
      this.earthSphere.scale.setScalar(1.0);
      this.earthGroup.position.set(0, FLOOR_Y - 11.18, 0);
      this.earthSphere.rotation.y += dt * 0.03;

      this.floorAccelArrowLeft.group.visible = true;
      this.floorAccelArrowRight.group.visible = true;
      this.floorPadMat.color.setHex(0x0ea5e9);
      this.floorPadMat.emissive.setHex(0x38bdf8);
      this.floorPadMat.emissiveIntensity = 0.95;

      this.modeTitleBadge.update({
        text: '静止于地球表面 · 引力场 1.00 g',
        subtext: '地表支持力推动电梯向上加速 · 局域等效于加速火箭',
        accentColor: '#38bdf8',
      });
      this.floorAccelBadge.update({
        text: '地板加速度计: +1.00 g',
        subtext: '地表向上支持力 (+9.81 m/s²)',
        accentColor: '#38bdf8',
      });
    } else if (state === 'rocket_accel') {
      this.floorAccelArrowLeft.group.visible = true;
      this.floorAccelArrowRight.group.visible = true;
      this.floorPadMat.color.setHex(0xf97316);
      this.floorPadMat.emissive.setHex(0xfb923c);
      this.floorPadMat.emissiveIntensity = 1.05;

      // Flickering rocket plume
      const flicker = 1 + 0.12 * Math.sin(this.elapsedSec * 36) + 0.07 * Math.cos(this.elapsedSec * 61);
      this.thrusterOuterCone.scale.set(1, flicker, 1);
      this.thrusterInnerCone.scale.set(1, 0.94 + 0.14 * Math.cos(this.elapsedSec * 48), 1);
      this.thrusterGlowSprite.scale.set(2.6 * flicker, 2.6 * flicker, 1);

      // Animate exhaust particles & downward rushing star streaks
      if (playing) {
        const exhaustArr = this.exhaustPositions;
        for (let i = 0; i < exhaustArr.length / 3; i++) {
          exhaustArr[i * 3 + 1] -= dt * (5.2 + (i % 5) * 0.6);
          if (exhaustArr[i * 3 + 1] < FLOOR_Y - 4.8) {
            exhaustArr[i * 3 + 1] = FLOOR_Y - 0.95;
          }
        }
        this.exhaustParticles.geometry.attributes.position.needsUpdate = true;

        const streakArr = this.starStreakPositions;
        const streakSpeed = 4.2 + progress * 5.0;
        for (let i = 0; i < streakArr.length / 6; i++) {
          streakArr[i * 6 + 1] -= dt * streakSpeed;
          streakArr[i * 6 + 4] = streakArr[i * 6 + 1] + 0.72;
          if (streakArr[i * 6 + 1] < -7.5) {
            streakArr[i * 6 + 1] = 7.5;
            streakArr[i * 6 + 4] = 8.22;
          }
        }
        this.starStreaks.geometry.attributes.position.needsUpdate = true;
      }

      this.modeTitleBadge.update({
        text: '深空加速火箭 · a = +9.81 m/s²',
        subtext: '无引力场，但舱内自由落体与光线弯曲与地球完全不可区分！',
        accentColor: '#fb923c',
      });
      this.floorAccelBadge.update({
        text: '地板加速度计: +1.00 g',
        subtext: '火箭引擎向上推力 (+9.81 m/s²)',
        accentColor: '#fb923c',
      });
    } else if (state === 'free_fall') {
      // Planet smaller & farther down; cabin falling freely toward it
      this.earthSphere.scale.setScalar(0.55);
      this.earthGroup.position.set(0, FLOOR_Y - 7.8 + progress * 0.6, -1.2);
      this.earthSphere.rotation.y += dt * 0.04;

      this.floorAccelArrowLeft.group.visible = false;
      this.floorAccelArrowRight.group.visible = false;
      this.floorPadMat.color.setHex(0x10b981);
      this.floorPadMat.emissive.setHex(0x34d399);
      this.floorPadMat.emissiveIntensity = 0.5;

      // Cable spark pulse + upward rushing parallax drift lines (downward fall!)
      const sparkScale = 0.55 + 0.22 * Math.sin(this.elapsedSec * 22);
      this.cableSparkSprite.scale.set(sparkScale, sparkScale, 1);
      if (playing) {
        const driftArr = this.freeFallDriftPositions;
        for (let i = 0; i < driftArr.length / 6; i++) {
          driftArr[i * 6 + 1] += dt * (2.6 + progress * 3.8);
          driftArr[i * 6 + 4] = driftArr[i * 6 + 1] - 0.55;
          if (driftArr[i * 6 + 1] > 6.5) {
            driftArr[i * 6 + 1] = -6.5;
            driftArr[i * 6 + 4] = -7.05;
          }
        }
        this.freeFallDriftLines.geometry.attributes.position.needsUpdate = true;
      }

      this.modeTitleBadge.update({
        text: '自由落体电梯 · 局域惯性系',
        subtext: '引力在局域完全消失！物体失重漂浮，光线沿绝对直线传播',
        accentColor: '#34d399',
      });
      this.floorAccelBadge.update({
        text: '地板加速度计: 0.00 g',
        subtext: '自由落体 = 真正的无力惯性系',
        accentColor: '#34d399',
      });
    } else {
      // 'tidal' mode
      this.earthSphere.scale.setScalar(0.32);
      this.earthGroup.position.set(0, -7.8, -0.3);
      this.earthSphere.rotation.y += dt * 0.12;

      this.floorAccelArrowLeft.group.visible = false;
      this.floorAccelArrowRight.group.visible = false;
      this.floorPadMat.color.setHex(0xa855f7);
      this.floorPadMat.emissive.setHex(0xc084fc);
      this.floorPadMat.emissiveIntensity = 0.6;

      this.modeTitleBadge.update({
        text: '大尺度潮汐力实验 · 黎曼时空曲率',
        subtext: '水平球向地心汇聚、竖直球被拉伸——真实引力无法用匀加速消除',
        accentColor: '#c084fc',
      });
      this.floorAccelBadge.update({
        text: '质心加速度计: 0.00 g',
        subtext: `潮汐加速度差 Δa = ${kin.tidalDifferentialAccelMs2.toFixed(2)} m/s²`,
        accentColor: '#c084fc',
      });
    }

    // Position floor badge cleanly below cabin (shifted right in rocket mode to clear exhaust)
    this.floorAccelBadge.sprite.visible = showAccelerometers;
    if (state === 'rocket_accel') {
      this.floorAccelBadge.sprite.position.set(2.2, FLOOR_Y - 0.44, 0.5);
    } else {
      this.floorAccelBadge.sprite.position.set(0, FLOOR_Y - 0.42, 1.2);
    }

    // ------------------------------------------------------------------
    // 2. Drop Objects & Tidal Spheres
    // ------------------------------------------------------------------
    this.dropGroup.visible = showDrop;
    const showNormalDrop = showDrop && !isTidal;
    const showTidalSet = showDrop && isTidal;

    this.ballGroup.visible = showNormalDrop;
    this.featherGroup.visible = showNormalDrop;
    this.ballTrailLine.visible = showNormalDrop && state !== 'free_fall';
    this.featherTrailLine.visible = showNormalDrop && state !== 'free_fall';

    this.tidalHorizLeftBall.visible = showTidalSet;
    this.tidalHorizRightBall.visible = showTidalSet;
    this.tidalTopBall.visible = showTidalSet;
    this.tidalBottomBall.visible = showTidalSet;
    this.tidalRingLine.visible = showTidalSet;
    this.tidalArrows.left.group.visible = showTidalSet;
    this.tidalArrows.right.group.visible = showTidalSet;
    this.tidalArrows.top.group.visible = showTidalSet;
    this.tidalArrows.bottom.group.visible = showTidalSet;
    this.tidalHorizBadge.sprite.visible = showTidalSet;
    this.tidalVertBadge.sprite.visible = showTidalSet;

    if (showNormalDrop) {
      const ballY = localToWorldY(kin.ballPos.y);
      const featherY = localToWorldY(kin.featherPos.y);
      const releaseY = localToWorldY(CABIN_H * 0.8);

      this.ballGroup.position.set(kin.ballPos.x, ballY, 0);
      this.featherGroup.position.set(kin.featherPos.x, featherY, 0);

      if (state === 'free_fall') {
        this.featherGroup.rotation.z = 0.15 * Math.sin(this.elapsedSec * 1.4);
        this.featherGroup.rotation.y = 0.22 * Math.cos(this.elapsedSec * 1.1);
      } else {
        this.featherGroup.rotation.set(0, 0, -0.08);
      }

      // Vertical drop trails from release height to current height
      this.ballTrailPositions[0] = kin.ballPos.x;
      this.ballTrailPositions[1] = releaseY;
      this.ballTrailPositions[2] = 0;
      this.ballTrailPositions[3] = kin.ballPos.x;
      this.ballTrailPositions[4] = ballY;
      this.ballTrailPositions[5] = 0;
      this.ballTrailLine.geometry.attributes.position.needsUpdate = true;

      this.featherTrailPositions[0] = kin.featherPos.x;
      this.featherTrailPositions[1] = releaseY;
      this.featherTrailPositions[2] = 0;
      this.featherTrailPositions[3] = kin.featherPos.x;
      this.featherTrailPositions[4] = featherY;
      this.featherTrailPositions[5] = 0;
      this.featherTrailLine.geometry.attributes.position.needsUpdate = true;

      this.ballAccelBadge.sprite.visible = showAccelerometers;
      this.ballAccelBadge.sprite.position.set(kin.ballPos.x - 0.1, ballY + 0.58, 0.35);
      this.ballAccelBadge.update({
        text: `自由落体: ${kin.ballProperAccelG.toFixed(2)} g`,
        subtext:
          state === 'free_fall'
            ? '与电梯共同惯性漂浮'
            : `真空同速下落 y=${kin.ballPos.y.toFixed(2)}m`,
        accentColor: state === 'free_fall' ? '#34d399' : '#fbbf24',
      });
    } else {
      this.ballAccelBadge.sprite.visible = false;
    }

    if (showTidalSet) {
      const midY = localToWorldY(CABIN_H * 0.52);
      const lx = kin.ballPos.x;
      const rx = kin.featherPos.x;
      const ty = localToWorldY(kin.tidalTopPos.y);
      const by = localToWorldY(kin.tidalBottomPos.y);

      this.tidalHorizLeftBall.position.set(lx, midY, 0);
      this.tidalHorizRightBall.position.set(rx, midY, 0);
      this.tidalTopBall.position.set(0, ty, 0);
      this.tidalBottomBall.position.set(0, by, 0);

      // Update deforming tidal ellipse ring passing through the 4 test spheres
      const rxSpan = Math.max(0.15, Math.abs(rx));
      const rySpan = Math.max(0.15, (ty - by) * 0.5);
      const centerY = (ty + by) * 0.5;
      const segs = this.tidalRingPositions.length / 3 - 1;
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        this.tidalRingPositions[i * 3] = Math.cos(theta) * rxSpan;
        this.tidalRingPositions[i * 3 + 1] = centerY + Math.sin(theta) * rySpan;
        this.tidalRingPositions[i * 3 + 2] = 0;
      }
      this.tidalRingLine.geometry.attributes.position.needsUpdate = true;

      // Inward horizontal tidal arrows + outward vertical tidal arrows
      const horizArrowLen = Math.min(0.48, Math.max(0.18, Math.abs(rx) * 0.55));
      const vertArrowLen = 0.48;
      this.tidalArrows.left.setOriginAndVector(
        new THREE.Vector3(lx + 0.18, midY, 0),
        new THREE.Vector3(horizArrowLen, 0, 0),
      );
      this.tidalArrows.right.setOriginAndVector(
        new THREE.Vector3(rx - 0.18, midY, 0),
        new THREE.Vector3(-horizArrowLen, 0, 0),
      );
      this.tidalArrows.top.setOriginAndVector(
        new THREE.Vector3(0, ty + 0.2, 0),
        new THREE.Vector3(0, vertArrowLen, 0),
      );
      this.tidalArrows.bottom.setOriginAndVector(
        new THREE.Vector3(0, by - 0.2, 0),
        new THREE.Vector3(0, -vertArrowLen, 0),
      );

      this.tidalHorizBadge.sprite.position.set(rx + 0.72, midY + 0.36, 0.3);
      this.tidalVertBadge.sprite.position.set(0.95, ty + 0.22, 0.3);
    }

    // ------------------------------------------------------------------
    // 3. Laser Beam & Photon Deflection
    // ------------------------------------------------------------------
    this.laserGroup.visible = showLaser;
    if (showLaser && kin.laserPoints.length > 1) {
      const pts = kin.laserPoints;
      const count = Math.min(pts.length, this.laserMaxSegments + 1);
      for (let i = 0; i < count; i++) {
        const px = pts[i].x;
        const py = localToWorldY(pts[i].y);
        this.laserBeamPositions[i * 3] = px;
        this.laserBeamPositions[i * 3 + 1] = py;
        this.laserBeamPositions[i * 3 + 2] = 0.02;

        this.laserGlowTubePositions[i * 3] = px;
        this.laserGlowTubePositions[i * 3 + 1] = py - 0.025;
        this.laserGlowTubePositions[i * 3 + 2] = 0.0;
      }
      this.laserBeamLine.geometry.setDrawRange(0, count);
      this.laserBeamLine.geometry.attributes.position.needsUpdate = true;
      this.laserGlowLine.geometry.setDrawRange(0, count);
      this.laserGlowLine.geometry.attributes.position.needsUpdate = true;

      // Animated photon pulse gliding along the currently lit beam
      const pulseFrac = (this.elapsedSec * 1.15) % 1;
      const idxFloat = pulseFrac * (count - 1);
      const i0 = Math.floor(idxFloat);
      const i1 = Math.min(count - 1, i0 + 1);
      const f = idxFloat - i0;
      const pulseX = pts[i0].x * (1 - f) + pts[i1].x * f;
      const pulseY = localToWorldY(pts[i0].y * (1 - f) + pts[i1].y * f);
      this.laserPulseSprite.position.set(pulseX, pulseY, 0.05);

      const tip = pts[count - 1];
      const reachedWall = tip.x >= CABIN_W * 0.5 - 0.08;
      this.laserHitSpot.visible = reachedWall;
      this.laserHitHalo.visible = reachedWall;
      const hitWorldY = localToWorldY(tip.y);
      this.laserHitSpot.position.set(CABIN_W * 0.5 - 0.06, hitWorldY, 0.03);
      this.laserHitHalo.position.set(CABIN_W * 0.5 - 0.06, hitWorldY, 0.05);

      // Deflection bracket on right wall
      const straightY = localToWorldY(CABIN_H * 0.65);
      const showBracket = reachedWall && kin.laserDeflectionMeters > 0.01;
      this.laserDeflectionBracket.visible = showBracket;
      if (showBracket) {
        this.laserDeflectionBracketPos[0] = CABIN_W * 0.5 + 0.14;
        this.laserDeflectionBracketPos[1] = straightY;
        this.laserDeflectionBracketPos[2] = 0.04;
        this.laserDeflectionBracketPos[3] = CABIN_W * 0.5 + 0.14;
        this.laserDeflectionBracketPos[4] = hitWorldY;
        this.laserDeflectionBracketPos[5] = 0.04;
        this.laserDeflectionBracket.geometry.attributes.position.needsUpdate = true;
      }

      this.laserDeflectionBadge.sprite.visible = reachedWall;
      this.laserDeflectionBadge.sprite.position.set(CABIN_W * 0.5 + 1.05, hitWorldY, 0.15);
      this.laserDeflectionBadge.update({
        text:
          kin.laserDeflectionMeters > 0.01
            ? `光线向下弯曲 Δy=${kin.laserDeflectionMeters.toFixed(2)}m`
            : '光线绝对直线传播 Δy=0.00m',
        accentColor: kin.laserDeflectionMeters > 0.01 ? '#fb7185' : '#34d399',
      });
    }

    return kin;
  }

  public dispose(): void {
    this.floorAccelArrowLeft.dispose();
    this.floorAccelArrowRight.dispose();
    this.tidalArrows.left.dispose();
    this.tidalArrows.right.dispose();
    this.tidalArrows.top.dispose();
    this.tidalArrows.bottom.dispose();
    this.floorAccelBadge.dispose();
    this.ballAccelBadge.dispose();
    this.modeTitleBadge.dispose();
    this.laserDeflectionBadge.dispose();
    this.tidalHorizBadge.dispose();
    this.tidalVertBadge.dispose();
    disposeObject3D(this.root);
  }
}
