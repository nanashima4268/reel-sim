import * as T from 'three';
import { type Baked, HASH, sheet } from './bake.ts';
import { Air } from './stages.ts';
import { flip } from './toon.ts';

/** what the baked picture of the sky covers: half its width (radians round the camera), its lowest and highest slope */
const HALF = 0.62, LOW = -0.03, HIGH = 0.72;

/** the sky of one stage: gradient, clouds, stars, moon and the far mountains. Costly, so it is drawn once for each stage */
const PAINT = /* glsl */ `
  ${HASH}
  float n(vec2 p) { return texture2D(noise, p).r; }
  /** clouds as sheets seen in perspective, thinner towards the horizon */
  float cover(vec2 q) {
    vec2 p = vec2(q.x * 0.95, 0.34) / (max(q.y, 0.0) + 0.16);
    vec2 w = vec2(n(p * 0.05 + 0.3), n(p * 0.05 + 0.7)) - 0.5;
    float a = n(p * vec2(0.055, 0.12) + w * 0.24 + land * 0.23);
    float b = n(p * vec2(0.17, 0.42) + w * 0.5 + land * 0.51);
    float c = texture2D(noise, p * vec2(0.42, 1.2) + w * 0.9).g;
    return a * 0.70 + b * 0.24 + c * 0.10;
  }
  void main() {
    vec2 q = vec2((vUv.x - 0.5) * ${(2 * HALF).toFixed(2)}, mix(${LOW.toFixed(2)}, ${HIGH.toFixed(2)}, vUv.y));
    float up = max(0.0, q.y);
    vec3 c = mix(low, middle, smoothstep(0.0, 0.22, up));
    c = mix(c, zenith, smoothstep(0.12, 0.62, up));
    float side = q.x / ${HALF.toFixed(2)} - glowAt;
    c += glow * exp(-up * 9.0 - side * side * 2.2) * 0.55;
    // stars: three sizes, a denser band across
    for (int i = 0; i < 3; i++) {
      float k = float(i), size = 46.0 + 58.0 * k;
      vec2 s = q * size, cell = floor(s), f = fract(s) - 0.5 - 0.6 * (hash2(cell + k * 9.0) - 0.5);
      float r = length(f) * ${((1536 / (2 * HALF))).toFixed(1)} / size, h = hash(cell + 31.0 * k);
      float band = 0.35 + 0.9 * exp(-pow((q.y - 0.42 - q.x * 0.35) * 5.0, 2.0));
      float on = step(1.0 - 0.34 * band, h) * (0.35 + 0.65 * hash(cell + 3.0));
      vec3 tone = mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.9, 0.78), hash(cell + 77.0));
      c += tone * on * stars * smoothstep(0.02, 0.2, up) * (exp(-r * r * (0.5 + 0.35 * k)) + (i == 0 ? 0.35 * exp(-r * 0.6) : 0.0)) * (1.2 - 0.3 * k);
    }
    c += middle * 0.35 * stars * exp(-pow((q.y - 0.42 - q.x * 0.35) * 5.0, 2.0)) * smoothstep(0.35, 0.8, n(q * 1.7 + 0.2));
    // the moon, its glow, and the ring that ice crystals in the air draw round it
    vec2 m = vec2((vUv.x - moon.x) * ${(2 * HALF).toFixed(2)}, (vUv.y - moon.y) * ${(HIGH - LOW).toFixed(2)});
    float r = length(m) / max(moon.z, 1e-4);
    float disc = moon.z > 0.0 ? smoothstep(1.02, 0.985, r) : 0.0;
    float lit = 0.0;
    if (moon.z > 0.0) {
      // seas with soft shores, craters that throw rays, a darker limb
      vec2 w = m + 0.010 * (vec2(n(m * 9.0), n(m * 9.0 + 0.4)) - 0.5);
      float seas = smoothstep(0.30, 0.85, n(w * 2.3 + 0.21) * 0.55 + n(w * 6.0 + 0.4) * 0.30 + n(w * 17.0) * 0.15);
      float rays = 0.0;
      for (int i = 0; i < 5; i++) { vec2 h = (hash2(vec2(float(i), 4.0)) - 0.5) * 1.3; vec2 d = m / moon.z - h; float l = length(d); rays += (0.30 * exp(-l * 9.0) * (0.4 + texture2D(noise, vec2(atan(d.y, d.x) * 1.3, 0.2 * float(i))).g) + 0.22 * smoothstep(0.07, 0.05, l) * smoothstep(0.02, 0.05, l)); }
      float fine1 = texture2D(noise, m * 21.0).g;
      vec3 face = mix(vec3(1.0, 0.99, 0.94), vec3(0.58, 0.70, 0.90), clamp(seas - rays, 0.0, 1.0)) * (0.84 + 0.14 * fine1) * (0.74 + 0.26 * pow(max(0.0, 1.0 - r * r), 0.35));
      lit = exp(-max(0.0, r - 1.0) * 0.55);
      c += glow * (lit * 0.26 + 0.12 / (1.0 + r * 0.6));
      float ring = exp(-pow((r - 3.5) * 5.5, 2.0)) + 0.35 * exp(-pow((r - 3.75) * 2.4, 2.0));
      c += mix(vec3(1.0, 0.72, 0.5), vec3(0.62, 0.8, 1.0), smoothstep(3.35, 3.7, r)) * ring * 0.36 * moon.w;
      c = mix(c, face * face * 1.02, disc);
    }
    // clouds: flat tones with a lit edge towards the light
    vec2 to = moon.z > 0.0 ? -normalize(m + 1e-4) : normalize(vec2(glowAt - q.x / ${HALF.toFixed(2)}, -0.55 - q.y * 2.0));
    float d = cover(q), e = cover(q + to * 0.018), g = cover(q + to * 0.06);
    float edge0 = mix(0.72, 0.36, clouds);
    float body = smoothstep(edge0 - 0.05, edge0 + 0.34, d);
    body = mix(body, body * body, 0.4);
    float light = clamp((d - e) * 9.0 + 0.32 + (d - g) * 3.0, 0.0, 1.0);
    light = mix(light, smoothstep(0.25, 0.75, light), 0.35);
    // lit from below near the horizon, in their own shade higher up
    vec3 k = mix(mix(cloudDark, middle, 0.35), mix(mix(cloud, middle * 1.25, 0.55 * smoothstep(0.10, 0.50, up)), low, 0.35 * exp(-up * 6.0)), light * (0.42 + 0.58 * exp(-up * 3.2)) + lit * 0.5);
    k += glow * 0.45 * smoothstep(0.16, 0.0, body - 0.35) * body * exp(-side * side * 1.6 - up * 2.2);
    float open1 = 1.0 - body;
    c = mix(c, k, body * (0.92 - 0.90 * disc) * smoothstep(-0.01, 0.05, q.y));
    // two ranges of mountains; the far one paler, the other way round
    for (int i = 0; i < 2; i++) {
      float f = float(i), tall = i == 0 ? 0.075 : 0.105;
      // within the picture's own width, so that it never meets its mirror image
      float x = 0.5 + (vUv.x - 0.5) * (i == 0 ? 0.80 : 1.05) + (land - 1.5) * (i == 0 ? 0.09 : -0.07);
      if (i == 0 || mod(land, 2.0) > 0.5) x = 1.0 - x;
      vec4 far = texture2D(map, vec2(x, clamp(q.y / tall, 0.004, 0.996)));
      float t = dot(far.rgb, vec3(0.3, 0.5, 0.2)) * 1.0;
      vec3 rock = mix(shade * 0.62, mix(sky, key, 0.55), smoothstep(0.03, 0.42, t));
      rock += rim * 0.30 * smoothstep(0.3, 0.6, t);
      rock = mix(rock, mix(low, fog, 0.5), (i == 0 ? 0.62 : 0.24) + 0.3 * exp(-up * 40.0) + 0.4 * smoothstep(0.85, 1.0, clouds) );
      float on = far.a * step(q.y, tall * 0.997) * step(0.0, q.y);
      c = mix(c, rock, on); open1 *= 1.0 - on;
    }
    // haze on the sea's edge
    c = mix(c, mix(low, fog, 0.6) + glow * 0.18 * exp(-side * side * 2.0), exp(-max(0.0, q.y) * 50.0) * 0.96);
    gl_FragColor = vec4(c, open1);
  }`;

