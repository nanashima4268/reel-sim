/**
 * The festival scenes of machine #3's LCD (docs/specs/presentation-m3.md): the street of night stalls, walked along slowly, and
 * the stage with its dancers. The street is in metres, the eye 1.5 m over the ground; the stage has the screen at z = 0.
 */
import * as THREE from 'three';
import { EYE, H, Lanterns, Leaves, Sparks, W, glow, load, sheet, type FoxScene, type Glow, type World } from './fox-bits.ts';

const NIGHT = '#2a1040';
/** the light all solid parts of the street share: what is painted, lit warm by `lit`, lost in the violet of the distance */
const BUILT_V = `attribute float lit; attribute vec4 paint; varying vec2 vUv; varying float vLit, d; varying vec4 vPaint;
void main(){ vUv=uv; vLit=lit; vPaint=paint; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); d=-p.z; gl_Position=projectionMatrix*p; }`;
const BUILT_F = `uniform sampler2D map; uniform vec3 fog; varying vec2 vUv; varying float vLit, d; varying vec4 vPaint;
void main(){ vec4 c=texture2D(map,vUv); c=mix(c,vec4(vPaint.rgb,1.),vPaint.a); if(c.a<.5) discard;
  vec3 l=c.rgb*(vec3(.26,.2,.46)+vec3(1.25,.92,.62)*vLit);
  gl_FragColor=vec4(mix(l,fog,.86*smoothstep(7.,24.,d)),1.);
  #include <colorspace_fragment>
}`;

/** cells of fox-fair.webp (1024 x 1024), px from the top left */
const CELL = { clothA: [0, 0, 512, 256], clothB: [512, 0, 512, 256], goodsA: [0, 256, 512, 341], goodsB: [512, 256, 512, 341], awning: [0, 608, 832, 416] } as const;

type P3 = [number, number, number];
/** collects painted rectangles into one geometry */
class Builder {
  private p: number[] = [];
  private uv: number[] = [];
  private lit: number[] = [];
  private paint: number[] = [];

  /** corners: top left, top right, bottom left, bottom right as seen; `v` = the part of the cell from its top; `lit` top, bottom */
  picture(c: readonly number[], a: P3, b: P3, d: P3, e: P3, lit: [number, number], v: [number, number] = [0, 1]) {
    const x0 = (c[0] + 3) / 1024;
    const x1 = (c[0] + c[2] - 3) / 1024;
    const y = (k: number) => 1 - (c[1] + 3 + (c[3] - 6) * k) / 1024;
    this.push([a, b, d, e], [x0, y(v[0]), x1, y(v[0]), x0, y(v[1]), x1, y(v[1])], lit, [0, 0, 0, 0]);
  }

  plain(color: string, a: P3, b: P3, d: P3, e: P3, lit: [number, number]) {
    const c = new THREE.Color(color);
    this.push([a, b, d, e], [0, 0, 0, 0, 0, 0, 0, 0], lit, [c.r, c.g, c.b, 1]);
  }

  /** an upright post, `s` thick */
  post(color: string, x: number, z: number, y0: number, y1: number, s: number, lit: number) {
    const c: [number, number][] = [[-s, -s], [s, -s], [s, s], [-s, s]];
    c.forEach(([ax, az], i) => {
      const [bx, bz] = c[(i + 1) % 4];
      this.plain(color, [x + ax, y1, z + az], [x + bx, y1, z + bz], [x + ax, y0, z + az], [x + bx, y0, z + bz], [lit * (i === 1 ? 1 : 0.5), lit * (i === 1 ? 0.7 : 0.3)]);
    });
  }

  private push(q: P3[], uv: number[], [top, bottom]: [number, number], paint: number[]) {
    for (const i of [0, 2, 1, 1, 2, 3]) {
      this.p.push(...q[i]);
      this.uv.push(uv[i * 2], uv[i * 2 + 1]);
      this.lit.push(i < 2 ? top : bottom);
      this.paint.push(...paint);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    const set = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k));
    set('position', this.p, 3);
    set('uv', this.uv, 2);
    set('lit', this.lit, 1);
    set('paint', this.paint, 4);
    return g;
  }
}

