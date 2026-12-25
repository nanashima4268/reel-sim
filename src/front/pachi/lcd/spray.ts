import * as T from 'three';
import { dice } from '../ice.ts';
import { Air } from './stages.ts';

/** four splashes, a puff of smoke, a drop and a flake, drawn once: how much light each point takes in red, how thick it is in alpha */
function shapes() {
  const N = 1024, H = N / 2, Q = N / 4;
  const c = Object.assign(document.createElement('canvas'), { width: N, height: H });
  const g = c.getContext('2d')!;
  const rnd = dice(911);
  const tone = (k: number, a: number) => `rgba(${Math.round(255 * k)},0,0,${a})`;
  const blob = (x: number, y: number, r: number, k: number, a: number) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, tone(k, a)), f.addColorStop(0.5, tone(k, a * 0.7)), f.addColorStop(1, tone(k, 0));
    g.fillStyle = f, g.beginPath(), g.arc(x, y, r, 0, 7), g.fill();
  };
  /** a sheet of water torn to a point: `bow` bends it, `w` its width at the foot */
  const tongue = (x: number, y: number, a: number, l: number, w: number, bow: number, k: number, al: number) => {
    const at = (t: number) => { const b = a + bow * t; return [x + Math.cos(b) * l * t, y + Math.sin(b) * l * t + 26 * t * t * Math.abs(Math.cos(a)), b]; };
    const [left, right]: [number, number][][] = [[], []];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, [u, v, b] = at(t), h = w * (1 - t) ** 0.75 * (0.75 + 0.5 * rnd()) * 0.5;
      left.push([u - Math.sin(b) * h, v + Math.cos(b) * h]), right.unshift([u + Math.sin(b) * h, v - Math.cos(b) * h]);
    }
    const [tx, ty] = at(1);
    const f = g.createLinearGradient(x, y, tx, ty);
    f.addColorStop(0, tone(k * 0.35, al * 0.75)), f.addColorStop(0.45, tone(k * 0.75, al)), f.addColorStop(1, tone(Math.min(1, k * 1.25), al));
    g.fillStyle = f, g.beginPath();
    [...left, ...right].forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v)));
    g.closePath(), g.fill();
    // a lit edge on one side
    g.strokeStyle = tone(1, al), g.lineWidth = 1.3, g.beginPath(), left.slice(2).forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v))), g.stroke();
    return [tx, ty] as const;
  };
  for (let i = 0; i < 4; i++) {
    const [cx, base] = [Q * (i + 0.5), Q - 16];
    g.save(), g.beginPath(), g.rect(Q * i + 2, 2, Q - 4, Q - 4), g.clip();
    for (let k = 0; k < 9; k++) blob(cx + (rnd() - 0.5) * 130, base - rnd() * 70, 26 + rnd() * 34, 0.55, 0.22);
    for (let k = 0; k < 30; k++) {
      const u = rnd() * 2 - 1, a = -Math.PI / 2 + u * 1.05, l = (70 + rnd() * 130) * (1 - 0.35 * Math.abs(u)) * (k < 14 ? 1 : 0.62);
      const [tx, ty] = tongue(cx + u * 34, base, a, l, 9 + rnd() * 20, (rnd() - 0.5) * 0.7 + u * 0.3, 0.55 + 0.45 * rnd(), k < 14 ? 0.72 : 0.92);
      // it breaks into drops where it ends
      for (let n = 0; n < 6; n++) {
        const d = 4 + rnd() * 34, b = a + (rnd() - 0.5) * 0.9, r = 0.7 + rnd() ** 4 * 2.8;
        g.save(), g.translate(tx + Math.cos(b) * d, ty + Math.sin(b) * d + d * 0.25), g.rotate(b);
        g.fillStyle = tone(0.75 + 0.25 * rnd(), 0.95), g.beginPath(), g.ellipse(0, 0, r * (1.4 + rnd() * 1.8), r, 0, 0, 7), g.fill(), g.restore();
      }
    }
    for (let k = 0; k < 16; k++) blob(cx + (rnd() - 0.5) * 150, base - rnd() * 22, 10 + rnd() * 18, 0.95, 0.5);
    g.restore();
  }
  for (let k = 0; k < 60; k++) blob(Q * 0.5 + (rnd() - 0.5) * 120, Q * 1.5 + (rnd() - 0.5) * 120, 20 + rnd() * 42, 0.4 + 0.6 * rnd(), 0.13);
  blob(Q * 1.5, Q * 1.5, 80, 1, 1);
  blob(Q * 2.5, Q * 1.5, 112, 1, 0.9);
  const t = new T.CanvasTexture(c);
  t.premultiplyAlpha = false;
  t.anisotropy = 2;
  return t;
}

