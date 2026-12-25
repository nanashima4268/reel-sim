import * as T from 'three';
import type { Baked } from './bake.ts';
import { Air } from './stages.ts';
import { TONES } from './toon.ts';

/** The sea: dark leads of water between broken plates of ice, a mirror of the ship and the sky, foam where the hull cuts through. */
export function waterMaterial(air: Air, baked: Baked, snow: T.IUniform, more: Record<string, T.IUniform>) {
  const code = /* glsl */ `
    ${TONES}
    /** the ship's half width where she meets the water, and how far a point lies from her side */
    float aside(vec2 q) {
      float s = clamp((q.x + 17.0) / 34.0, 0.0, 1.0);
      float w = 2.8 * (1.0 - pow(clamp((s - 0.58) / 0.42, 0.0, 1.0), 1.8)) * (0.74 + 0.26 * clamp(s * 6.0, 0.0, 1.0));
      return length(vec2(max(0.0, max(q.x - 16.6, -17.0 - q.x)), max(0.0, abs(q.y) - w)));
    }
    void main() {
      vec3 V = cameraPosition - vW; float far = length(V); V /= far;
      vec2 q = vW.xz, p = q + vec2(run, 0.0);
      float hull = aside(q);
      // --- waves: two layers against each other, flatter far away
      vec4 a = texture2D(water, p * 0.052 + time * vec2(0.018, 0.028)), b = texture2D(water, p.yx * 0.117 - time * vec2(0.036, 0.022)), d = texture2D(water, p * 0.31 + time * vec2(-0.05, 0.08));
      vec2 slope = (a.rg - 0.5) * 1.5 + (b.rg - 0.5) * 1.1 + (d.rg - 0.5) * 0.5;
      // waves from her sides
      float behind = clamp((16.6 - q.x) / 34.0, 0.0, 1.6);
      float vee = abs(q.y) - (0.9 + (16.6 - q.x) * 0.30);
      float bowWave = exp(-vee * vee * 0.9) * smoothstep(-0.02, 0.06, behind) * smoothstep(1.4, 0.1, behind);
      slope += vec2(0.25, sign(q.y)) * bowWave * 0.55 * cos(vee * 3.0);
      float height = a.b * 0.62 + b.b * 0.30 + d.b * 0.2 + bowWave * 0.25;
      float calm = 1.0 / (1.0 + far * 0.018);
      vec3 N = normalize(vec3(-slope.x * calm, 1.0, -slope.y * calm));
      // --- what it mirrors
      vec2 at = vS.xy / vS.w * 0.5 + 0.5;
      vec2 bend = vec2(slope.x * 0.045, -abs(slope.y) * 0.085 - 0.004) * mix(1.0, 0.5, smoothstep(20.0, 80.0, far));
      vec3 seen = texture2D(glass, clamp(at + bend, 0.003, 0.997)).rgb;
      float f = 0.10 + 0.90 * pow(1.0 - max(0.0, dot(N, V)), 3.4);
      vec3 body = mix(deep, shallow, smoothstep(0.42, 0.95, height) * 0.62);
      vec3 c = mix(body, seen, clamp(f, 0.0, 0.92));
      // crests in one flat tone, and the light's glitter on them
      c += shallow * 0.55 * smoothstep(0.80, 0.86, height) * smoothstep(90.0, 14.0, far);
      vec3 R = reflect(-V, N);
      float g = pow(max(0.0, dot(normalize(R * vec3(1.0, 0.8, 1.0)), normalize(vec3(sun.x, 0.22, sun.z)))), 42.0);
      c += (key * 0.7 + glow * 0.5) * smoothstep(0.30, 0.55, g) * 0.75;
      // the warm lamps of the ship on the water beside her
      vec2 w = (q - vec2(2.0, sign(cameraPosition.z) * 6.5)) / vec2(9.0, 4.5);
      c += vec3(1.0, 0.45, 0.10) * exp(-dot(w, w)) * smoothstep(0.55, 0.95, height) * 0.55;
      // --- young ice: broken plates that have drifted together here and there, with open water between the fields
      vec2 dir = normalize(cameraPosition.xz - q);
      float thick = 0.30, lean = thick * length(cameraPosition.xz - q) / cameraPosition.y;
      float field = texture2D(noise, p * vec2(0.0060, 0.0105) + 0.37).r * 0.72 + texture2D(noise, p * 0.031).r * 0.28;
      float free = smoothstep(11.0, 1.0, hull) + smoothstep(1.0, 0.0, abs(q.y) / 5.0) * step(q.x, -16.0);
      float many = clamp((ice - 0.5) * 1.8 - 0.12 + (field - 0.5) * 1.5 - free * 0.9, 0.0, 1.0);
      vec2 up = p * 0.046, sh = dir * min(lean, 2.6) * 0.046;
      vec4 e = texture2D(plates, up), t = texture2D(plates, up + sh);
      // each plate is there or not, whole; its gap differs from its neighbour's
      float hasE = step(e.g, many), hasT = step(t.g, many);
      float gapE = 0.08 + 0.34 * fract(e.g * 7.31) * (1.2 - many), gapT = 0.08 + 0.34 * fract(t.g * 7.31) * (1.2 - many);
      float wide = 0.02 + fwidth(e.r) * 0.9;
      float under = hasE * smoothstep(gapE - 0.30, gapE + 0.02, e.r), foot = hasE * smoothstep(gapE - wide, gapE + wide, e.r), top = hasT * smoothstep(gapT - wide, gapT + wide, t.r);
      // far away the fields run together to pale bands
      float band = smoothstep(0.55, 0.78, texture2D(noise, p * vec2(0.0045, 0.022) + 0.11).r * 0.75 + field * 0.35 + (ice - 0.5) * 0.35) * (1.0 - free);
      float away = smoothstep(55.0, 130.0, far);
      foot = mix(foot, band, away); top = mix(top, band, away);
      // under water it shows green blue round its edge; the broken side is lit through; snow on top
      c = mix(c, shallow * 1.1 + sky * 0.10, under * (1.0 - foot) * 0.70 * (1.0 - away));
      vec3 side = mix(shallow * 0.8, vec3(0.42, 0.80, 0.98) * mix(key, vec3(1.0), 0.4), 0.42) * (0.55 + 0.75 * texture2D(noise, p * vec2(0.5, 0.12)).g) * (0.55 + 0.45 * dot(key, vec3(0.33)));
      c = mix(c, side + shallow * 0.25, foot * (1.0 - top));
      vec3 grain = snowy(texture2D(snowMap, p * 0.12).rgb);
      vec3 M = normalize(vec3(-(t.b - 0.5) * 0.42, 1.0, -(t.a - 0.5) * 0.42));
      vec3 white = snowed(mix(vec3(dot(grain, vec3(0.333))), grain, 0.5) * (0.86 + 0.40 * fract(t.g * 13.7)), M);
      // wet and dark where the sea washes over the edge, then a bright lip
      white *= mix(1.0, 0.66 + 0.34 * smoothstep(gapT + 0.02, gapT + 0.16, t.r), 0.8 * (1.0 - away));
      white += (rim * 0.22 + key * 0.22) * smoothstep(gapT + 0.045, gapT + 0.01, t.r) * (1.0 - away) * smoothstep(0.35, 0.65, texture2D(noise, p * 0.06 + 0.7).r);
      // drifts: long soft shapes, with the shade of their lee side
      float drift = texture2D(noise, p * vec2(0.034, 0.075)).r, lee = drift - texture2D(noise, (p + sun.xz * 0.9) * vec2(0.034, 0.075)).r;
      white *= 0.80 + 0.22 * drift + 0.9 * clamp(lee * 2.6, -0.34, 0.20);
      vec3 beam = vW - beamFrom; float along = dot(beam, beamTo), off = length(beam - beamTo * along);
      vec3 warm = vec3(1.0, 0.50, 0.14) * smoothstep(1.0, 0.1, off / (1.8 + along * 0.22)) * step(0.0, along) * exp(-along * 0.022);
      white += grain * warm * 0.9;
      c += warm * 0.25 * smoothstep(0.6, 0.9, height);
      c = mix(c, white, top);
      // --- foam: along her side, in the waves from her bow, in the wake
      float lace = max(texture2D(water, p * 0.11).a, texture2D(water, p * 0.23 + 0.4).a);
      float near = exp(-hull * 0.95) * step(q.x, 17.4) * smoothstep(-24.0, -10.0, q.x) + bowWave * 0.75 + exp(-q.y * q.y * 0.10) * smoothstep(-15.0, -18.0, q.x) * exp((q.x + 16.0) * 0.045);
      float foam = smoothstep(1.02 - near, 1.22 - near, 0.35 + 0.72 * lace) * smoothstep(0.03, 0.2, near);
      c = mix(c, (sky * 0.42 + key * 0.50) * (0.8 + 0.3 * lace), foam * 0.88);
      // --- the figures stand before the water and light it
      float wob = (height - 0.6) * 0.10;
      vec2 s = vS.xy / vS.w;
      vec3 k = exp(-pow((vec3(s.x + wob) - vec3(-0.60, 0.0, 0.60)) / 0.17, vec3(2.0)));
      float near1 = smoothstep(-0.35, -0.72, s.y) * smoothstep(-1.12, -0.78, s.y);
      c += (glowL * k.x + glowM * k.y + glowR * k.z) * near1 * (0.18 + 0.82 * smoothstep(0.55, 0.9, height + top * 0.12)) * 0.85;
      c = hazed(c, far);
      c = mix(c, mix(low, fog, 0.6), smoothstep(60.0, 420.0, far));
      // beyond that there is only haze, whatever the sums above came to
      if (far > 420.0) c = mix(low, fog, 0.6);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`;
  return new T.ShaderMaterial({
    uniforms: { ...air.u, room: { value: baked.room }, noise: { value: baked.noise }, water: { value: baked.water }, plates: { value: baked.plates }, snowMap: snow, ...more },
    vertexShader: 'varying vec3 vW; varying vec4 vS; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; vS = gl_Position; }',
    fragmentShader: `varying vec3 vW; varying vec4 vS; uniform sampler2D room, noise, water, plates, snowMap, glass; uniform float run; uniform vec3 beamFrom, beamTo, glowL, glowM, glowR;
      ${Air.head(code)}\n${code}`,
  });
}

