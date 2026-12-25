import * as T from 'three';
import type { Baked } from './bake.ts';
import { Air } from './stages.ts';

/**
 * The LCD's light (decision 0036): flat tones with crisp borders, a bright rim from behind, lamps that glow. Everything of
 * one kind shares one program; what a part is made of stands in its vertices (parts.ts).
 */
export const TONES = /* glsl */ `
  /** three tones of the moon's or the sun's light, over light from the sky and from the snow below */
  vec3 toned(vec3 c, vec3 N, float shadow) {
    float d = dot(N, sun);
    float t = smoothstep(-0.10, -0.02, d) * 0.34 + smoothstep(0.30, 0.38, d) * 0.42 + smoothstep(0.80, 0.86, d) * 0.24;
    return c * (mix(shade * 1.1, key * 1.25, t * shadow) + sky * (0.26 + 0.30 * N.y));
  }
  /** snow scatters light: soft tones, however low the light comes in */
  vec3 snowed(vec3 c, vec3 N) {
    float t = smoothstep(0.25, 0.95, dot(N, normalize(sun + vec3(0.0, 0.75, 0.0))));
    // the brighter the snow, the more of the light's own colour; its shade is the sky's
    return c * (mix(shade * 1.0, key * 0.90, t * 0.74) + sky * (0.52 - 0.16 * t));
  }
  /** what stands behind, bright along the edge that looks away */
  vec3 edged(vec3 N, vec3 V) {
    float r = 1.0 - max(0.0, dot(N, V));
    return rim * smoothstep(0.55, 0.78, r) * (0.35 + 0.65 * max(0.0, dot(N, normalize(sun - V * 0.6))));
  }
  vec3 snowy(vec3 t) { return mix(vec3(0.56, 0.71, 0.90), vec3(0.95, 0.98, 1.0), smoothstep(0.10, 0.62, dot(t, vec3(0.45, 0.4, 0.15)))); }
  vec3 hazed(vec3 c, float far) { return mix(c, mix(fog, low, 0.25), 1.0 - exp(-pow(far / clear, 1.6))); }
  /** light that is mirrored: x round, y up */
  vec3 mirrored(vec3 R, float blur) { return textureLod(room, vec2(atan(R.z, R.x) * 0.1591549 + 0.5, R.y * 0.5 + 0.5), blur).rgb; }`;

/** 1: the picture; -1: the same scene upside down, as the water mirrors it. Everything is lit as it stands either way */
export const flip = { value: 1 };