/** one stall; its front looks along +x, at x = 0 */
function stall(b: boolean) {
  const s = new Builder();
  const w = 1.25;
  // the far side wall only: the near one would hide the goods from someone coming along the street
  const shelf = b ? CELL.goodsB : CELL.goodsA;
  s.picture([shelf[0], shelf[1], shelf[2] * 0.62, shelf[3]], [-0.95, 2.45, -w], [0.06, 2.45, -w], [-0.95, 0.9, -w], [0.06, 0.9, -w], [0.7, 0.9]);
  s.picture(shelf, [-0.95, 2.45, w], [-0.95, 2.45, -w], [-0.95, 0.85, w], [-0.95, 0.85, -w], [0.85, 1.05]);
  s.plain('#b0602a', [-0.95, 0.96, w], [-0.95, 0.96, -w], [0.04, 0.96, w], [0.04, 0.96, -w], [0.9, 0.7]);
  s.picture(b ? CELL.clothB : CELL.clothA, [0.04, 0.98, w], [0.04, 0.98, -w], [0.04, 0, w], [0.04, 0, -w], [0.75, 0.32]);
  for (const z of [-w, w]) s.plain('#5a1a16', [-0.95, 0.96, z], [0.04, 0.96, z], [-0.95, 0, z], [0.04, 0, z], [0.6, 0.3]);
  for (const z of [-w, w]) s.post('#7a2418', 0.1, z, 0, 2.62, 0.045, 0.7);
  // the awning: its cloth over the slope, its scalloped edge hanging down in front
  s.picture(CELL.awning, [-1.25, 3.02, w + 0.12], [-1.25, 3.02, -w - 0.12], [0.6, 2.42, w + 0.12], [0.6, 2.42, -w - 0.12], [0.2, 0.42], [0, 0.62]);
  s.picture(CELL.awning, [0.6, 2.42, w + 0.12], [0.6, 2.42, -w - 0.12], [0.62, 2.02, w + 0.12], [0.62, 2.02, -w - 0.12], [0.55, 0.85], [0.62, 1]);
  return s.build();
}

/** metres from one stall to the next */
const STEP = 3.1;
const SIDE = 1.75;
const HUNG = 1.55;