/** the way from the eye to the baked picture, for the sky itself and for what mirrors it */
export const LOOK = /* glsl */ `
  vec2 skyAt(vec3 d) {
    float a = atan(-d.x, -d.z) - (way - 3.14159265);
    a = mod(a + 3.14159265, 6.2831853) - 3.14159265;
    return vec2(clamp(0.5 - a / ${(2 * HALF).toFixed(2)}, 0.002, 0.998), clamp((d.y / length(d.xz) - (${LOW.toFixed(2)})) / ${(HIGH - LOW).toFixed(2)}, 0.004, 0.996));
  }`;
/** curtains of light, each a bending line with rays standing on it. A faint light in the sky, never a sign of anything */
export const AURORA = /* glsl */ `
  vec3 aurora(vec2 u) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float x = u.x * (1.5 + 0.35 * k) + k * 0.37;
      float bend = texture2D(noise, vec2(x * 0.16 + time * 0.0060, 0.13 + k * 0.31 + time * 0.0030)).r;
      float fold = x + 0.16 * sin(bend * 9.0 + k);
      float line = 0.34 + 0.12 * k + 0.30 * (bend - 0.5) - 0.10 * u.x;
      float up = u.y - line;
      vec2 fine = texture2D(noise, vec2(fold * 1.15 + time * 0.012, 0.02 * k + time * 0.009)).rb;
      float ray = texture2D(noise, vec2(fold * 0.55 - time * 0.020, 0.5 + 0.17 * k)).r;
      float tall = 5.2 - 2.9 * ray;
      float body = smoothstep(-0.018, 0.02, up) * exp(-max(0.0, up) * tall * 1.7);
      float rays = 0.25 + 1.1 * ray * ray + 0.5 * (fine.x - 0.4);
      float foot = exp(-pow((up - 0.012) * 42.0, 2.0)) * 0.55;
      vec3 tone = mix(curtainLow, curtainHigh, smoothstep(0.03, 0.34, up));
      sum += tone * (body * max(0.0, rays) + foot * ray) * (0.62 - 0.16 * k) * smoothstep(0.25, 0.6, bend + 0.12 * k);
    }
    return sum * curtain;
  }`;

