/**
 * Custom GLSL shaders for the 3D Solar System General Relativity visualization:
 * - Animated solar plasma surface & Fresnel limb corona
 * - Volumetric solar corona halo sprite
 * - 2D Flamm's paraboloid spacetime curvature mesh with screen-space AA grid & heatmap
 * - Deep-space procedural nebula backdrop
 * - Multi-spectral twinkling starfield
 * - Earth Rayleigh atmospheric rim glow
 */

export const SUN_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const SUN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vViewDir;

  // Compact 3D value noise + FBM for turbulent solar convection granules
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3D(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);

    return mix(
      mix(
        mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 5; i++) {
      v += a * noise3D(p);
      p = p * 2.08 + vec3(1.7, 9.2, 4.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vLocalPos);
    float t = uTime * 0.22;

    // Domain-warped convective plasma
    vec3 q = vec3(
      fbm(dir * 3.2 + vec3(t, -t * 0.6, t * 0.4)),
      fbm(dir * 3.2 + vec3(-t * 0.5, t * 0.8, 2.3)),
      fbm(dir * 3.2 + vec3(4.1, -t * 0.4, -t * 0.7))
    );
    float plasma = fbm(dir * 4.8 + 1.8 * q + vec3(t * 0.4));
    float fineGranules = fbm(dir * 13.0 - vec3(t * 0.9));

    // Occasional cooler sunspot regions & hot faculae
    float spots = smoothstep(0.24, 0.42, plasma);
    float hotSpots = smoothstep(0.66, 0.88, plasma + 0.2 * fineGranules);

    vec3 deepOrange = vec3(0.82, 0.22, 0.03);
    vec3 solarAmber = vec3(1.0, 0.56, 0.10);
    vec3 brightGold = vec3(1.0, 0.86, 0.45);
    vec3 whiteCore  = vec3(1.0, 0.98, 0.88);

    vec3 col = mix(deepOrange, solarAmber, spots);
    col = mix(col, brightGold, smoothstep(0.38, 0.78, plasma * 0.85 + fineGranules * 0.35));
    col = mix(col, whiteCore, hotSpots * 0.75);

    // Realistic limb darkening mixed with luminous coronal rim brightening
    float ndv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    float limbDark = mix(0.68, 1.12, pow(ndv, 0.45));
    float coronaRim = pow(1.0 - ndv, 3.2);

    col *= limbDark;
    col += vec3(1.0, 0.62, 0.18) * coronaRim * 1.45;
    col += vec3(1.0, 0.92, 0.72) * pow(1.0 - ndv, 6.0) * 0.7;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const CORONA_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const CORONA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float angle = atan(p.y, p.x);

    // Layered animated coronal streamers
    float ray1 = 0.5 + 0.5 * sin(angle * 7.0 + uTime * 0.35);
    float ray2 = 0.5 + 0.5 * sin(angle * 13.0 - uTime * 0.22 + 1.4);
    float ray3 = 0.5 + 0.5 * cos(angle * 5.0 + uTime * 0.18);
    float streamers = mix(0.75, 1.25, ray1 * 0.45 + ray2 * 0.35 + ray3 * 0.2);

    // Soft radial falloff with hot inner corona
    float innerGlow = exp(-r * 3.6) * 1.35;
    float midGlow = exp(-r * 2.0) * 0.52 * streamers;
    float outerFade = smoothstep(1.0, 0.35, r);
    float intensity = (innerGlow + midGlow) * outerFade;

    vec3 col = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.85, 0.48), clamp(exp(-r * 2.8), 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.96, 0.86), clamp(exp(-r * 6.5), 0.0, 1.0));

    gl_FragColor = vec4(col * intensity, clamp(intensity * 0.9, 0.0, 1.0));
  }
