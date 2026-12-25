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

/** ice that floats: snow on top, blue broken sides with light in them; one program for floes, bergs and splinters */
export function iceMaterial(air: Air, baked: Baked, snow: T.IUniform) {
  const code = /* glsl */ `
    ${TONES}
    void main() {
      if (flip < 0.0 && vW.y < 0.0) discard;
      vec3 N = normalize(vN), V = cameraPosition * vec3(1.0, flip, 1.0) - vW;
      float far = length(V); V /= far;
      float top = smoothstep(0.62, 0.86, N.y);
      float far1 = 1.0 / (1.0 + max(0.0, vTop - 2.0) * 0.3);
      // the snow on it lies in drifts; the planes it is built of do not show
      vec4 dune = texture2D(plates, vP.xz * 0.045 * far1 + vSeed);
      vec2 big = vec2(texture2D(noise, vP.xz * 0.05 * far1 + vSeed).r - texture2D(noise, (vP.xz + vec2(0.6, 0.0)) * 0.05 * far1 + vSeed).r, texture2D(noise, vP.xz * 0.05 * far1 + vSeed).r - texture2D(noise, (vP.xz + vec2(0.0, 0.6)) * 0.05 * far1 + vSeed).r);
      N = normalize(mix(N, vec3(N.x * 0.35, 1.0, N.z * 0.35) + vec3((dune.b - 0.5) * 0.35 + big.x * 2.6, 0.0, (dune.a - 0.5) * 0.35 + big.y * 2.6), top));
      vec3 grain = snowy(texture2D(snowMap, vP.xz * 0.11 * far1 + vSeed).rgb);
      // the broken side: layers of old snow, upright fissures
      vec2 s = vec2(dot(vP.xz, vec2(0.7, 0.71)) * 0.21, vP.y * 0.30) * far1 + vSeed;
      float fissure = texture2D(noise, s * vec2(1.6, 0.35)).g;
      float layer = texture2D(noise, s * vec2(0.12, 0.55)).r;
      float crack = smoothstep(0.62, 0.80, texture2D(noise, s * vec2(0.9, 0.22) + 0.3).g);
      vec3 wall = mix(shallow * 0.75, vec3(0.46, 0.78, 0.96), 0.15 + 0.55 * layer) * (0.42 + 0.95 * smoothstep(0.25, 0.80, fissure)) + shallow * crack * 0.9;
      vec3 c = mix(wall, grain, top);
      vec3 o = mix(toned(c, N, 1.0), snowed(c, N), top);
      // light goes through thin ice: brightest near the water and along the upper edge
      float thin = exp(-abs(vW.y) * 1.8) + 0.35 * exp(-abs(vTop - vP.y) * 5.0);
      o += (shallow * 1.2 + sky * 0.35) * thin * (1.0 - top) * (0.35 + 0.9 * fissure);
      float glint = pow(max(0.0, dot(reflect(-V, N), sun)), 24.0);
      o += key * glint * (1.0 - top) * 0.7 * smoothstep(0.4, 0.7, fissure);
      // small pieces are light through and through
      o = mix(o, (sky * 0.30 + key * 0.45 + shallow * 0.35) * (0.55 + 0.75 * fissure) + key * 0.35 * top, 0.75 * step(vTop, -0.5));
      o += edged(N, V) * 0.5;
      // the searchlight's warmth on what lies in its way
      vec3 b = vW - beamFrom; float along = dot(b, beamTo), off = length(b - beamTo * along);
      o += c * vec3(1.0, 0.55, 0.2) * smoothstep(1.0, 0.2, off / (1.6 + along * 0.2)) * step(0.0, along) * exp(-along * 0.03) * 1.1;
      o = hazed(o, far);
      gl_FragColor = vec4(o, 1.0);
      #include <colorspace_fragment>
    }`;
  return new T.ShaderMaterial({
    uniforms: { ...air.u, room: { value: baked.room }, noise: { value: baked.noise }, plates: { value: baked.plates }, snowMap: snow, flip, beamFrom: { value: new T.Vector3() }, beamTo: { value: new T.Vector3(1, 0, 0) } },
    vertexShader: /* glsl */ `
      uniform float flip; varying vec3 vP, vW, vN; varying vec2 vSeed; varying float vTop;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        vSeed = vec2(0.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * (n / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));
          vSeed = vec2(float(gl_InstanceID) * 0.37, float(gl_InstanceID) * 0.71);
          // texture stays on the ice while it drifts
          vP = mat3(instanceMatrix) * position; vTop = length(instanceMatrix[0].xyz) < 1.3 ? -1.0 : length(instanceMatrix[1].xyz);
        #else
          vP = position; vTop = 9.0;
        #endif
        p = modelMatrix * p;
        vW = p.xyz; vN = normalize(mat3(modelMatrix) * n);
        p.y *= flip;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `varying vec3 vP, vW, vN; varying vec2 vSeed; varying float vTop; uniform sampler2D room, noise, plates, snowMap; uniform float flip; uniform vec3 beamFrom, beamTo;
      ${Air.head(code)}\n${code}`,
  });
}

/** light in the air is added to what is behind it */
export const ADD = { transparent: true, depthWrite: false, blending: T.AdditiveBlending } as const;
