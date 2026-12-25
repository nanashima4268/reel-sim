import * as T from 'three';
import { dice } from '../ice.ts';
import { Air } from './stages.ts';

/** four splashes, a puff of smoke, a drop, a flake and a crystal of snow, drawn once: white, how thick in alpha */
function shapes() {
  const N = 512, H = N / 2, Q = N / 4;
  const c = Object.assign(document.createElement('canvas'), { width: N, height: H });
  const g = c.getContext('2d')!;
  const rnd = dice(909);
  const blob = (x: number, y: number, r: number, a: number) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgba(255,255,255,${a})`);
    f.addColorStop(0.55, `rgba(255,255,255,${a * 0.75})`);
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.beginPath(), g.arc(x, y, r, 0, 7), g.fill();
  };
  for (let i = 0; i < 4; i++) {
    const [cx, base] = [Q * (i + 0.5), Q - 12];
    g.save();
    g.beginPath(), g.rect(Q * i + 2, 2, Q - 4, Q - 4), g.clip();
    // tongues of water thrown up, breaking into drops
    for (let k = 0; k < 13; k++) {
      const a = -Math.PI / 2 + (rnd() - 0.5) * 2.0, l = 26 + rnd() * 68;
      for (let u = 0; u < 1; u += 0.07) blob(cx + Math.cos(a) * l * u + (rnd() - 0.5) * 7, base + Math.sin(a) * l * u + u * u * 20 * rnd(), (1 - u) * 11 + 1.4, 0.42 * (1 - u * 0.5));
      for (let u = 0; u < 5; u++) blob(cx + Math.cos(a + (rnd() - 0.5) * 0.3) * l * (0.9 + rnd() * 0.5), base + Math.sin(a) * l * (0.8 + rnd() * 0.45), 1 + rnd() * 2.4, 0.95);
    }
    for (let k = 0; k < 10; k++) blob(cx + (rnd() - 0.5) * 70, base - rnd() * 14, 8 + rnd() * 12, 0.4);
    g.restore();
  }
  for (let k = 0; k < 26; k++) blob(Q * 0.5 + (rnd() - 0.5) * 58, Q * 1.5 + (rnd() - 0.5) * 58, 12 + rnd() * 20, 0.16);
  blob(Q * 1.5, Q * 1.5, 40, 1);
  blob(Q * 2.5, Q * 1.5, 56, 0.9);
  g.translate(Q * 3.5, Q * 1.5);
  g.strokeStyle = 'rgba(255,255,255,.95)';
  g.lineCap = 'round';
  for (let k = 0; k < 6; k++) {
    g.rotate(Math.PI / 3);
    g.lineWidth = 5;
    g.beginPath(), g.moveTo(0, 0), g.lineTo(0, 52);
    for (const [y, l] of [[18, 10], [30, 14], [42, 9]]) g.moveTo(-l, y + l * 0.6), g.lineTo(0, y), g.lineTo(l, y + l * 0.6);
    g.stroke();
  }
  return new T.CanvasTexture(c);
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
        vA = smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.75, life); vCut = 0.10 + 0.75 * life;
        vTone = sky * 0.30 + key * 0.72; vShade = sky * 0.62 + shallow * 0.40 + key * 0.10;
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
        cell = vec2(fract(seed.x * 13.0) > 0.86 && wind < 1.0 ? 3.0 : 2.0, 0.0);
        if (cell.x > 2.5) { turn = time * (seed.x - 0.5) * 1.2 * live + seed.y * 6.0; size = vec2(big * 1.3); }
        vA = live * step(seed.w, snow) * mix(0.85, 0.42, near) * smoothstep(0.0, 0.05, at.x) * smoothstep(1.0, 0.95, at.x);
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
    fragmentShader: 'varying vec2 vUv; varying float vA, vCut; varying vec3 vTone, vShade; uniform sampler2D map; void main() { float a = texture2D(map, vUv).a; vec3 c = vTone; if (vCut >= 0.0) { c = mix(vShade, vTone, smoothstep(vCut + 0.10, vCut + 0.30, a)); a = smoothstep(vCut, vCut + 0.12, a) * 0.95; } gl_FragColor = vec4(c, a * vA);\n#include <colorspace_fragment>\n}',
  }));
  m.frustumCulled = false;
  m.renderOrder = 30;
  return m;
}