/** the sky as the camera sees it, wherever that looks */
export class Sky {
  readonly baked = new T.WebGLRenderTarget(1536, 768, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  readonly mesh: T.Mesh;
  private readonly paint;

  constructor(air: Air, baked: Baked, map: T.IUniform) {
    this.baked.texture.colorSpace = T.SRGBColorSpace;
    this.paint = sheet(`uniform sampler2D noise, map; ${Air.head(PAINT)}\n${PAINT}`, { ...air.u, noise: { value: baked.noise }, map });
    const code = /* glsl */ `
      ${LOOK} ${AURORA}
      void main() {
        vec2 u = skyAt(vD);
        // the clouds go by, the mountains stand: two copies that run on in turn, each fading before it starts anew
        float run = time * 0.045, p1 = fract(run), p2 = fract(run + 0.5), high = moon.z > 0.0 ? 0.0 : 0.055 * smoothstep(0.17, 0.42, u.y); // the moon stands too
        vec4 s = mix(texture2D(sheetOfSky, u - vec2((p1 - 0.5) * high, 0.0)), texture2D(sheetOfSky, u - vec2((p2 - 0.5) * high, 0.0)), abs(1.0 - 2.0 * p1));
        vec3 c = s.rgb;
        // behind the clouds and the mountains (alpha)
        if (curtain > 0.0) c += aurora(u) * smoothstep(0.06, 0.2, u.y) * (0.12 + 0.88 * s.a);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`;
    this.mesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { ...air.u, noise: { value: baked.noise }, sheetOfSky: { value: this.baked.texture }, back: { value: new T.Matrix4() }, flip },
      depthWrite: false, depthTest: false,
      vertexShader: 'uniform mat4 back; uniform float flip; varying vec3 vD; void main() { vec4 p = back * vec4(position.xy, 1.0, 1.0); vD = (p.xyz / p.w - cameraPosition) * vec3(1.0, flip, 1.0); gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform sampler2D noise, sheetOfSky; ${Air.head(code)}\n${code}`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
    this.mesh.onBeforeRender = (_r, _s, camera) => {
      const m = (this.mesh.material as T.ShaderMaterial).uniforms.back.value as T.Matrix4;
      m.multiplyMatrices(camera.matrixWorld, (camera as T.PerspectiveCamera).projectionMatrixInverse);
      (this.mesh.material as T.ShaderMaterial).uniformsNeedUpdate = true;
    };
  }

  view = () => ({ what: this.paint.scene, camera: this.paint.camera, target: this.baked });
  /** another stage: once */
  draw(renderer: T.WebGLRenderer) {
    renderer.setRenderTarget(this.baked);
    renderer.render(this.paint.scene, this.paint.camera);
  }
}