export function skirtMaterial(air: Air, baked: Baked) {
  const code = /* glsl */ `
    ${TONES}
    void main() {
      float far = length(cameraPosition - vW);
      float lace = texture2D(water, vP * 0.21 + time * 0.004).a, n = texture2D(noise, vP * 0.09 + time * 0.003).r;
      float line = smoothstep(0.30, 0.22, t1 + (n - 0.5) * 0.3) * (0.55 + 0.45 * lace);
      float body = smoothstep(1.0, 0.15, t1 + (n - 0.5) * 0.5);
      vec3 c = mix(shallow * 1.5 + sky * 0.15, sky * 0.35 + key * 0.55, line);
      gl_FragColor = vec4(hazed(c, far), max(line * 0.8, body * 0.75));
      #include <colorspace_fragment>
    }`;
  return new T.ShaderMaterial({
    uniforms: { ...air.u, room: { value: baked.room }, noise: { value: baked.noise }, water: { value: baked.water } },
    transparent: true, depthWrite: false, side: T.DoubleSide,
    vertexShader: 'attribute float out1; varying vec3 vW; varying vec2 vP; varying float t1; void main() { t1 = out1; vP = (mat3(instanceMatrix) * position).xz + float(gl_InstanceID) * 3.7; vec4 p = instanceMatrix * vec4(position, 1.0); p.y = 0.04; vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 vW; varying vec2 vP; varying float t1; uniform sampler2D room, noise, water; ${Air.head(code)}\n${code}`,
  });
}
