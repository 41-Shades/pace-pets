(function attachPacePetsDashboardSingularityBlackHoleV2Shaders(root) {
  "use strict";

  const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

  const FRAGMENT_SHADER_SOURCE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_resolution;
uniform float u_progress;
uniform float u_time;
const float WHITEOUT_END = 3.92;
const vec4 WHITEOUT = vec4(0.98, 1.0, 1.0, 1.0);
const float PI = 3.141592653589793;
const float TAU = 6.283185307179586;

float clampUnit(float value) {
  return clamp(value, 0.0, 1.0);
}

float easeInOut(float value) {
  float p = clampUnit(value);
  return p * p * (3.0 - 2.0 * p);
}

float hash(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);

  float a = hash(cell);
  float b = hash(cell + vec2(1.0, 0.0));
  float c = hash(cell + vec2(0.0, 1.0));
  float d = hash(cell + vec2(1.0, 1.0));

  return mix(mix(a, b, eased.x), mix(c, d, eased.x), eased.y);
}

float ring(float radius, float target, float width) {
  float delta = (radius - target) / max(width, 0.0001);
  return exp(-delta * delta);
}

float lineGlow(float value, float width) {
  float boundedWidth = max(width, 0.0001);
  return exp(-(value * value) / (boundedWidth * boundedWidth));
}

mat2 rotate2d(float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return mat2(c, -s, s, c);
}

vec3 plasmaColor(float angle, float grain, float front) {
  vec3 blue = vec3(0.08, 0.48, 1.0);
  vec3 gold = vec3(1.0, 0.62, 0.28);
  vec3 white = vec3(0.96, 0.98, 1.0);
  float heat = smoothstep(-0.4, 0.9, sin(angle * 1.8 + grain * 2.4));
  vec3 color = mix(blue, gold, heat);
  return mix(color, white, front * 0.34);
}
float glintFromCell(vec2 grid, vec2 cell, float violence) {
  float seed = hash(cell);
  float active = step(mix(0.88, 0.82, violence), seed);
  vec2 offset = vec2(
    hash(cell + vec2(5.2, 1.3)),
    hash(cell + vec2(8.1, 2.7))
  ) - 0.5;
  vec2 point = cell + 0.5 + offset * 0.58;
  vec2 delta = grid - point;
  vec2 shaped = delta * vec2(1.0, 1.58 + violence * 3.1);
  float core = exp(-dot(shaped, shaped) * mix(46.0, 30.0, violence));
  float twinkle =
    0.58 + 0.42 * sin(u_time * mix(2.8, 8.4, violence) + seed * 18.0);
  return
    active *
    core *
    twinkle *
    (0.45 + seed * 0.55) *
    (1.0 + violence * 0.72);
}

float infallGlints(vec2 fromCenter, float radius, float progress) {
  if (progress <= 0.46) {
    return 0.0;
  }
  float localRadius = length(fromCenter) / max(radius, 0.0001);
  float visibleBand =
    smoothstep(1.46, 1.9, localRadius) *
    (1.0 - smoothstep(5.5, 6.4, localRadius));
  if (visibleBand == 0.0) {
    return 0.0;
  }
  float reveal = smoothstep(0.46, 0.72, progress);
  float suction = smoothstep(0.72, 0.98, progress);
  float violence = smoothstep(0.55, 1.0, progress);
  vec2 planePoint = rotate2d(-0.14) * fromCenter;
  float planeMask = exp(
    -pow(planePoint.y / max(radius * 1.45, 0.0001), 2.0)
  );
  float angle = atan(fromCenter.y, fromCenter.x);
  float angleTrack =
    ((angle + PI) / TAU) * 46.0 +
    localRadius * suction * mix(1.36, 2.08, violence) -
    u_time * suction * mix(0.46, 1.22, violence);
  float radialTrack =
    (localRadius + u_time * suction * mix(0.24, 0.58, violence)) *
    mix(4.3, 5.8, violence);
  vec2 grid = vec2(angleTrack, radialTrack);
  vec2 baseCell = floor(grid);
  float glints = 0.0;
  for (int y = -1; y <= 1; y += 1) {
    for (int x = -1; x <= 1; x += 1) {
      glints += glintFromCell(
        grid,
        baseCell + vec2(float(x), float(y)),
        violence
      );
    }
  }
  return
    glints *
    visibleBand *
    mix(1.0, planeMask, suction * 0.82) *
    reveal *
    mix(0.72, 1.18, violence);
}

void main() {
  if (u_progress >= WHITEOUT_END) { gl_FragColor = WHITEOUT; return; }
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 space = uv * 2.0 - 1.0;
  space.x *= u_resolution.x / u_resolution.y;

  float rawProgress = u_progress;
  float progress = easeInOut(min(rawProgress, 1.0));
  float continuationPhase = clampUnit((rawProgress - 0.96) / 1.25);
  float continuation = 1.0 - pow(1.0 - continuationPhase, 1.35);
  float consumeRamp = clampUnit((rawProgress - 1.22) / 1.16);
  float consume = consumeRamp * consumeRamp * (2.0 - consumeRamp);
  float handoffEnergy = smoothstep(0.88, 1.06, rawProgress) * (1.0 - smoothstep(1.52, 2.0, rawProgress));
  float crossing = smoothstep(1.82, 2.58, rawProgress);
  float descent = smoothstep(2.12, 3.18, rawProgress);
  float singularity = smoothstep(2.82, 3.55, rawProgress);
  float plunge = smoothstep(3.08, 3.86, rawProgress);
  float recenterRamp = smoothstep(1.78, 2.78, rawProgress);
  vec2 approachCenter = mix(vec2(-0.22, 0.2), vec2(0.1, 0.02), progress);
  vec2 liveCenter =
    approachCenter +
    vec2(-0.048, -0.03) * continuation +
    vec2(sin(u_time * 0.52), cos(u_time * 0.39)) * 0.006 * continuationPhase;
  vec2 center = mix(
    liveCenter,
    vec2(0.0, -0.04),
    recenterRamp
  );
  vec2 fromCenter = space - center;
  float distanceFromCenter = length(fromCenter);
  float approachRadius = mix(0.012, 0.34, progress);
  float livingRadius =
    approachRadius *
    (1.0 + continuation * 0.18 +
      sin(u_time * 1.18) * continuationPhase * 0.018);
  float radius = mix(livingRadius, 2.34, consume);
  float gravityPulse =
    exp(-pow((progress - 0.93) / 0.045, 2.0)) +
    handoffEnergy * (0.16 + 0.08 * sin(u_time * 4.2));
  float violence = min(1.16, smoothstep(0.55, 1.0, progress) + handoffEnergy * 0.1);
  float collapseViolence = min(1.14, smoothstep(0.72, 1.0, progress) + handoffEnergy * 0.12);
  float surge = collapseViolence * (0.5 + 0.5 * sin(u_time * 7.4));
  float violentFlicker =
    violence * (0.72 + 0.28 * sin(u_time * 11.0 + distanceFromCenter * 24.0));

  vec2 diskPoint =
    rotate2d(
      -0.14 +
      sin(u_time * 0.16) * 0.025 +
      sin(u_time * 1.9) * 0.018 * violence
    ) *
    fromCenter;
  diskPoint.y /= 0.31;
  float diskRadius = length(diskPoint);
  float angle = atan(diskPoint.y, diskPoint.x);
  float swirl =
    angle * mix(2.2, 3.1, violence) +
    u_time * mix(0.82, 1.44, violence) -
    diskRadius * mix(6.4, 8.9, violence);
  float grain = noise(vec2(swirl, diskRadius * 14.0 - u_time * 0.42));
  float turbulentGrain =
    noise(vec2(swirl * 2.4 + u_time * 1.3, diskRadius * 31.0 - u_time * 1.2));
  float frontSide = smoothstep(-0.18, 0.86, sin(angle));
  float blueShift = smoothstep(-0.18, 0.95, cos(angle + 0.16));
  float warmTail = smoothstep(-0.08, 0.92, -cos(angle + 0.28));

  float approachMask = smoothstep(0.06, 0.38, progress);
  float innerDisk = ring(diskRadius, radius * 1.42, radius * 0.13);
  float outerDisk = ring(diskRadius, radius * 1.98, radius * 0.24);
  float diskEdge = ring(diskRadius, radius * 1.18, radius * 0.08);
  float arcBreakup = 0.52 + 0.48 * sin(swirl + grain * 5.0);
  arcBreakup = mix(
    arcBreakup,
    arcBreakup * (0.5 + turbulentGrain * 0.92),
    violence
  );
  float hotStreaks =
    pow(max(0.0, sin(swirl * 1.7 + turbulentGrain * 6.0)), 5.0) *
    (innerDisk + outerDisk * 0.58) *
    violence;
  float disk =
    (innerDisk * 1.16 + outerDisk * 0.44 + diskEdge * 0.18) *
    approachMask;
  disk *= 0.58 + frontSide * 0.64;
  disk *= 0.64 + arcBreakup * 0.36;
  disk *= 1.0 + gravityPulse * 0.12 + violence * turbulentGrain * 0.22;

  float horizonWobble = 1.0 + handoffEnergy * 0.026 * sin(angle * 5.0 + u_time * 5.6 + turbulentGrain * 2.0);
  float ellipseRadius = length(vec2(fromCenter.x, fromCenter.y / 0.62)) / horizonWobble;
  float horizon = 1.0 - smoothstep(radius * 0.73, radius * 0.79, ellipseRadius);
  float ringAsymmetry = 0.66 + blueShift * 0.34 + frontSide * 0.14;
  ringAsymmetry *=
    0.92 +
    0.08 * sin(angle * 5.0 + grain * 3.0 + u_time * 0.5) +
    violence * 0.12 * sin(angle * 11.0 - u_time * 4.8 + turbulentGrain * 2.0);
  float flareAngle = 0.64 + sin(u_time * 0.7) * 0.34;
  float sideFlare =
    pow(max(0.0, cos(angle - flareAngle)), 18.0) *
    ring(ellipseRadius, radius * 1.03, radius * 0.044) *
    collapseViolence *
    (0.44 + surge * 0.8);
  float photonRing = ring(ellipseRadius, radius * 1.02, radius * 0.026);
  photonRing *=
    smoothstep(0.1, 0.32, progress) *
    (1.0 + gravityPulse * 0.42 + surge * 0.2) *
    ringAsymmetry;
  float photonBloom = ring(ellipseRadius, radius * 1.06, radius * 0.12);
  photonBloom *=
    smoothstep(0.16, 0.38, progress) *
    (0.22 + blueShift * 0.16 + violentFlicker * 0.08);

  float glow = 1.0 - smoothstep(0.0, radius * 4.3, distanceFromCenter);
  glow *= approachMask * (0.28 + gravityPulse * 0.08 + violence * 0.06);
  float lens = ring(distanceFromCenter, radius * 2.8, radius * 0.75);
  lens *= approachMask * (0.28 + gravityPulse * 0.14 + violence * 0.08);
  float shockPhase = fract(u_time * 0.72 + progress * 1.8);
  float shockRadius = radius * mix(2.15, 4.4, shockPhase);
  float shockBreakup =
    0.34 +
    0.66 * noise(vec2(angle * 3.1 + u_time * 0.8, shockPhase * 9.0));
  float gravityShock =
    ring(distanceFromCenter, shockRadius, radius * mix(0.055, 0.16, shockPhase)) *
    collapseViolence *
    (1.0 - shockPhase) *
    shockBreakup;
  float gravityVeil =
    (1.0 - smoothstep(radius * 1.25, radius * 4.5, distanceFromCenter)) *
    approachMask *
    (0.05 + gravityPulse * 0.15 + gravityShock * 0.18);
  float jetCoreLight = 0.0, jetSheathLight = 0.0;
  if (progress > 0.42) {
    float normalizedY = fromCenter.y / max(radius, 0.0001);
    float jetWobble =
      sin(normalizedY * 4.1 + u_time * mix(1.7, 4.6, violence)) *
      radius *
      mix(0.025, 0.064, violence);
    float jetCore = lineGlow(fromCenter.x + jetWobble, radius * mix(0.052, 0.038, violence));
    float jetSheath = lineGlow(fromCenter.x - jetWobble * 0.45, radius * mix(0.18, 0.26, violence));
    float jetReach = smoothstep(radius * 0.82, radius * 3.9, abs(fromCenter.y));
    float jetFade =
      1.0 - smoothstep(radius * 5.2, radius * 6.3, abs(fromCenter.y));
    float jetNoise =
      0.62 +
      0.38 *
        noise(vec2(
          normalizedY * mix(2.3, 5.8, violence) +
            u_time * mix(0.45, 1.7, violence),
          fromCenter.x / max(radius, 0.0001) * mix(8.0, 15.0, violence)
        ));
    float jetFlicker = 1.0 + violence * (0.24 + surge * 0.42);
    float jetAsymmetry = mix(
      0.54,
      1.0,
      smoothstep(-0.4, 1.0, fromCenter.y / max(radius * 4.2, 0.0001))
    );
    float jetMask = jetReach * jetFade * smoothstep(0.42, 0.82, progress);
    jetCoreLight = jetCore * jetMask * jetNoise * jetAsymmetry * jetFlicker;
    jetSheathLight = jetSheath * jetMask * jetNoise * jetAsymmetry * jetFlicker;
  }
  float glints = infallGlints(fromCenter, radius, progress);
  vec3 glintColor = mix(
    vec3(0.68, 0.9, 1.0),
    vec3(1.0, 0.72, 0.42),
    smoothstep(-0.2, 0.86, sin(angle * 1.7 + grain * 2.0))
  );
  vec3 diskColor = plasmaColor(angle, grain, frontSide);
  diskColor = mix(diskColor, vec3(0.1, 0.56, 1.0), blueShift * 0.46);
  diskColor = mix(diskColor, vec3(1.0, 0.48, 0.24), warmTail * 0.2);
  diskColor *= 0.68 + blueShift * 0.5 + frontSide * 0.16;
  vec3 streakColor = mix(
    vec3(0.58, 0.86, 1.0),
    vec3(1.0, 0.54, 0.28),
    warmTail
  );
  vec3 color = vec3(0.0);
  color += vec3(0.08, 0.28, 0.78) * glow;
  color += vec3(0.3, 0.65, 1.0) * lens;
  color += vec3(0.52, 0.82, 1.0) * gravityShock * 0.32;
  color += vec3(0.88, 0.96, 1.0) * jetCoreLight * 0.78;
  color += vec3(0.36, 0.66, 1.0) * jetSheathLight * 0.42;
  color += diskColor * disk;
  color += streakColor * hotStreaks * 0.72;
  color += vec3(0.55, 0.78, 1.0) * photonBloom;
  color +=
    mix(vec3(1.0, 0.88, 0.72), vec3(0.86, 0.96, 1.0), blueShift) *
    photonRing *
    1.34;
  color += vec3(0.9, 0.97, 1.0) * sideFlare;
  color += glintColor * glints;
  color = mix(color, vec3(0.0), gravityVeil);
  float streamers = 0.0, tunnel = 0.0;
  vec3 tunnelColor = vec3(0.0);
  if (rawProgress > 1.82) {
    float tunnelAngle = atan(fromCenter.y, fromCenter.x);
    float tunnelRadius = max(distanceFromCenter / mix(1.0, 5.6, plunge), 0.001);
    float tunnelTravel =
      descent * 5.8 + plunge * 10.0 +
      u_time * mix(0.1, 0.52, max(descent, plunge)) +
      1.0 / (tunnelRadius + 0.025) * mix(0.1, 0.9, max(descent, plunge));
    float tunnelTwist = tunnelAngle / TAU + tunnelTravel * mix(0.08, 0.42, max(descent, plunge));
    float radialGrid = lineGlow(fract(tunnelTravel * mix(1.8, 4.8, descent)) - 0.5, mix(0.13, 0.026, descent));
    float angularGrid = lineGlow(fract(tunnelTwist * mix(14.0, 36.0, descent) + u_time * 0.05) - 0.5, mix(0.16, 0.024, descent));
    float tunnelMask =
      crossing *
      (1.0 - smoothstep(1.85, 2.72, tunnelRadius + descent * 0.5));
    streamers =
      pow(max(0.0, sin(tunnelTwist * TAU * 3.0 - tunnelTravel * 1.5)), 4.0) *
      tunnelMask *
      descent;
    tunnel = (radialGrid * 0.36 + angularGrid * 0.46) * tunnelMask;
    tunnelColor = mix(
      vec3(0.14, 0.52, 1.0),
      vec3(1.0, 0.62, 0.36),
      smoothstep(-0.2, 0.9, sin(tunnelTwist * TAU + tunnelTravel))
    );
  }
  float finalPoint = 0.0;
  if (rawProgress > 2.55) {
    finalPoint =
      exp(-dot(fromCenter, fromCenter) * mix(mix(72.0, 260.0, singularity), 8.0, plunge)) *
      smoothstep(2.55, 3.18, rawProgress);
  }
  float whiteout = 0.0, whiteBloom = 0.0;
  if (rawProgress > 3.38) {
    whiteout = smoothstep(3.38, WHITEOUT_END, rawProgress);
    whiteBloom = exp(-dot(fromCenter, fromCenter) * mix(38.0, 0.7, whiteout)) * whiteout;
  }
  color = mix(color, vec3(0.0), horizon * (1.0 - crossing * 0.92) * (1.0 - plunge));
  color += tunnelColor * (tunnel + streamers * 0.34) * (1.0 - singularity * 0.66) * (1.0 - whiteout * 0.62);
  color = mix(color, vec3(0.0), singularity * 0.58);
  color += vec3(0.9, 1.0, 1.0) * finalPoint * (1.2 + singularity * 0.8);
  color = mix(color + vec3(0.75, 0.9, 1.0) * whiteBloom, WHITEOUT.rgb, whiteout);

  float alpha = max(glow, lens);
  alpha = max(alpha, gravityVeil);
  alpha = max(alpha, jetCoreLight * 0.72 + jetSheathLight * 0.34);
  alpha = max(alpha, disk * 0.88);
  alpha = max(alpha, hotStreaks * 0.5);
  alpha = max(alpha, photonBloom * 0.55);
  alpha = max(alpha, photonRing * 0.95);
  alpha = max(alpha, sideFlare * 0.74);
  alpha = max(alpha, gravityShock * 0.28);
  alpha = max(alpha, glints * 0.76);
  alpha = max(alpha, horizon);
  alpha = max(alpha, consume * 0.94);
  alpha = max(alpha, tunnel * 0.8 + streamers * 0.34);
  alpha = max(alpha, finalPoint);
  alpha = max(alpha, singularity * 0.98);
  alpha = max(alpha, whiteout);

  gl_FragColor = vec4(color, clampUnit(alpha));
}
`;

  root.PacePetsDashboardSingularityBlackHoleV2Shaders = Object.freeze({
    FRAGMENT_SHADER_SOURCE,
    VERTEX_SHADER_SOURCE,
  });
})(globalThis);