export function shipMaterial(air: Air, baked: Baked, plating: T.Texture, lamps: { value: T.Vector3 }[]) {
  const code = /* glsl */ `
    ${TONES}
    void main() {
      if (flip < 0.0 && vW.y < 0.0) discard;
      vec3 N = normalize(vN), V = cameraPosition * vec3(1.0, flip, 1.0) - vW;
      float far = length(V); V /= far;
      vec3 c = vTint;
      float dirt = texture2D(noise, vec2(vP.x * 0.045 + vP.z * 0.05, vP.y * 0.016)).r;
      float spot = texture2D(noise, vP.xz * 0.11 + vP.y * 0.13).g;
      // plating: seams, rivets, streaks that run down from them
      if (vStuff.z > 0.0) {
        vec4 p = texture2D(plating, vUv * 0.125);
        float r1 = p.r * 1.9;
        c *= mix(1.0, r1 * r1 * mix(1.0, r1, 0.6), vStuff.z);
        c *= mix(1.0, 0.70 + 0.62 * dirt, vStuff.z);
      }
      float white = vStuff.w * smoothstep(0.52, 0.72, N.y + (spot - 0.45) * 0.55);
      c = mix(c, vec3(0.80, 0.88, 0.97), white);
      float bright = step(0.9, vStuff.x);
      if (bright > 0.5) {
        // polished steel, brushed along the bow, scored by the ice
        float brush = texture2D(noise, vec2(vUv.y * 0.55 + vUv.x * 0.10, vUv.x * 0.02)).r, score = texture2D(noise, vec2(vUv.y * 0.9 - vUv.x * 0.35, vUv.x * 0.05)).b;
        // as steel is drawn: the sky above a dark horizon, the ice below it, bent along the bow
        float h = vP.y / 5.7 + (brush - 0.5) * 0.16 - (vP.x - 14.0) * 0.045;
        c = mix(vec3(0.30, 0.44, 0.66), vec3(0.03, 0.06, 0.14), smoothstep(-0.05, 0.36, h));
        c = mix(c, vec3(0.66, 0.78, 0.92), smoothstep(0.40, 0.43, h));
        c = mix(c, vec3(0.24, 0.36, 0.58), smoothstep(0.46, 0.80, h));
        c = mix(c, vec3(0.80, 0.90, 1.0), smoothstep(0.86, 0.89, h));
        c *= 0.80 + 0.40 * smoothstep(0.42, 0.60, score);
        c *= mix(1.0, texture2D(plating, vUv * 0.125).r * 1.9, 0.45);
        N = normalize(N + vec3(0.0, (brush - 0.5) * 0.5, 0.0));
      }
      vec3 o = toned(c, N, 1.0);
      // steel mirrors, the smoother the sharper
      float shine = vStuff.x * (1.0 - white);
      vec3 R = reflect(-V, N);
      float f = 0.35 + 0.65 * pow(1.0 - max(0.0, dot(N, V)), 3.0);
      o += mirrored(R, 4.5 - 4.0 * shine) * shine * f * mix(vec3(1.0), c * 2.6, 0.5) * mix(vec3(1.0), sky * 1.6 + rim * 0.5, 0.5);
      o += edged(N, V) * (0.32 + 0.4 * shine) * (1.0 - 0.6 * white);
      // the lamps on the bridge and at the bow light what is near them
      for (int i = 0; i < 2; i++) {
        vec3 to = lamps[i] - vW; float l = length(to);
        float w = max(0.0, dot(N, to / l) * 0.75 + 0.25) / (1.0 + l * l * 0.05);
        o += (c * 0.8 + 0.04) * vec3(1.0, 0.52, 0.16) * smoothstep(0.02, 0.07, w) * min(w * 3.0, 0.9);
      }
      // light of its own; a window is darker at its lower edge, where the people and the desks are
      if (vStuff.y > 0.0) {
        float pane = vUv.y < 0.0 ? 1.0 : 0.62 + 0.5 * vUv.y;
        vec2 g = fract(vUv * vec2(1.0, 1.0));
        o = mix(o, vTint * pane, min(1.0, vStuff.y));
      }
      o = mix(o, hazed(o, far), 1.0 - 0.7 * min(1.0, vStuff.y));
      gl_FragColor = vec4(o, 1.0);
      #include <colorspace_fragment>
    }`;
  return new T.ShaderMaterial({
    uniforms: { ...air.u, room: { value: baked.room }, noise: { value: baked.noise }, plating: { value: plating }, lamps: { value: lamps.map((l) => l.value) }, flip },
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float flip; attribute vec3 tint; attribute vec4 stuff;
      varying vec3 vP, vW, vN, vTint; varying vec4 vStuff; varying vec2 vUv;
      void main() {
        vP = position; vUv = uv; vTint = tint; vStuff = stuff;
        vec4 p = modelMatrix * vec4(position, 1.0);
        vW = p.xyz; vN = mat3(modelMatrix) * normal;
        p.y *= flip;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `varying vec3 vP, vW, vN, vTint; varying vec4 vStuff; varying vec2 vUv; uniform sampler2D room, noise, plating; uniform vec3 lamps[2]; uniform float flip;
      ${Air.head(code)}\n${code}`,
  });
}

/** ice that floats: snow on top, blue broken sides with light in them; one program for floes, bergs and splinters */
export function iceMaterial(air: Air, baked: Baked, snow: T.IUniform) {
  const code = /* glsl */ `
    ${TONES}
    void main() {
      if (flip < 0.0 && vW.y < 0.0) discard;
      vec3 N = normalize(vN), V = cameraPosition * vec3(1.0, flip, 1.0) - vW;
      float far = length(V); V /= far;
      float top = smoothstep(0.50, 0.72, N.y);
      float far1 = 1.0 / (1.0 + max(0.0, vTop - 2.0) * 0.3);
      vec3 grain = snowy(texture2D(snowMap, vP.xz * 0.11 * far1 + vSeed).rgb);
      // the broken side: layers of old snow, upright fissures
      vec2 s = vec2(dot(vP.xz, vec2(0.7, 0.71)) * 0.21, vP.y * 0.30) * far1 + vSeed;
      float fissure = texture2D(noise, s * vec2(1.6, 0.35)).g;
      float layer = texture2D(noise, s * vec2(0.12, 0.55)).r;
      vec3 wall = mix(shallow * 0.9, vec3(0.50, 0.74, 0.92), 0.25 + 0.45 * layer) * (0.62 + 0.75 * smoothstep(0.28, 0.75, fissure));
      vec3 c = mix(wall, grain, top);
      vec3 o = mix(toned(c, N, 1.0), snowed(c, N), top);
      // light goes through thin ice: brightest near the water and along the upper edge
      float thin = exp(-abs(vW.y) * 1.8) + 0.35 * exp(-abs(vTop - vP.y) * 5.0);
      o += (shallow * 1.2 + sky * 0.35) * thin * (1.0 - top) * (0.35 + 0.9 * fissure);
      float glint = pow(max(0.0, dot(reflect(-V, N), sun)), 24.0);
      o += key * glint * (1.0 - top) * 0.7 * smoothstep(0.4, 0.7, fissure);
      o += edged(N, V) * 0.5;
      // the searchlight's warmth on what lies in its way
      vec3 b = vW - beamFrom; float along = dot(b, beamTo), off = length(b - beamTo * along);
      o += c * vec3(1.0, 0.55, 0.2) * smoothstep(1.0, 0.2, off / (1.6 + along * 0.2)) * step(0.0, along) * exp(-along * 0.03) * 1.1;
      o = hazed(o, far);
      gl_FragColor = vec4(o, 1.0);
      #include <colorspace_fragment>
    }`;
  return new T.ShaderMaterial({
    uniforms: { ...air.u, room: { value: baked.room }, noise: { value: baked.noise }, snowMap: snow, flip, beamFrom: { value: new T.Vector3() }, beamTo: { value: new T.Vector3(1, 0, 0) } },
    vertexShader: /* glsl */ `
      uniform float flip; varying vec3 vP, vW, vN; varying vec2 vSeed; varying float vTop;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        vSeed = vec2(0.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * (n / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));
          vSeed = vec2(float(gl_InstanceID) * 0.37, float(gl_InstanceID) * 0.71);
          // texture stays on the ice while it drifts
          vP = mat3(instanceMatrix) * position; vTop = length(instanceMatrix[1].xyz);
        #else
          vP = position; vTop = 9.0;
        #endif
        p = modelMatrix * p;
        vW = p.xyz; vN = normalize(mat3(modelMatrix) * n);
        p.y *= flip;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `varying vec3 vP, vW, vN; varying vec2 vSeed; varying float vTop; uniform sampler2D room, noise, snowMap; uniform float flip; uniform vec3 beamFrom, beamTo;
      ${Air.head(code)}\n${code}`,
  });
}

/** light in the air: halos, beams and streaks, all added. `kind` 0: halo, 1: the beam's cone, 2: a small star */
export const ADD = { transparent: true, depthWrite: false, blending: T.AdditiveBlending } as const;