`;

export const SPACETIME_GRID_VERTEX_SHADER = /* glsl */ `
  attribute float aCurvature;
  varying vec2 vWorldXZ;
  varying float vHeight;
  varying float vCurvature;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldXZ = worldPos.xz;
    vHeight = position.y;
    vCurvature = aCurvature;
    vNormalDir = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const SPACETIME_GRID_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSheetRadius;
  uniform float uShowHeatmap;
  uniform float uOpacity;

  varying vec2 vWorldXZ;
  varying float vHeight;
  varying float vCurvature;
  varying vec3 vNormalDir;
  varying vec3 vViewDir;

  // Perceptually rich astrophysical curvature heatmap:
  // deep midnight cobalt -> electric cyan -> luminous teal -> solar amber -> magenta-white throat
  vec3 curvatureHeatmap(float c) {
    vec3 c0 = vec3(0.05, 0.13, 0.28);
    vec3 c1 = vec3(0.06, 0.48, 0.78);
    vec3 c2 = vec3(0.14, 0.84, 0.82);
    vec3 c3 = vec3(0.98, 0.72, 0.18);
    vec3 c4 = vec3(0.98, 0.28, 0.56);

    if (c < 0.25) return mix(c0, c1, c / 0.25);
    if (c < 0.52) return mix(c1, c2, (c - 0.25) / 0.27);
    if (c < 0.78) return mix(c2, c3, (c - 0.52) / 0.26);
    return mix(c3, c4, clamp((c - 0.78) / 0.22, 0.0, 1.0));
  }

  // Screen-space derivative anti-aliased grid line factor
  float aaGridLine(vec2 coord, float spacing, float lineWidthPx) {
    vec2 scaled = coord / spacing;
    vec2 grid = abs(fract(scaled - 0.5) - 0.5) / max(fwidth(scaled), vec2(0.0005));
    float line = min(grid.x, grid.y);
    return 1.0 - smoothstep(lineWidthPx - 0.5, lineWidthPx + 0.65, line);
  }

  float aaPolarRings(float r, float spacing, float lineWidthPx) {
    float scaled = r / spacing;
    float d = abs(fract(scaled - 0.5) - 0.5) / max(fwidth(scaled), 0.0005);
    return 1.0 - smoothstep(lineWidthPx - 0.5, lineWidthPx + 0.65, d);
  }

  void main() {
    float r = length(vWorldXZ);
    if (r > uSheetRadius) discard;

    // Smooth circular edge vignette
    float edgeFade = smoothstep(uSheetRadius, uSheetRadius * 0.74, r);

    // Multi-scale crisp anti-aliased coordinate grid (major every 8 units, minor every 2 units)
    float minorGrid = aaGridLine(vWorldXZ, 2.0, 0.95);
    float majorGrid = aaGridLine(vWorldXZ, 8.0, 1.35);
    float polarRings = aaPolarRings(r, 8.0, 1.0) * smoothstep(2.0, 8.0, r) * 0.45;

    // Subtle elevation contour lines on the gravity well slopes
    float contourCoord = vHeight * 0.65;
    float contourD = abs(fract(contourCoord - 0.5) - 0.5) / max(fwidth(contourCoord), 0.001);
    float contourLine = (1.0 - smoothstep(0.45, 1.35, contourD)) * smoothstep(0.08, 0.35, vCurvature);

    // Subtle animated gravitational pulse gliding inward into deep wells
    float pulse = 0.5 + 0.5 * sin(r * 0.55 + uTime * 1.4);
    float pulseBoost = pulse * pow(vCurvature, 1.7) * 0.22;

    // Color palette: heatmap mode vs sleek monochromatic cyan-cobalt mode
    vec3 heatCol = curvatureHeatmap(vCurvature);
    vec3 monoFill = mix(vec3(0.04, 0.10, 0.22), vec3(0.09, 0.36, 0.62), vCurvature);
    vec3 monoLine = mix(vec3(0.16, 0.62, 0.92), vec3(0.48, 0.92, 1.0), vCurvature);

    vec3 baseFill = mix(monoFill, heatCol * 0.68, uShowHeatmap);
    vec3 lineColor = mix(monoLine, mix(heatCol, vec3(1.0, 0.95, 0.88), 0.38), uShowHeatmap);

    // Subtle rim shading so the 3D curvature funnel slope reads clearly from any angle
    float ndv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
    float slopeFresnel = pow(1.0 - ndv, 2.0) * 0.32;

    float gridMask = clamp(minorGrid * 0.48 + majorGrid * 0.92 + polarRings * 0.45 + contourLine * 0.42, 0.0, 1.0);
    vec3 finalColor = baseFill * (0.65 + 0.65 * vCurvature + slopeFresnel)
      + lineColor * gridMask * (0.85 + 0.75 * vCurvature)
      + lineColor * pulseBoost;

    // Translucent surface fill + bright luminous coordinate lines
    float fillAlpha = mix(0.14, 0.52, pow(vCurvature, 0.85) * uShowHeatmap + 0.16 * (1.0 - uShowHeatmap));
    float lineAlpha = gridMask * mix(0.58, 0.96, vCurvature);
    float alpha = clamp(max(fillAlpha, lineAlpha), 0.0, 0.96) * edgeFade * uOpacity;

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

export const NEBULA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const NEBULA_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.05 + vec3(3.1, 1.7, 5.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);

    // Tilted galactic plane
    vec3 galNormal = normalize(vec3(0.28, 0.86, -0.42));
    float galLat = abs(dot(d, galNormal));
    float galacticBand = exp(-galLat * galLat * 9.5);

    float cloudA = fbm(d * 3.4 + vec3(1.2, -0.8, 2.5));
    float cloudB = fbm(d * 6.5 - vec3(2.4, 1.9, -1.1));

    vec3 deepVoid = vec3(0.008, 0.012, 0.028);
    vec3 indigoNebula = vec3(0.035, 0.055, 0.145);
    vec3 tealNebula = vec3(0.02, 0.11, 0.16);
    vec3 violetDust = vec3(0.095, 0.045, 0.14);

    vec3 col = deepVoid;
    col += indigoNebula * galacticBand * smoothstep(0.25, 0.85, cloudA) * 0.85;
    col += tealNebula * galacticBand * smoothstep(0.42, 0.9, cloudB) * 0.45;
    col += violetDust * pow(galacticBand, 1.6) * smoothstep(0.5, 0.92, cloudA * cloudB * 2.1) * 0.55;

    // Subtle dark dust lane inside galactic band
    float dustLane = smoothstep(0.45, 0.72, cloudB) * exp(-galLat * galLat * 32.0);
    col *= (1.0 - dustLane * 0.35);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const STARFIELD_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = color;
    float twinkle = 0.78 + 0.22 * sin(uTime * 1.4 + aPhase);
    vAlpha = twinkle;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (260.0 / max(1.0, -mvPosition.z));
    gl_PointSize = clamp(gl_PointSize, 1.0, 9.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const STARFIELD_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = exp(-r * r * 6.5);
    float halo = exp(-r * r * 2.2) * 0.35;
    float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);
    gl_FragColor = vec4(vColor * (0.9 + core * 0.6), alpha);
  }
`;

export const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

export const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float ndv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 3.0);
    gl_FragColor = vec4(uColor * (0.8 + rim * 0.6), rim * 0.72);
  }
`;