/** Everything small that flies: water thrown up by the bow, drops, smoke, snow from far away to close before the eye. One drawing, moved by the time alone. */
export function flying(air: Air, live: { value: number }) {
  const N = { splash: 120, drops: 210, smoke: 16, snow: 420 };
  const total = N.splash + N.drops + N.smoke + N.snow;
  const rnd = dice(31337);
  const seed = new Float32Array(total * 4), kind = new Float32Array(total);
  let i = 0;
  // the furthest first
  for (const [k, n] of [[2, N.smoke], [0, N.splash], [1, N.drops], [3, N.snow]] as const) for (let j = 0; j < n; j++, i++) {
    kind[i] = k;
    seed.set([rnd(), rnd(), rnd(), k === 3 ? j / n : rnd()], i * 4);
  }
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4));
  g.setAttribute('sort', new T.InstancedBufferAttribute(kind, 1));
  g.instanceCount = total;
  const vertex = /* glsl */ `
    void main() {
      vec4 q; vec2 size = vec2(1.0), corner = position.xy; float turn = 0.0; vec2 cell;
      vTone = vec3(1.0); vShade = vec3(0.0); vCut = -1.0;
      float sideZ = sign(cameraPosition.z);
      if (sort < 0.5) {
        // sheets thrown up along the bow, densest at the stem
        float life = fract(seed.z + time * (0.55 + 0.35 * seed.y) * live);
        float s = pow(seed.x, 1.7);
        float z = (0.25 + 2.7 * pow(s, 0.65)) * (seed.w < 0.72 ? sideZ : -sideZ);
        float out1 = life * (1.0 + 1.6 * seed.y);
        vec3 p = vec3(17.4 - s * 14.0 - life * 2.0, 0.15 + (1.7 + 2.6 * seed.y * (1.0 - s * 0.6)) * 3.0 * life * (1.0 - life), z + sign(z) * out1);
        q = viewMatrix * vec4(p, 1.0);
        size = vec2(0.8 + 1.3 * life) * (1.65 - 0.9 * s) * (0.75 + 0.6 * seed.w);
        cell = vec2(floor(seed.w * 3.99), 1.0);
        corner.y += 0.5;
        if (seed.y > 0.5) corner.x *= -1.0;
        turn = (seed.x - 0.5) * 0.5 + (life - 0.3) * 0.5 * -sideZ;
        vA = smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.70, life); vCut = 0.75 * life * life;
        vTone = sky * 0.24 + mix(vec3(dot(key, vec3(0.3333))), key, 0.45) * 1.05; vShade = sky * 0.16 + shallow * 0.42;
      } else if (sort < 1.5) {
        float life = fract(seed.z + time * (0.5 + 0.5 * seed.y) * live);
        float s = pow(seed.x, 2.0), z = (0.25 + 2.7 * pow(s, 0.65)) * (seed.w < 0.75 ? sideZ : -sideZ);
        vec3 v = vec3(-1.5 + 3.4 * (seed.w - 0.3), 4.6 + 6.5 * seed.y * (1.0 - 0.6 * s), sign(z) * (1.0 + 3.2 * fract(seed.w * 7.0)));
        float at = life * 1.35;
        vec3 p = vec3(17.4 - s * 12.0, 0.2, z) + v * at - vec3(1.0, 7.8, 0.0) * at * at * 0.62;
        q = viewMatrix * vec4(p, 1.0);
        vec3 w = mat3(viewMatrix) * (v - vec3(1.0, 9.6, 0.0) * at);
        size = vec2(0.055 + 0.075 * seed.y) * vec2(1.0, 1.0 + length(w.xy) * 0.16);
        turn = atan(-w.x, w.y);
        cell = vec2(1.0, 0.0);
        vA = (1.0 - life) * step(0.0, p.y);
        vTone = key * 0.9 + sky * 0.2;
      } else if (sort < 2.5) {
        float life = fract(seed.z + time * 0.085 * live);
        vec3 p = vec3(-7.0 - life * (9.0 + 8.0 * wind), 7.4 + life * 3.6 - life * life * wind * 1.0, (seed.y - 0.5) * (0.4 + 3.0 * life));
        q = viewMatrix * vec4(p, 1.0);
        size = vec2(0.5 + 3.4 * life);
        turn = seed.x * 6.0 + life * 1.5;
        cell = vec2(0.0, 0.0);
        vA = smoothstep(0.0, 0.05, life) * pow(1.0 - life, 1.6) * 0.42;
        vTone = mix(vec3(0.9, 0.5, 0.25), sky * 0.55 + cloud * 0.25, smoothstep(0.0, 0.12, life));
      } else {
        float near = seed.z * seed.z * seed.z;
        float deep1 = mix(60.0, 3.2, sqrt(seed.z)), wide = deep1 * 1.0;
        float pace = (0.05 + 0.055 * wind) * (0.7 + 0.6 * seed.x);
        vec2 at = vec2(fract(seed.x * 7.3 - time * pace * live * (1.0 + near)), fract(seed.y - time * (0.045 + 0.05 * seed.x) * live * (1.0 + near)));
        at.x += 0.015 * sin(time * (1.0 + seed.y) + seed.x * 40.0) * live;
        q = vec4((at.x - 0.5) * wide, (at.y - 0.5) * wide * 0.74, -deep1, 1.0);
        float big = 0.040 + 0.055 * seed.y;
        // wind draws the flakes out into streaks
        vec2 w = vec2(-pace * 1.0, -(0.045 + 0.05 * seed.x) * 0.74);
        turn = atan(-w.x, w.y);
        size = vec2(big) * (1.0 + 0.5 * near) * vec2(1.0, 1.0 + max(0.0, wind - 0.6) * 2.2);
        cell = vec2(2.0, 0.0);
        vA = live * step(seed.w, snow) * mix(0.85, 0.16, near) * (1.0 - 0.6 * near * step(1.0, wind)) * smoothstep(0.0, 0.05, at.x) * smoothstep(1.0, 0.95, at.x);
        vTone = mix(sky * 0.5 + key * 0.62, vec3(1.0), 0.25);
      }
      float s1 = sin(turn), c1 = cos(turn);
      corner *= size;
      q.xy += vec2(c1 * corner.x - s1 * corner.y, s1 * corner.x + c1 * corner.y);
      gl_Position = projectionMatrix * q;
      vUv = (cell + position.xy * 0.49 + 0.5) * vec2(0.25, 0.5);
      if (vA <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`;
  const m = new T.Mesh(g, new T.ShaderMaterial({
    uniforms: { ...air.u, live, map: { value: shapes() } },
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 seed; attribute float sort; varying vec2 vUv; varying float vA, vCut; varying vec3 vTone, vShade; uniform float live; ${Air.head(vertex)}\n${vertex}`,
    fragmentShader: 'varying vec2 vUv; varying float vA, vCut; varying vec3 vTone, vShade; uniform sampler2D map; void main() { vec4 q = texture2D(map, vUv); float a = q.a; vec3 c = vTone; if (vCut >= 0.0) { c = mix(vShade, vTone, smoothstep(0.15, 1.0, q.r)); a *= smoothstep(vCut - 0.05, vCut + 0.35, a); } gl_FragColor = vec4(c, a * vA);\n#include <colorspace_fragment>\n}',
  }));
  m.frustumCulled = false;
  m.renderOrder = 30;
  return m;
}
