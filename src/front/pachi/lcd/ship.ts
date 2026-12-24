import * as T from 'three';
import { NOISE, toon } from './toon.ts';

/**
 * The ship (decision 0036): navy plates and rivets, a thin orange band at the waterline, a polished wedge for a bow, one
 * unbroken row of windows round a low bridge, and on its roof a single huge searchlight. No flag, no number.
 * Along x, bow at +x; the waterline is y = 0.
 */
const LENGTH = 34;
/** half width and height of the deck at `s`, 0 at the stern, 1 at the bow */
const beam = (s: number) => 3.1 * Math.sqrt(Math.max(0, 1 - Math.max(0, (s - 0.62) / 0.38) ** 2.1)) * (0.82 + 0.18 * Math.min(1, s * 5));
const deck = (s: number) => 2.5 + 0.5 * (1 - s) ** 3 + 2.7 * Math.max(0, (s - 0.35) / 0.65) ** 1.7;

function hull() {
  const along = 60, up = 10;
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  for (const side of [1, -1]) {
    const from = at.length / 3;
    for (let i = 0; i <= along; i++) for (let k = 0; k <= up; k++) {
      const s = i / along, v = k / up;
      const h = deck(s);
      // the stem leans forward: the higher, the further out
      const x = -LENGTH / 2 + s * LENGTH + Math.max(0, s - 0.7) * 12 * (v - 0.25);
      const flare = 0.74 + 0.26 * v ** 0.8;
      at.push(x, -0.8 + v * (h + 0.8), side * beam(s) * flare);
      uv.push(s * LENGTH, v * (h + 0.8) - 0.8);
    }
    for (let i = 0; i < along; i++) for (let k = 0; k < up; k++) {
      const a = from + i * (up + 1) + k, b = a + up + 1;
      if (side > 0) index.push(a, b, a + 1, b, b + 1, a + 1);
      else index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class Ship {
  readonly group = new T.Group();
  private readonly time = { value: 0 };

  constructor() {
    const g = this.group;
    const plates = toon('#1d3355', /* glsl */ `
      // plates of uneven length, laid like bricks, a rivet every 0.3
      float row = floor((vUv.y + 0.8) / 0.92);
      float shift = hash(vec2(row, 3.0)) * 3.0;
      vec2 cell = vec2((vUv.x + shift) / 3.1, (vUv.y + 0.8) / 0.92);
      vec2 f = fract(cell);
      vec2 mm = vec2(min(f.x, 1.0 - f.x) * 3.1, min(f.y, 1.0 - f.y) * 0.92);
      float w = fwidth(vUv.y);
      float seam = 1.0 - smoothstep(0.015, 0.03 + w, min(mm.x, mm.y));
      c *= 0.82 + 0.36 * hash(floor(cell) + 7.0);
      c *= 0.9 + 0.2 * noise(vUv * vec2(0.7, 5.0));
      vec2 r = vec2(fract(vUv.x / 0.3) - 0.5, 0.0) * 0.3;
      float rivet = 1.0 - smoothstep(0.03, 0.05 + w, length(vec2(r.x, mm.y - 0.1)));
      c = mix(c, c * 0.35, seam);
      c += vec3(0.16, 0.2, 0.28) * rivet * (1.0 - smoothstep(0.05, 0.12, w));
      // the polished wedge
      float s = vUv.x / ${LENGTH.toFixed(1)};
      float edge = 0.86 + 0.03 * (vUv.y / 5.0);
      float bow = smoothstep(edge, edge + 0.004, s);
      float brush = 0.85 + 0.3 * noise(vec2(P.y * 9.0, P.x * 0.6));
      c = mix(c, mix(vec3(0.05, 0.09, 0.17), vec3(0.5, 0.6, 0.74), smoothstep(0.0, 0.5, fract(vUv.y * 0.34 - vUv.x * 0.22)) * smoothstep(0.3, 4.5, vUv.y)) * brush, bow);
      gloss = 0.25 * (1.0 - bow);
      float band = step(0.42, vUv.y) * step(vUv.y, 0.62) * (1.0 - bow);
      c = mix(c, vec3(0.9, 0.24, 0.04), band);
      lit += vec3(0.55, 0.13, 0.01) * band;
      // light from the bridge runs down the plates
      lit += vec3(0.5, 0.2, 0.05) * 0.35 * exp(-abs(P.x - 2.0) * 0.28) * smoothstep(1.0, 4.0, vUv.y) * (1.0 - bow);
    `, {}, { side: T.DoubleSide });
    g.add(new T.Mesh(hull(), plates));
    // the deck, a little under the rail
    const top = new T.BufferGeometry();
    const at: number[] = [], idx: number[] = [];
    for (let i = 0; i <= 40; i++) {
      const s = i / 40, x = -LENGTH / 2 + s * LENGTH + Math.max(0, s - 0.7) * 9;
      for (const side of [1, -1]) at.push(x, deck(s) - 0.25, side * beam(s) * 0.98);
      if (i < 40) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    top.setAttribute('position', new T.Float32BufferAttribute(at, 3));
    top.setAttribute('uv', new T.Float32BufferAttribute(new Array((at.length / 3) * 2).fill(0), 2));
    top.setIndex(idx);
    top.computeVertexNormals();
    const dark = toon('#16263f');
    g.add(new T.Mesh(top, dark));

    const steel = toon('#22395c', /* glsl */ `
      float w = fwidth(P.y);
      c *= 0.88 + 0.24 * hash(floor(vec2(atan(P.z, P.x) * 5.0, P.y * 1.4)));
      float r = 1.0 - smoothstep(0.03, 0.05 + w, length(vec2((fract(atan(P.z, P.x) * 12.0) - 0.5) * 0.2, fract(P.y * 1.4) * 0.7 - 0.1)));
      c += vec3(0.12, 0.16, 0.22) * r;
      gloss = 0.3;`);
    const round = (rx: number, y0: number, y1: number, rz: number, x: number, mat: T.Material, taper = 1) => {
      const m = new T.Mesh(new T.CylinderGeometry(taper, 1, y1 - y0, 40, 1), mat);
      m.scale.set(rx, 1, rz);
      m.position.set(x, (y0 + y1) / 2, 0);
      g.add(m);
      return m;
    };
    round(7.6, 2.1, 3.5, 2.6, 0, steel);
    round(5.6, 3.5, 4.1, 2.35, 1.2, steel);
    const windows = toon('#0c1524', /* glsl */ `
      float a = atan(P.z, P.x) * 5.4;
      float bar = smoothstep(0.42, 0.46, abs(fract(a) - 0.5));
      float in1 = step(abs(P.y), 0.4) * (1.0 - bar);
      float room = hash(vec2(floor(a), 2.0));
      vec3 warm = mix(vec3(0.95, 0.42, 0.08), vec3(1.0, 0.74, 0.3), 0.5 + 0.5 * P.y / 0.42 + 0.25 * (room - 0.5));
      // a shelf of instruments and someone at the far window
      warm *= 0.72 + 0.28 * step(-0.2 + 0.12 * room, P.y);
      lit += warm * in1 * (0.95 + 0.15 * room);
      c = mix(c, vec3(0.0), in1);`);
    round(5.3, 4.1, 5.15, 2.2, 1.3, windows);
    round(5.7, 5.15, 5.42, 2.5, 1.3, steel);
    round(4.6, 5.42, 5.8, 2.0, 1.3, steel, 0.9);
    // the rail along the deck
    const posts = new T.InstancedMesh(new T.CylinderGeometry(0.035, 0.035, 0.8, 5), dark, 60);
    const m = new T.Matrix4();
    for (let i = 0; i < 60; i++) {
      const s = 0.03 + (Math.floor(i / 2) / 30) * 0.8;
      posts.setMatrixAt(i, m.makeTranslation(-LENGTH / 2 + s * LENGTH + Math.max(0, s - 0.7) * 9, deck(s) + 0.3, (i % 2 ? 1 : -1) * beam(s) * 0.96));
    }
    g.add(posts);
    for (const x of [-13, -10.5, -8.4]) {
      const vent = new T.Mesh(new T.CylinderGeometry(0.34, 0.4, 1.5, 14), steel);
      vent.position.set(x, 3.2, 0.7);
      g.add(vent);
    }
    // --- the searchlight: a riveted drum, ribs, the glass
    const light = new T.Group();
    light.position.set(1.6, 7.15, 0);
    light.rotation.y = -0.32;
    const lay = (geo: T.BufferGeometry, mat: T.Material, x = 0) => {
      geo.rotateZ(-Math.PI / 2);
      const k = new T.Mesh(geo, mat);
      k.position.x = x;
      light.add(k);
    };
    const drum = toon('#2a3f60', /* glsl */ `
      float a = atan(P.z, P.y);
      c *= 0.7 + 0.5 * step(0.12, fract(P.x * 1.7));
      gloss = 0.8;
      c += vec3(0.14, 0.18, 0.24) * (1.0 - smoothstep(0.04, 0.08, length(vec2((fract(a * 5.0) - 0.5) * 0.3, P.x - 0.6))));`);
    lay(new T.CylinderGeometry(1.38, 1.12, 2.0, 36), drum, -0.5);
    lay(new T.CylinderGeometry(1.56, 1.56, 0.34, 36), drum, 0.55);
    lay(new T.CylinderGeometry(1.05, 0.62, 0.7, 28), drum, -1.8);
    const glass = new T.ShaderMaterial({
      uniforms: { time: this.time },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 vP;
        void main() {
          float r = length(vP.yz) / 1.32;
          float grid = max(smoothstep(0.44, 0.49, abs(fract(vP.y * 1.5) - 0.5)), smoothstep(0.44, 0.49, abs(fract(vP.z * 1.5) - 0.5)));
          vec3 c = mix(vec3(1.0, 0.9, 0.55), vec3(1.0, 0.45, 0.05), smoothstep(0.1, 1.0, r));
          gl_FragColor = vec4(c * (1.0 - 0.3 * grid), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const dome = new T.SphereGeometry(2.4, 32, 8, 0, Math.PI * 2, 0, Math.asin(1.36 / 2.4));
    dome.rotateZ(-Math.PI / 2);
    dome.translate(0.75 - 2.4 * Math.cos(Math.asin(1.36 / 2.4)), 0, 0);
    light.add(new T.Mesh(dome, glass));
    for (const z of [-1.1, 1.1]) {
      const arm = new T.Mesh(new T.BoxGeometry(0.5, 1.7, 0.2), dark);
      arm.position.set(-0.4, -0.9, z * 1.25);
      light.add(arm);
    }
    // the beam: a cone that thins out along its way
    const beamGeo = new T.CylinderGeometry(7.2, 1.3, 34, 40, 1, true);
    beamGeo.rotateZ(-Math.PI / 2);
    beamGeo.translate(17.6, 0, 0);
    const beamMat = new T.ShaderMaterial({
      uniforms: { time: this.time },
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.FrontSide,
      vertexShader: 'varying vec3 vP, vN, vV; void main() { vP = position; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: /* glsl */ `
        varying vec3 vP, vN, vV; uniform float time;
        ${NOISE}
        void main() {
          float side = pow(abs(dot(normalize(vN), normalize(vV))), 1.8);
          float far = exp(-vP.x * 0.085);
          float mist = 0.7 + 0.5 * noise(vec2(vP.x * 0.3 - time * 0.5, vP.y * 0.5));
          gl_FragColor = vec4(vec3(1.0, 0.5, 0.12) * side * far * mist * 0.55, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const cone = new T.Mesh(beamGeo, beamMat);
    cone.renderOrder = 20;
    light.add(cone);
    const halo = new T.Mesh(new T.PlaneGeometry(9, 9), new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy; p.z += 1.6; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec2 vUv; void main() { float r = length(vUv); gl_FragColor = vec4(vec3(1.0, 0.5, 0.14) * (0.5 * pow(max(0.0, 1.0 - r), 2.6)), 1.0);
        #include <colorspace_fragment>
      }`,
    }));
    halo.position.x = 0.8;
    halo.renderOrder = 21;
    light.add(halo);
    g.add(light);
    this.light = light;
  }
  private readonly light: T.Group;

  update(t: number, calm: boolean) {
    this.time.value = t;
    const k = calm ? 0 : 1;
    // she heaves slowly, and the light searches the sea ahead
    this.group.rotation.z = 0.012 * k * Math.sin(t * 0.9);
    this.group.rotation.x = 0.014 * k * Math.sin(t * 0.63 + 1);
    this.group.position.y = 0.1 * k * Math.sin(t * 0.8 + 0.5);
    this.light.rotation.y = -0.2 + 0.2 * k * Math.sin(t * 0.21);
    this.light.rotation.z = 0.015 + 0.03 * k * Math.sin(t * 0.17 + 2);
  }
}
