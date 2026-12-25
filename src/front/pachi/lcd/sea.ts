import * as T from 'three';
import { dice } from '../ice.ts';
import { Ship } from './ship.ts';
import { NOISE, toon } from './toon.ts';

/** The normal state's place: the ship breaks her way through a sea of floes in the polar night, under a faint aurora. */
/** how fast the ship passes the ice, units a second */
const SPEED = 3.4;
const WIDE = 74;

/** a floe: an uneven slab, its broken side below the snow */
function floe(random: () => number) {
  const n = 9 + Math.floor(random() * 5);
  const rim: [number, number][] = [];
  const turn = random() * 7;
  for (let i = 0; i < n; i++) {
    const a = turn + ((i + (random() - 0.5) * 0.7) / n) * Math.PI * 2;
    const r = 0.72 + random() * 0.38;
    rim.push([Math.cos(a) * r, Math.sin(a) * r * 0.7]);
  }
  const at: number[] = [];
  const h = () => 0.17 + random() * 0.1;
  const top = rim.map(([x, z]): [number, number, number] => [x, h(), z]);
  const mid = rim.map(([x, z]): [number, number, number] => [x * (1.02 + random() * 0.08), 0.04, z * (1.02 + random() * 0.1)]);
  const low = rim.map(([x, z]): [number, number, number] => [x * 0.86, -0.25, z * 0.86]);
  const peak: [number, number, number] = [(random() - 0.5) * 0.4, 0.27 + random() * 0.12, (random() - 0.5) * 0.3];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    at.push(...peak, ...top[j], ...top[i]);
    at.push(...top[i], ...top[j], ...mid[i], ...top[j], ...mid[j], ...mid[i]);
    at.push(...mid[i], ...mid[j], ...low[i], ...mid[j], ...low[j], ...low[i]);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(new Array((at.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

export class Sea {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(35, 272 / 200, 0.5, 400);
  readonly ship = new Ship();
  private readonly time = { value: 0 };
  /** the figures' colours, which the water carries: left, middle, right */
  readonly glow = [new T.Color(0, 0, 0), new T.Color(0, 0, 0), new T.Color(0, 0, 0)];
  private readonly floes: { mesh: T.InstancedMesh; list: { x: number; z: number; s: number; r: number; tall: number }[] }[] = [];
  private readonly shards: T.InstancedMesh;
  private readonly spray: T.Points<T.BufferGeometry, T.ShaderMaterial>;
  private readonly snow: T.Points;
  private readonly bits: { a: number; b: number; c: number }[] = [];
  private readonly calm: boolean;
  private readonly far = { value: new T.Texture() as T.Texture };
  /** 1 once the pictures are there */
  private readonly has = { value: 0 };
  private readonly ice = { value: new T.Texture() as T.Texture };

  constructor(calm: boolean) {
    this.calm = calm;
    const { scene } = this;
    // --- sky, mountains and aurora: one sheet far behind
    const sky = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
      uniforms: { map: this.far, has: this.has, time: this.time },
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D map; uniform float has, time;
        ${NOISE}
        void main() {
          vec3 c = mix(vec3(0.012, 0.045, 0.12), vec3(0.002, 0.006, 0.025), smoothstep(0.15, 0.9, vUv.y));
          if (has > 0.5) { c = texture2D(map, vUv).rgb; c = c * (0.35 + 1.6 * c) * vec3(0.8, 0.95, 1.15); }
          // a curtain: rays standing on a slowly bending line
          for (int i = 0; i < 2; i++) {
            float k = float(i);
            float x = vUv.x * (3.0 + k) + k * 5.0;
            float line = 0.3 + 0.045 * k + 0.035 * sin(x * 1.3 + time * 0.05) + 0.03 * noise(vec2(x * 1.7 - time * 0.06, k));
            float up = vUv.y - line;
            float ray = 0.35 + 0.65 * noise(vec2(x * 13.0 + time * 0.12, k * 9.0)) * noise(vec2(x * 3.0 - time * 0.09, 4.0));
            float body = smoothstep(-0.02, 0.012, up) * exp(-max(0.0, up) * (17.0 - 9.0 * ray));
            float ends = smoothstep(0.02, 0.3, vUv.x) * smoothstep(1.0, 0.6, vUv.x);
            c += mix(vec3(0.05, 0.75, 0.36), vec3(0.08, 0.3, 0.75), smoothstep(0.0, 0.16, up)) * body * ray * ends * (0.17 - 0.08 * k);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    sky.scale.set(150, 100, 1);
    // the picture's horizon, a fifth from its lower edge, lies on the sea's
    sky.position.set(0, 100 * 0.3 + 5.4, -110);
    sky.renderOrder = -10;
    scene.add(sky);

    // --- the water
    const water = new T.Mesh(new T.PlaneGeometry(260, 150), new T.ShaderMaterial({
      uniforms: { time: this.time, glowL: { value: this.glow[0] }, glowM: { value: this.glow[1] }, glowR: { value: this.glow[2] }, speed: { value: SPEED } },
      vertexShader: 'varying vec3 vW; varying vec4 vS; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; vS = gl_Position; }',
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec4 vS; uniform float time, speed; uniform vec3 glowL, glowM, glowR;
        ${NOISE}
        float wave(vec2 p) {
          return noise(p * vec2(0.55, 1.1) + time * vec2(0.12, 0.2)) + 0.5 * noise(p * vec2(1.3, 2.7) - time * vec2(0.2, 0.28)) + 0.25 * noise(p * vec2(3.1, 6.5) + time * vec2(0.4, -0.3));
        }
        void main() {
          vec2 p = vW.xz + vec2(time * speed, 0.0);
          float far = length(cameraPosition - vW);
          float h = wave(p), e = 0.12 + far * 0.004;
          vec3 N = normalize(vec3((h - wave(p + vec2(e, 0.0))) * 0.5, e * 3.0, (h - wave(p + vec2(0.0, e))) * 0.5));
          vec3 V = normalize(cameraPosition - vW);
          vec3 R = reflect(-V, N);
          float f = 0.06 + 0.94 * pow(1.0 - max(0.0, dot(N, V)), 4.0);
          vec3 above = mix(vec3(0.014, 0.065, 0.17), vec3(0.002, 0.01, 0.036), smoothstep(0.0, 0.5, R.y));
          above += vec3(0.02, 0.32, 0.2) * smoothstep(0.1, 0.3, R.y) * smoothstep(0.55, 0.3, R.y) * 0.5 * smoothstep(20.0, -30.0, vW.x);
          vec3 c = mix(vec3(0.002, 0.016, 0.05), above, f);
          // crests in one flat tone, as drawn
          c += vec3(0.012, 0.045, 0.11) * smoothstep(1.12, 1.18, h) * smoothstep(60.0, 12.0, far);
          // the moon's path at the left, the searchlight's at the right
          float g = pow(max(0.0, dot(R, normalize(vec3(-0.45, 0.42, -0.8)))), 60.0);
          c += vec3(0.35, 0.55, 0.85) * smoothstep(0.35, 0.6, g) * 0.6;
          vec2 q = vW.xz - vec2(20.0, -15.0);
          float warm = exp(-(q.x * q.x) / 160.0 - (q.y * q.y) / 60.0);
          c += vec3(1.0, 0.42, 0.08) * warm * smoothstep(0.75, 1.25, h) * 0.5;
          // the windows and the hull's own shade by the ship
          vec2 s = (vW.xz - vec2(0.6, -17.0)) / vec2(15.0, 3.5);
          c *= 1.0 - 0.6 * exp(-dot(s, s));
          c += vec3(1.0, 0.4, 0.08) * exp(-pow((vW.x - 1.0) / 6.0, 2.0) - pow((vW.z + 13.0) / 4.0, 2.0)) * smoothstep(0.8, 1.15, h) * 0.55;
          // the figures stand over the water and light it
          vec2 at = vS.xy / vS.w;
          float wob = (h - 0.85) * 0.13;
          vec3 k = exp(-pow((vec3(at.x + wob) - vec3(-0.56, 0.0, 0.56)) / 0.13, vec3(2.0)));
          float low = smoothstep(-0.62, -0.7, at.y) * smoothstep(-1.15, -0.72, at.y);
          c += (glowL * k.x + glowM * k.y + glowR * k.z) * low * (0.25 + 0.75 * smoothstep(0.7, 1.1, h)) * 0.8;
          c = mix(c, vec3(0.007, 0.024, 0.062), smoothstep(40.0, 110.0, far));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    water.rotation.x = -Math.PI / 2;
    water.position.z = -45;
    scene.add(water);

    // --- floes
    const iceMat = toon('#c4d8ee', /* glsl */ `
      float up = smoothstep(0.55, 0.8, N.y);
      vec3 snow = texture2D(ice, W.xz * 0.16 + vec2(shift * 0.16, 0.0)).rgb;
      c = mix(vec3(0.12, 0.32, 0.56), mix(vec3(0.55), snow, has), up);
      c *= 0.86 + 0.28 * noise(P.xz * 9.0 + P.y * 31.0);
      // light inside the ice shows where it is thin, at the water's edge
      float edge = exp(-abs(W.y - 0.02) * 7.0) * (1.0 - up);
      lit += vec3(0.0, 0.42, 0.62) * edge * 0.5 + vec3(0.0, 0.05, 0.12) * (1.0 - up);
      gloss = 0.35 * (1.0 - up);`, { ice: this.ice, has: this.has, shift: { value: 0 } });
    this.iceShift = iceMat.uniforms.shift;
    const rnd = dice(20261);
    for (let kind = 0; kind < 5; kind++) {
      const list = [];
      for (let i = 0; i < 16; i++) {
        // many small ones far away, a few large ones close; the ship's own way and the middle stay clear
        const near = rnd();
        const z = near < 0.3 ? 6 + rnd() * 12 : near < 0.55 ? -3 + rnd() * 8 : -16 - rnd() * 45;
        list.push({ x: (rnd() - 0.5) * WIDE * (z < -15 ? 1.7 : 1), z, s: z < -15 ? 2 + rnd() * 5 : 1.1 + rnd() * 2.3, r: rnd() * 7, tall: 0.8 + rnd() * 1.3 });
      }
      const mesh = new T.InstancedMesh(floe(rnd), iceMat, list.length);
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.floes.push({ mesh, list });
    }

    // --- the ship, seen from ahead of her beam
    this.ship.group.position.set(0.6, 0, -21);
    this.ship.group.rotation.y = -0.3;
    scene.add(this.ship.group);

    // --- where the bow breaks the ice
    const shard = new T.TetrahedronGeometry(0.5);
    shard.scale(0.7, 1.7, 0.5);
    this.shards = new T.InstancedMesh(shard, iceMat, 46);
    this.shards.frustumCulled = false;
    scene.add(this.shards);
    for (let i = 0; i < 46; i++) this.bits.push({ a: rnd(), b: rnd(), c: rnd() });
    const drops = new T.BufferGeometry();
    const seeds = new Float32Array(420 * 3).map(() => rnd());
    drops.setAttribute('position', new T.BufferAttribute(seeds, 3));
    this.spray = new T.Points(drops, new T.ShaderMaterial({
      uniforms: { time: this.time, size: { value: 5 } },
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float time, size; varying float vA;
        void main() {
          float life = fract(position.z + time * (0.35 + 0.4 * position.x));
          float side = position.y - 0.5;
          vec3 p = vec3(16.4 - 9.0 * pow(position.x, 1.5) - life * 3.2, 0.0, -15.2 + side * 5.0 + (1.0 - position.x) * 1.4);
          p.y = (1.3 + 3.2 * position.y * position.x) * 4.0 * life * (1.0 - life);
          vA = (1.0 - life) * 0.85;
          vec4 q = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * q;
          gl_PointSize = size * (0.5 + position.x) * 26.0 / -q.z;
        }`,
      fragmentShader: `varying float vA; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.62, 0.8, 0.98), vA * smoothstep(0.5, 0.2, r));
        #include <colorspace_fragment>
      }`,
    }));
    this.spray.frustumCulled = false;
    scene.add(this.spray);

    // --- snow on the wind, from far away to close before the eye
    const flakes = new T.BufferGeometry();
    flakes.setAttribute('position', new T.BufferAttribute(new Float32Array(340 * 3).map(() => rnd()), 3));
    this.snow = new T.Points(flakes, new T.ShaderMaterial({
      uniforms: { time: this.time, size: this.spray.material.uniforms.size },
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float time, size; varying float vA;
        void main() {
          float near = position.z * position.z;
          float deep = mix(34.0, 4.0, near), wide = deep * 0.9;
          vec2 at = vec2(fract(position.x - time * (0.16 + 0.2 * near)), fract(position.y - time * (0.05 + 0.07 * position.x)));
          at.y += 0.02 * sin(time * 1.7 + position.x * 40.0);
          vec4 q = vec4((at.x - 0.5) * wide, (at.y - 0.5) * deep * 0.7, -deep, 1.0);
          gl_Position = projectionMatrix * q;
          gl_PointSize = size * (0.35 + 1.5 * near * near + 0.4 * position.y);
          vA = mix(0.75, 0.32, near);
        }`,
      fragmentShader: `varying float vA; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.55, 0.76, 0.96), vA * smoothstep(0.5, 0.1, r));
        #include <colorspace_fragment>
      }`,
    }));
    this.snow.frustumCulled = false;
    this.snow.visible = !calm;
    scene.add(this.snow);
  }
  private readonly iceShift: T.IUniform;

  /** the pictures: the far sky and the floes' snow; without them the drawn ones stay */
  async load(base: string) {
    const get = async (name: string) => {
      const map = await new T.TextureLoader().loadAsync(`${base}${name}.webp`);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      return map;
    };
    const [far, ice] = await Promise.all([get('aurora-far'), get('aurora-ice')]);
    ice.wrapS = ice.wrapT = T.RepeatWrapping;
    this.far.value = far;
    this.ice.value = ice;
    this.has.value = 1;
  }

  update(now: number, height: number) {
    const t = now / 1000;
    this.time.value = t;
    const run = this.calm ? 0 : t * SPEED;
    this.iceShift.value = run % 100;
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), s = new T.Vector3();
    for (const { mesh, list } of this.floes) {
      list.forEach((f, i) => {
        const wide = f.z < -15 ? WIDE * 1.7 : WIDE;
        const x = ((((f.x - run + wide / 2) % wide) + wide) % wide) - wide / 2;
        const sway = this.calm ? 0 : Math.sin(t * 0.8 + f.r * 3);
        e.set(0.025 * sway, f.r, 0.03 * Math.sin(t * 0.6 + f.r));
        mesh.setMatrixAt(i, m.compose(p.set(x, 0.04 * sway, f.z), q.setFromEuler(e), s.set(f.s, f.s * 0.55 * f.tall, f.s)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.bits.forEach(({ a, b, c }, i) => {
      const life = this.calm ? c : (c + t * (0.22 + 0.2 * b)) % 1;
      const out = a * a;
      const x = 16.6 - out * 9 - life * 4.5, z = -15 + (1 - a) * 1.2 + b * 2.4 * (0.4 + out);
      const up = (0.5 + 2.4 * (1 - out) * b) * 4 * life * (1 - life) - 0.25;
      e.set(a * 7 + life * 5 * (b - 0.5), b * 9, c * 8 + life * 4 * (a - 0.5));
      const size = (0.5 + 1.3 * b) * (0.5 + Math.min(1, 5 * (1 - life)) * 0.5);
      this.shards.setMatrixAt(i, m.compose(p.set(x, up, z), q.setFromEuler(e), s.setScalar(size)));
    });
    this.shards.instanceMatrix.needsUpdate = true;
    this.ship.update(t, this.calm);
    this.spray.material.uniforms.size.value = height / 110;
    const k = this.calm ? 0 : 1;
    this.camera.position.set(0.7 * k * Math.sin(t * 0.13), 5.4 + 0.18 * k * Math.sin(t * 0.5), 31 + 0.8 * k * Math.sin(t * 0.09));
    this.camera.lookAt(0.6, 1.6, 0);
    this.camera.updateMatrixWorld();
  }
}