export class FairStreet implements World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(46, W / H, 0.1, 80);
  private stalls: THREE.InstancedMesh[] = [];
  private lanterns = new Lanterns(36, 6, 26, NIGHT);
  private leaves = new Leaves(26, { lo: [-2.4, 0, -9], hi: [2.4, 3.6, -1.2] }, 0.028);
  private sparks = new Sparks(60, { lo: [-2.2, 0.2, -10], hi: [2.2, 3.2, -1.5] }, 0.02, 0);
  private ground!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private gate!: Glow;
  private readonly calm: boolean;

  constructor(calm: boolean) {
    this.calm = calm;
  }

  async load(base: string) {
    const [atlas, sky, torii, path] = await Promise.all([load(`${base}fox-fair.webp`), load(`${base}fox-sky.webp`), load(`${base}fox-torii.webp`), load(`${base}fox-path.webp`, true)]);
    const s = this.scene;
    s.background = new THREE.Color(NIGHT);
    const far = sheet(sky, 60, 30, 0, '#d8c8ee');
    far.position.set(0, 9.4, -46);
    const gate = sheet(torii, 8.4, 8.4, 2, '#e0c4cc', '#0c0416');
    gate.position.set(0, 3.95, -25);
    this.gate = glow(0, 2.2, -24.8, 9, 3);
    this.gate.material.color.set('#7a2a10');
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(9, 34), new THREE.ShaderMaterial({
      uniforms: { map: { value: path }, fog: { value: new THREE.Color(NIGHT) }, walk: { value: 0 } },
      vertexShader: 'uniform float walk; varying vec2 vUv; varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vUv=vec2(w.x,walk-w.z)*.42; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform sampler2D map; uniform vec3 fog; uniform float walk; varying vec2 vUv; varying vec3 vW;
        void main(){ vec3 c=texture2D(map,vUv).rgb; float x=abs(vW.x);
        // light falls out of each stall onto the stones
        float open=.55+.45*cos((vW.z-walk)*${((2 * Math.PI) / STEP).toFixed(5)});
        float lamp=smoothstep(.1,1.7,x)*open+.22;
        c*=vec3(.42,.3,.7)+vec3(1.9,.78,.3)*lamp; c*=1.-.75*smoothstep(1.65,2.1,x);
        gl_FragColor=vec4(mix(c,fog,.9*smoothstep(6.,24.,-vW.z)),1.);
        #include <colorspace_fragment>
        }`,
    }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.z = -16;
    this.ground.renderOrder = 1;
    s.add(far, this.ground, gate, this.gate);
    const built = new THREE.ShaderMaterial({ vertexShader: BUILT_V, fragmentShader: BUILT_F, side: THREE.DoubleSide, uniforms: { map: { value: atlas }, fog: { value: new THREE.Color(NIGHT) } } });
    for (const b of [false, true]) {
      const m = new THREE.InstancedMesh(stall(b), built, 10);
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.stalls.push(m);
      s.add(m);
    }
    // the dark behind the stalls
    for (const x of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 2.5), new THREE.MeshBasicMaterial({ color: '#1a0a2c', side: THREE.DoubleSide }));
      m.position.set(x * 3.1, 1.25, -16);
      m.rotation.y = Math.PI / 2;
      m.renderOrder = 3;
      s.add(m);
    }
    const rope = new THREE.BoxGeometry(0.018, 0.018, 34);
    for (const x of [-1, 1]) {
      const m = new THREE.Mesh(rope, new THREE.MeshBasicMaterial({ color: '#12060e' }));
      m.position.set(x * 1.18, 3.02, -16);
      s.add(m);
    }
    s.add(this.lanterns.mesh, this.lanterns.halos, this.leaves.mesh, this.sparks.points);
  }

  update(now: number, v: FoxScene, height: number) {
    const t = now / 1000;
    const still = this.calm ? 0 : 1;
    // a stroll: 0.6 m/s, with the sway of the steps
    const walk = still * t * 0.6;
    const cam = this.camera;
    cam.position.set(still * 0.2 * Math.sin(t * 0.31) + v.shake[0] * 0.03, 1.5 + still * 0.018 * Math.sin(t * 3.6) + v.shake[1] * 0.03, 0);
    cam.lookAt(still * 0.5 * Math.sin(t * 0.23), 1.75, -10);
    const pair = STEP * 2;
    const m = new THREE.Matrix4();
    this.stalls.forEach((mesh, b) => {
      for (let i = 0; i < 5; i++) for (const side of [0, 1]) {
        const z = (walk % pair) - i * pair - (b === side ? 0 : STEP);
        m.makeScale(side ? -1 : 1, 1, 1).setPosition((side ? 1 : -1) * SIDE, 0, z);
        mesh.setMatrixAt(i * 2 + side, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    const n = this.lanterns.count / 2;
    for (let i = 0; i < n; i++) for (const side of [0, 1]) {
      const z = (walk % HUNG) - i * HUNG;
      // a lantern keeps its own swing while it comes nearer
      const id = i - Math.floor(walk / HUNG) + side * 0.5;
      this.lanterns.place(i * 2 + side, (side ? 1 : -1) * 1.18, 3.02, z, 0.17, still * (0.07 * Math.sin(t * 1.5 + id * 2.3) + v.shake[0] * 0.08));
    }
    this.lanterns.update(t);
    this.ground.material.uniforms.walk.value = walk;
    this.gate.material.color.set('#7a2a10').multiplyScalar(0.85 + 0.1 * Math.sin(t * 2.1));
    this.leaves.update(t, still, walk);
    this.sparks.update(t * still, height);
  }
}

/** A dancer painted on a sheet: sleeves and hem wave, and the light behind draws a bright edge. */
const DANCER_V = `uniform float time, side; varying vec2 vUv; varying float fold;
void main(){ vUv=uv; vec2 c=uv-vec2(.5,.62); float free=smoothstep(.14,.52,length(c*vec2(1.,.8)))*smoothstep(.02,.14,uv.y);
  float w=sin(time*2.1-length(c)*7.+uv.y*2.); fold=w*free; vec3 p=position;
  p.x+=.028*free*w; p.y+=.02*free*sin(time*1.7-uv.x*6.); p.z+=.05*free*cos(time*2.1-length(c)*7.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const DANCER_F = `uniform sampler2D map; uniform vec3 rim; uniform float left, side; varying vec2 vUv; varying float fold;
void main(){ vec4 c=texture2D(map,vUv); float a=clamp((c.a-.5)/max(fwidth(c.a),.02)+.5,0.,1.); if(a<.02) discard;
  float edge=c.a-min(texture2D(map,vUv+vec2(side*.012,.012)).a,texture2D(map,vUv+vec2(side*.004,.016)).a);
  vec3 l=c.rgb*(vec3(.92,.84,.86)+.16*fold)*mix(.62,1.05,smoothstep(0.,.45,vUv.y));
  l+=rim*smoothstep(.15,.7,edge);
  gl_FragColor=vec4(l,a*left);
  #include <colorspace_fragment>
}`;

interface Dancer {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  shade: Glow;
}

const FLOOR = -0.56;
const TALL = 1.24;
/** the painted frame is drawn taller than wide by this much: the dancers' faces have to stay clear of its curtain */
const RAISE = 1.34;

export class FairStage implements World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(2 * THREE.MathUtils.radToDeg(Math.atan(H / 2 / EYE)), W / H, 0.1, 30);
  private white!: Dancer;
  private black!: Dancer;
  private floor!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private moon = glow(0, 0.34, -2.1, 2.6, 2);
  private spot = glow(0, 0, -1.2, 2.6, 5);
  private lanterns = new Lanterns(9, 4, 40, '#000000');
  private petals = new Leaves(44, { lo: [-1.7, -0.7, -1.8], hi: [1.7, 1, 0.7] }, 0.011, 20, ['#ffd27a', '#e2402a', '#ffb0a0', '#f6e6c8']);
  private sparks = new Sparks(70, { lo: [-1.5, -0.7, -1.6], hi: [1.5, 0.9, 0.5] }, 0.018, 0);
  private readonly calm: boolean;

  constructor(calm: boolean) {
    this.calm = calm;
  }

  async load(base: string) {
    const [frame, back, planks, white, black] = await Promise.all([load(`${base}fox-frame.webp`), load(`${base}fox-back.webp`), load(`${base}fox-floor.webp`, true), load(`${base}fox-dancer-white.webp`), load(`${base}fox-dancer-black.webp`)]);
    const s = this.scene;
    s.background = new THREE.Color('#0c0416');
    const far = sheet(back, 3.9, 2.6, 0, '#c8bce0');
    far.position.set(0, 0.16, -2.2);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), new THREE.ShaderMaterial({
      uniforms: { map: { value: planks }, glow: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform sampler2D map; uniform vec3 glow; varying vec3 vW;
        void main(){ vec3 c=texture2D(map,vW.xz*vec2(.75,.75)).rgb; float pool=exp(-1.1*dot(vW.xz*vec2(1.,1.5)+vec2(0.,1.),vW.xz*vec2(1.,1.5)+vec2(0.,1.)));
        c*=vec3(.36,.2,.4)+vec3(1.2,.8,.5)*pool+vec3(1.,.42,.14)*smoothstep(-.7,.3,vW.z); c+=glow*.5*pool;
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, FLOOR, -0.92);
    this.floor.renderOrder = 1;
    // the frame twice: a darker one further in gives the stage its depth
    const fit = (z: number, k: number) => ((EYE - z) / EYE) * W * k;
    const inner = sheet(frame, fit(-1.5, 1.02), fit(-1.5, 1.02) * 0.75 * RAISE, 3, '#6a4a78', '#080214');
    inner.position.set(0, 0.08 + fit(-1.5, 1.02) * 0.375 * (RAISE - 1), -1.5);
    const outer = sheet(frame, fit(0.12, 1.07), fit(0.12, 1.07) * 0.75 * RAISE, 12);
    outer.position.set(0, fit(0.12, 1.07) * 0.375 * (RAISE - 1), 0.12);
    s.add(far, this.floor, this.moon, inner, outer, this.spot, this.lanterns.mesh, this.lanterns.halos, this.petals.mesh, this.sparks.points);
    this.white = this.dancer(white, -1);
    this.black = this.dancer(black, 1, true);
  }

  /** `turned`: painted looking to the right, shown looking to the left, at the other dancer */
  private dancer(map: THREE.Texture, side: number, turned = false): Dancer {
    const img = map.image as HTMLImageElement;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry((TALL * img.width) / img.height, TALL, 20, 24), new THREE.ShaderMaterial({
      vertexShader: DANCER_V, fragmentShader: DANCER_F, transparent: true, depthWrite: false,
      uniforms: { map: { value: map }, time: { value: 0 }, side: { value: turned ? -side : side }, rim: { value: new THREE.Color() }, left: { value: 1 } },
    }));
    const uv = mesh.geometry.attributes.uv;
    if (turned) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    mesh.renderOrder = 11;
    const shade = glow(0, FLOOR + 0.004, 0, 0.9, 6);
    shade.material.blending = THREE.NormalBlending;
    shade.material.color.set('#0a0210');
    shade.rotation.x = -Math.PI / 2;
    shade.scale.y = 0.5;
    this.scene.add(shade, mesh);
    return { mesh, shade };
  }

  private stand(d: Dancer, x: number, z: number, turn: number, left: number, t: number, rim: THREE.Color) {
    d.mesh.visible = d.shade.visible = left > 0;
    if (!left) return;
    d.mesh.position.set(x, FLOOR + TALL / 2 - 0.02, z);
    d.mesh.rotation.y = turn;
    d.shade.position.set(x, FLOOR + 0.004, z);
    d.shade.material.opacity = 0.85 * left;
    const u = d.mesh.material.uniforms;
    u.time.value = t;
    u.left.value = left;
    (u.rim.value as THREE.Color).copy(rim);
  }

  update(now: number, v: FoxScene, height: number) {
    const t = now / 1000;
    const still = this.calm ? 0 : 1;
    const d = v.duel;
    const hit = still * Math.exp(-v.since / 180) * Math.cos(v.since / 40);
    const near = d ? [0, 0, 0.16, 0.34][d.step] : 0;
    const cam = this.camera;
    // the eye goes slowly from side to side, wider in a duel, and a little nearer with each of its games
    const arc = still * Math.sin(t * (d ? 0.7 : 0.4)) * (d ? 0.34 : 0.22);
    cam.position.set(arc + v.shake[0] / 100, 0.05 + still * 0.03 * Math.sin(t * 0.53) + 0.02 * hit + v.shake[1] / 100, EYE - near - still * 0.05 * (1 + Math.sin(t * 0.37)));
    cam.lookAt(arc * 0.12, 0, -0.6);
    cam.rotation.z += 0.006 * hit;
    const told = new THREE.Color(d?.glow ?? (v.stage === 'dance' ? '#a8481c' : v.stage === 'duel' ? '#8a3a5a' : '#ffb040'));
    const beat = 0.5 + 0.5 * Math.sin(t * 2.4);
    this.moon.material.color.set('#c89a5a').multiplyScalar(0.34 + 0.06 * beat);
    this.spot.material.color.copy(told).multiplyScalar((d?.glow ? 0.62 : v.stage === 'dance' ? 0.3 : 0.45) + 0.08 * beat);
    (this.floor.material.uniforms.glow.value as THREE.Color).copy(told).multiplyScalar(d?.glow ? 0.9 : 0.35);
    const rim = told.clone().lerp(new THREE.Color('#ffc070'), d?.glow ? 0.25 : 0.7);
    // the duel: they circle each other; the dance: one drifts across the stage
    const c = still * Math.sin(t * 0.9);
    const z = still * Math.cos(t * 0.9) * 0.16;
    if (d) {
      const step = still * 0.05 * Math.sin(t * 2.7);
      this.stand(this.white, -d.white / 84 + 0.05 * c + step, -0.62 + z, 0.16 * c, d.whiteLeft, t * still, rim);
      this.stand(this.black, d.black / 84 - 0.05 * c + step * 0.6, -0.62 - z, -0.16 * c, d.blackLeft, t * still + 1.7, rim);
      // the nearer one is drawn last
      this.white.mesh.renderOrder = z > 0 ? 11 : 10;
      this.black.mesh.renderOrder = z > 0 ? 10 : 11;
    } else {
      this.stand(this.white, v.stage === 'dance' || v.stage === 'bonus' ? still * 0.34 * Math.sin(t * 0.55) : 0, -0.8 + 0.12 * c, still * 0.3 * Math.sin(t * 0.8), v.stage === 'held' ? 0 : 1, t * still * 1.25, rim);
      this.stand(this.black, 0, 0, 0, 0, t, rim);
    }
    const n = this.lanterns.count;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) / ((n - 1) / 2);
      // a row on a slack line across the back
      this.lanterns.place(i, x * 1.35, 0.74 - 0.12 * (1 - x * x), -1.05, 0.06, still * (0.1 * Math.sin(t * 1.7 + i * 1.1) + 0.1 * hit));
    }
    this.lanterns.update(t);
    this.petals.update(t * (v.stage === 'dance' || d ? 1 : 1.8), still);
    this.sparks.update(t * still, height);
  }
}
