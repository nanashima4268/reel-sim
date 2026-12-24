import * as T from 'three';

/**
 * The LCD's light (decision 0036): surfaces in two or three flat tones with a thin bright rim, lamps with strong glow.
 * `paint` is code that sees `c` (the colour), `P` (place on the part), `W` (place in the scene), `N` and `V`, and may
 * change `c` and add to `lit` (light of its own) before the tones are laid on.
 */
export const LIGHT = {
  moon: new T.Vector3(-0.62, 0.62, 0.48).normalize(),
  sky: new T.Color('#1d4b86'),
  shade: new T.Color('#0a1c3e'),
  key: new T.Color('#bcd8ff'),
};
export const NOISE = /* glsl */ `
  float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;

export function toon(color: string, paint = '', uniforms: Record<string, T.IUniform> = {}, more: T.ShaderMaterialParameters = {}) {
  return new T.ShaderMaterial({
    uniforms: { color: { value: new T.Color(color) }, moon: { value: LIGHT.moon }, sky: { value: LIGHT.sky }, shade: { value: LIGHT.shade }, key: { value: LIGHT.key }, fog: { value: new T.Color('#0b2348') }, ...uniforms },
    vertexShader: /* glsl */ `
      varying vec3 vP, vW, vN; varying vec2 vUv;
      void main() {
        vP = position; vUv = uv;
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        p = modelMatrix * p;
        vW = p.xyz; vN = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vW, vN; varying vec2 vUv;
      uniform vec3 color, moon, sky, shade, key, fog;
      ${Object.keys(uniforms).map((k) => (uniforms[k].value instanceof T.Texture ? `uniform sampler2D ${k};` : uniforms[k].value instanceof T.Color || uniforms[k].value instanceof T.Vector3 ? `uniform vec3 ${k};` : uniforms[k].value instanceof T.Vector2 ? `uniform vec2 ${k};` : `uniform float ${k};`)).join('\n')}
      ${NOISE}
      void main() {
        vec3 c = color, lit = vec3(0.0), P = vP, W = vW, N = normalize(vN), V = normalize(cameraPosition - vW);
        float gloss = 0.0, alpha = 1.0;
        ${paint}
        float d = dot(N, moon);
        float tone = 0.22 + 0.33 * smoothstep(-0.12, -0.06, d) + 0.45 * smoothstep(0.4, 0.46, d);
        tone *= 0.8;
        vec3 light = mix(shade, key, tone) + sky * (0.25 + 0.35 * max(0.0, N.y));
        float rim = pow(1.0 - max(0.0, dot(N, V)), 3.0);
        vec3 o = c * light + sky * smoothstep(0.35, 0.5, rim) * 0.7;
        o += key * gloss * smoothstep(0.55, 0.7, pow(max(0.0, dot(reflect(-moon, N), V)), 18.0));
        o += lit;
        o = mix(o, fog, smoothstep(50.0, 110.0, length(cameraPosition - vW)) * 0.75);
        gl_FragColor = vec4(o, alpha);
        #include <colorspace_fragment>
      }`,
    ...more,
  });
}
