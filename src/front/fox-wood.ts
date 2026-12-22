/**
 * The wood of machine #3's LCD (docs/specs/presentation-m3.md): walked through in the normal state and in the 前兆, and the place
 * of the 面合わせ, where the two masks face each other as carved reliefs with the block-print paint on them.
 * Units: the screen is 2.1 x 1.55 at z = 0.
 */
import * as THREE from 'three';
import { EYE, H, Leaves, Sparks, W, at, glow, load, sheet, uvV, type FoxScene, type Glow, type World } from './fox-bits.ts';

const FOG = '#123a4a';
const GROUND = -0.86;

/** cells of fox-wood-parts.webp (1024 x 1024), px from the top left */
const CELL = { branch: [0, 0, 1024, 512], toro: [0, 512, 341, 512], bush: [344, 512, 680, 255] } as Record<string, [number, number, number, number]>;

/** what lies over the wood: colour and strength */
const MOOD: Record<FoxScene['mood'], [string, number]> = { dusk: ['#000000', 0], deep: ['#080a28', 0.42], deep2: ['#780a14', 0.38], prep: ['#0a061e', 0.35] };

/** height of the carving over the picture (0..1 across and up), from its outline and its paint */
function relief(img: CanvasImageSource & { width: number; height: number }) {
  const w = 104;
  const h = 150;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  let d = new Float32Array(w * h).map((_, i) => (px[i * 4 + 3] > 128 ? 1e3 : 0));
  // distance to the outline, by two sweeps
  const pass = (i: number, j: number, s: number) => (d[i] = Math.min(d[i], j >= 0 && j < d.length ? d[j] + s : 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!d[i]) continue;
    pass(i, x ? i - 1 : -1, 1); pass(i, i - w, 1); pass(i, x ? i - w - 1 : -1, 1.41); pass(i, x < w - 1 ? i - w + 1 : -1, 1.41);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (!d[i]) continue;
    pass(i, x < w - 1 ? i + 1 : -1, 1); pass(i, i + w, 1); pass(i, x < w - 1 ? i + w + 1 : -1, 1.41); pass(i, x ? i + w - 1 : -1, 1.41);
  }
  const bell = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
  let z = d.map((v, i) => {
    const x = (i % w) / (w - 1);
    const y = 1 - Math.floor(i / w) / (h - 1);
    const k = 1 - Math.min(1, v / 30);
    let e = 0.3 * Math.sin(((1 - k) * Math.PI) / 2);
    // the ears lean back, the muzzle comes forward, the eyes sink under the brow
    e -= 0.16 * THREE.MathUtils.smoothstep(y, 0.66, 1);
    e += 0.2 * bell(x, y, 0.5, 0.24, 0.13, 0.15) + 0.09 * bell(x, y, 0.5, 0.42, 0.06, 0.16);
    for (const s of [-1, 1]) e += 0.05 * bell(x, y, 0.5 + s * 0.2, 0.55, 0.15, 0.05) - 0.075 * bell(x, y, 0.5 + s * 0.2, 0.455, 0.13, 0.045) + 0.035 * bell(x, y, 0.5 + s * 0.25, 0.32, 0.12, 0.08);
    return e;
  });
  for (let n = 0; n < 9; n++) {
    const b = z.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      b[i] = (z[i] * 2 + z[i - 1] + z[i + 1] + z[i - w] + z[i + w]) / 6;
    }
    z = b;
  }
  return { w, h, z };
}

const MASK_V = /* glsl */ `
varying vec2 vUv; varying vec3 vN, vP;
void main(){
  vUv=uv; vN=normalize(normalMatrix*normal);
  vec4 p=modelViewMatrix*vec4(position,1.);
  vP=p.xyz; gl_Position=projectionMatrix*p;
}`;
// Block-print light: three flat tones, a paper grain, a bright lacquer line and a coloured edge.
const MASK_F = /* glsl */ `
uniform sampler2D paint; uniform vec3 tint; uniform float side, dark, time;
varying vec2 vUv; varying vec3 vN, vP;
void main(){
  vec4 p=texture2D(paint,vUv);
  float cover=clamp((p.a-.5)/max(fwidth(p.a),.02)+.5,0.,1.);
  if(cover<.02) discard;
  vec3 c=p.rgb;
  {
    vec3 N=normalize(vN), V=normalize(-vP);
    vec3 key=normalize(vec3(-side*.75,.62,.72));
    float d=dot(N,key);
    float tone=.2+.34*smoothstep(-.12,-.02,d)+.46*smoothstep(.36,.46,d);
    c*=mix(vec3(.42,.36,.82),vec3(1.06,1.,.92),tone)*(.35+tone);
    float s=pow(max(0.,dot(reflect(-key,N),V)),dark>.5?26.:44.);
    c+=(dark>.5?vec3(.62,.44,.24):vec3(.5,.42,.32))*smoothstep(.3,.75,s)*(dark>.5?.55:1.);
    float rim=pow(1.-max(0.,dot(N,V)),2.6);
    c+=tint*smoothstep(.2,.42,rim*smoothstep(-.5,.6,dot(N,normalize(vec3(side,.25,-.35)))))*.9;
    c+=vec3(1.,.42,.12)*(dark>.5?.07:.16)*max(0.,-N.y)*(.8+.2*sin(time*7.+side));
  }
  // a cut edge of ink all round
  c=mix(vec3(.02,.006,.012),c,smoothstep(.55,.9,p.a));
  gl_FragColor=vec4(c,cover);
  #include <colorspace_fragment>
}`;

export class FoxWood implements World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(2 * THREE.MathUtils.radToDeg(Math.atan(H / 2 / EYE)), W / H, 0.1, 30);
  private masks: { group: THREE.Group; cord: THREE.Group; side: number; mat: THREE.ShaderMaterial }[] = [];
  private mist: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private leaves = new Leaves(34, { lo: [-1.6, -1.1, -2.4], hi: [1.6, 1.1, 1.2] }, 0.014);
  private fires = new Sparks(90, { lo: [-1.7, -0.9, -2.6], hi: [1.7, 1, 0.5] }, 0.012);
  private glows: Glow[] = [];
  /** what stands only in the 面合わせ, and what goes by on a walk */
  private readonly still = new THREE.Group();
  private readonly walk = new THREE.Group();
  private walkers!: THREE.InstancedMesh;
  private cards: { mesh: THREE.InstancedMesh; spots: { x: number; y: number; z: number; w: number; h: number; tilt: number }[] }[] = [];
  private ground!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly veil: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** the procession of fox fires: each with its light on the ground */
  private procession: [Glow, Glow][] = [];
  private readonly calm: boolean;

  constructor(calm = false) {
    this.calm = calm;
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.veil.position.z = 1;
    this.veil.renderOrder = 40;
  }

  async load(base: string) {
    const [far, mid, near, path, bark, white, black, parts] = await Promise.all([
      load(`${base}fox-wood-far.webp`), load(`${base}fox-wood-mid.webp`), load(`${base}fox-wood-near.webp`), load(`${base}fox-path.webp`, true), load(`${base}fox-bark.webp`, true),
      load(`${base}fox-mask-white.webp`), load(`${base}fox-mask-black.webp`), load(`${base}fox-wood-parts.webp`),
    ]);
    const s = this.scene;
    s.background = new THREE.Color('#0a0716');
    s.add(this.still, this.walk, this.veil, this.leaves.mesh, this.fires.points);
    /** a picture that covers the view at depth z, `over` times as large */
    const cover = (map: THREE.Texture, z: number, over: number, order: number, mul: string, add = '#000000') => {
      const w = ((W * (EYE - z)) / EYE) * over;
      const m = sheet(map, w, w * 0.75, order, mul, add);
      m.position.z = z;
      return m;
    };
    s.add(cover(far, -9, 1.12, 0, '#a8b4d0'));
    // the path, running away under the masks
      path.repeat.set(3, 9);
      const ground = (this.ground = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 13.8), new THREE.ShaderMaterial({
        uniforms: { map: { value: path }, fog: { value: new THREE.Color(FOG) }, walk: { value: 0 }, lamps: { value: 1 } },
        vertexShader: 'uniform float walk; varying vec2 vUv; varying vec3 vW; void main(){vUv=uv*vec2(3.,9.)+vec2(0.,walk*9./13.8); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform sampler2D map; uniform vec3 fog; uniform float walk, lamps; varying vec2 vUv; varying vec3 vW;
          void main(){ vec3 c=texture2D(map,vUv).rgb; float d=-vW.z;
          float lamp=exp(-1.6*length(vec2(abs(vW.x)-1.15,vW.z+.7)))+.7*exp(-1.4*length(vec2(abs(vW.x)-1.15,vW.z+3.3)));
          // on a walk the lanterns go by, one every 4 units on each side
          float pass=mod(vW.z-walk+(vW.x>0.?2.:0.)+2.,4.)-2.; lamp=mix(exp(-1.6*length(vec2(abs(vW.x)-1.05,pass-.15))),lamp,lamps);
          c*=vec3(.3,.3,.52)+vec3(2.6,1.15,.4)*lamp; c=mix(c,fog,smoothstep(1.5,8.,d)); c*=1.-.65*smoothstep(1.1,2.2,abs(vW.x));
          gl_FragColor=vec4(c,1.-smoothstep(4.,8.5,d));
          #include <colorspace_fragment>
          }`,
        transparent: true,
      })));
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, GROUND, -4.6);
      ground.renderOrder = 1;
      s.add(ground);
      // trunks on both sides, darker the nearer they are
      const trunk = new THREE.CylinderGeometry(0.16, 0.3, 5, 14, 6, true);
      const p = trunk.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const y = p.getY(i);
        const k = 1 + 0.16 * Math.sin(a * 3 + y) + 0.5 * Math.max(0, -1.5 - y) * (0.6 + 0.4 * Math.sin(a * 5));
        p.setXYZ(i, p.getX(i) * k + 0.07 * Math.sin(y * 1.7), y, p.getZ(i) * k);
      }
      trunk.computeVertexNormals();
      const wood = new THREE.ShaderMaterial({
        uniforms: { map: { value: bark }, fog: { value: new THREE.Color(FOG) } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN,vW; void main(){vUv=uv*vec2(2.,3.); vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal); vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform sampler2D map; uniform vec3 fog; varying vec2 vUv; varying vec3 vN,vW;
          void main(){ vec3 N=normalize(vN); vec3 c=texture2D(map,vUv).rgb;
          float back=smoothstep(.15,.5,dot(N,normalize(vec3(-sign(vW.x),.1,-.45))));
          float lamp=smoothstep(.0,.3,dot(N,normalize(vec3(-sign(vW.x)*.4,-.5,.7))))*exp(-1.3*abs(vW.y+.5));
          c*=vec3(.26,.22,.44)+vec3(.1,.6,.72)*back+vec3(1.5,.6,.2)*lamp;
          c=mix(c,fog,smoothstep(2.,9.,-vW.z)*.85); gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
          }`,
      });
      const spots = [[-1.75, -1.2, 1.15], [1.85, -1.7, 1.3], [-1.6, -3.1, 1], [1.5, -3.8, 0.9], [-2.3, -4.6, 1.3], [2.5, -5.2, 1.4], [-1.45, -6, 0.8], [1.7, -6.6, 0.9], [-2.9, -7, 1.2], [0.95, -8, 0.6], [-0.9, -8.3, 0.55]];
      const trunks = new THREE.InstancedMesh(trunk, wood, spots.length);
      spots.forEach(([x, z, k], i) => trunks.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 1.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i * 2.1, 0.05 * Math.sin(i * 7))), new THREE.Vector3(k, 1, k))));
      trunks.renderOrder = 2;
      trunks.frustumCulled = false;
      this.still.add(trunks);
      this.still.add(cover(mid, -5.5, 1.1, 0.5, '#7f8fb4', '#04161c'));
      this.still.add(cover(near, 0.5, 1.13, 30, '#a08cb0'));
    this.addWalk(trunk, wood, parts);
    // mist between the sheets
    for (const [z, y, a] of [[-6, -0.5, 0.75], [-2.4, -0.62, 0.55], [-0.6, -0.72, 0.4]]) {
      const k = (EYE - z) / EYE;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W * k * 1.3, 0.8 * k), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, vertexShader: uvV, uniforms: { time: { value: 0 }, a: { value: a }, k: { value: z } },
        fragmentShader: `uniform float time,a,k; varying vec2 vUv;
          float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
          void main(){ vec2 p=vec2(vUv.x*5.+time*.09+k,vUv.y*3.); float v=.6*n(p)+.4*n(p*2.3-time*.07);
          float e=smoothstep(0.,.35,vUv.y)*smoothstep(1.,.45,vUv.y); e*=smoothstep(.2,.42,vUv.x)*smoothstep(.8,.58,vUv.x); v=smoothstep(.32,.8,v)*e*a;
          gl_FragColor=vec4(mix(vec3(.06,.2,.27),vec3(.24,.13,.34),vUv.x),v);
          #include <colorspace_fragment>
          }`,
      }));
      m.position.set(0, y * k, z);
      // over the trunks, so that none cuts it off with a straight edge; under the masks
      m.material.depthTest = z < -5;
      m.renderOrder = z < -5 ? 2 : 8;
      s.add(m);
      this.mist.push(m);
    }
    const lit = (g: Glow) => (s.add(g), this.glows.push(g));
    // the coloured light behind the masks, and the stone lanterns beside them
    lit(glow(0, 0, -1.2, 2.9, 7));
    lit(glow(-0.84, -0.3, 0.6, 0.8, 31));
    lit(glow(0.84, -0.3, 0.6, 0.8, 31));
    this.addMask(white, -1, false);
    this.addMask(black, 1, true);
    for (let i = 0; i < 9; i++) {
      const pair: [Glow, Glow] = [glow(0, 0, 0, 0.36, 42), glow(0, 0, 0, 0.7, 41)];
      pair[1].rotation.x = -Math.PI / 2;
      for (const g of pair) (g.material.depthTest = false, s.add(g));
      this.procession.push(pair);
    }
  }

  /** what goes by on a walk: trunks, stone lanterns, undergrowth and maple branches overhead */
  private addWalk(trunk: THREE.BufferGeometry, wood: THREE.ShaderMaterial, parts: THREE.Texture) {
    this.walkers = new THREE.InstancedMesh(trunk, wood, 16);
    this.walkers.frustumCulled = false;
    this.walkers.renderOrder = 2;
    this.walk.add(this.walkers);
    const card = (cell: [number, number, number, number], order: number, spots: { x: number; y: number; z: number; w: number; h: number; tilt: number }[], lit: number) => {
      const g = new THREE.PlaneGeometry(1, 1);
      const [x, y, w, h] = cell;
      const uv = g.attributes.uv;
      for (let i = 0; i < 4; i++) uv.setXY(i, (x + 2 + (w - 4) * uv.getX(i)) / 1024, 1 - (y + 2 + (h - 4) * (1 - uv.getY(i))) / 1024);
      const mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        // far away they go into the mist together with the ground they stand on
        transparent: true,
        uniforms: { map: { value: parts }, fog: { value: new THREE.Color(FOG) }, lit: { value: lit } },
        vertexShader: 'varying vec2 vUv; varying float d; void main(){ vUv=uv; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); d=-p.z; gl_Position=projectionMatrix*p; }',
        fragmentShader: `uniform sampler2D map; uniform vec3 fog; uniform float lit; varying vec2 vUv; varying float d;
          void main(){ vec4 c=texture2D(map,vUv); if(c.a<.5) discard; float lamp=smoothstep(.45,.9,c.r-c.b*.6)*lit;
          vec3 l=c.rgb*mix(vec3(.62,.6,.84),vec3(1.5,1.2,.9),lamp); l*=smoothstep(.6,2.6,d);
          gl_FragColor=vec4(mix(l,fog,.88*smoothstep(4.,12.,d)*(1.-.5*lamp)),1.-smoothstep(7.5,9.5,d));
          #include <colorspace_fragment>
          }`,
      }), spots.length);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.walk.add(mesh);
      this.cards.push({ mesh, spots });
    };
    const side = (i: number) => (i % 2 ? 1 : -1);
    card(CELL.toro, 3, [0, 1, 2, 3, 4, 5].map((i) => ({ x: side(i) * 1.05, y: GROUND + 0.4, z: -2 * i, w: 0.55, h: 0.82, tilt: 0 })), 1);
    card(CELL.bush, 3, Array.from({ length: 16 }, (_, i) => ({ x: side(i) * (1.4 + 0.5 * at(i, 11)), y: GROUND + 0.13, z: -0.75 * i - 0.3 * at(i, 12), w: side(i) * 1.1, h: 0.4, tilt: 0 })), 0);
    card(CELL.branch, 3, Array.from({ length: 12 }, (_, i) => ({ x: side(i) * (0.95 + 0.3 * at(i, 13)), y: 0.92 + 0.3 * at(i, 14), z: -i - 0.4 * at(i, 15), w: -side(i) * 1.7, h: 0.85, tilt: 0.12 * (at(i, 16) - 0.5) })), 0);
  }

  private addMask(paint: THREE.Texture, side: number, dark: boolean) {
    const img = paint.image as HTMLImageElement;
    const h = 0.72;
    const w = (h * img.width) / img.height;
    const r = relief(img);
    const geo = new THREE.PlaneGeometry(w, h, r.w - 1, r.h - 1);
    for (let i = 0; i < r.z.length; i++) geo.attributes.position.setZ(i, r.z[i] * h * 0.85);
    geo.computeVertexNormals();
    const group = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      vertexShader: MASK_V, fragmentShader: MASK_F, transparent: true,
      uniforms: { paint: { value: paint }, tint: { value: new THREE.Color() }, side: { value: side }, dark: { value: dark ? 1 : 0 }, time: { value: 0 } },
    });
    const face = new THREE.Mesh(geo, mat);
    face.renderOrder = 10;
    group.add(face);
    // a red cord with a tassel hangs from the outer temple (`transparent`: drawn in order with the mist, not before it)
    const cord = new THREE.Group();
    const red = new THREE.MeshBasicMaterial({ color: '#a8130f', transparent: true });
    const ink = new THREE.MeshBasicMaterial({ color: '#14040a', side: THREE.BackSide, transparent: true });
    const line = new THREE.CatmullRomCurve3([[0, 0], [0.035, -0.06], [0.03, -0.18], [0.02, -0.3]].map(([x, y]) => new THREE.Vector3(side * x, y, 0)));
    const tassel = new THREE.CylinderGeometry(0.012, 0.024, 0.1, 8).translate(side * 0.02, -0.35, 0);
    cord.add(new THREE.Mesh(new THREE.TubeGeometry(line, 20, 0.007, 6), red), new THREE.Mesh(new THREE.TubeGeometry(line, 20, 0.011, 6), ink), new THREE.Mesh(tassel, red), new THREE.Mesh(tassel.clone().scale(1.18, 1.03, 1.18), ink));
    cord.position.set(side * 0.2, 0.02, 0.02);
    cord.children.forEach((c) => (c.renderOrder = 9));
    group.add(cord);
    this.scene.add(group);
    this.masks.push({ group, cord, side, mat });
  }

  update(now: number, v: FoxScene, height: number) {
    const t = now / 1000;
    const still = this.calm ? 0 : 1;
    const s = v.masks;
    this.still.visible = !!s;
    this.walk.visible = !s;
    // the step: in with weight, then a slow push
    const hit = s ? still * Math.exp(-v.since / 160) * Math.cos(v.since / 38) : 0;
    const cam = this.camera;
    const sway = still * Math.sin(t * 0.42);
    const push = s ? (s.push - 1) * 5 : 0;
    cam.position.set(sway * 0.2 + v.shake[0] / 100, 0.02 + still * (s ? 0.02 * Math.sin(t * 0.6) : 0.012 * Math.sin(t * 3.4)) + 0.03 + 0.012 * hit + v.shake[1] / 100, EYE - push);
    cam.lookAt(sway * (s ? 0.03 : 0.12), 0, -0.6);
    cam.rotation.z += 0.004 * hit;
    const walk = s ? 0 : still * t * 0.42;
    this.ground.material.uniforms.walk.value = walk;
    this.ground.material.uniforms.lamps.value = s ? 1 : 0;
    const tint = new THREE.Color(s?.tint ?? '#000000');
    const face = s ? 0.62 - 0.3 * THREE.MathUtils.smoothstep(s.gap, 26, 70) : 0;
    for (const m of this.masks) {
      m.group.visible = !!s;
      if (!s) continue;
      const bob = still * Math.sin(t * 2 + (m.side > 0 ? Math.PI : 0));
      m.group.position.set((m.side * s.gap) / 100, -0.03 + 0.015 * bob, 0.03 * bob);
      // they turn toward each other as they close in
      m.group.rotation.set(0.05 * bob, -m.side * (face + 0.1 * still * Math.sin(t * 0.9 + m.side)), m.side * 0.035 * Math.sin(t * 1.1) * still);
      m.cord.rotation.z = still * 0.09 * Math.sin(t * 1.7 + m.side) + 0.1 * m.side * hit;
      (m.mat.uniforms.tint.value as THREE.Color).copy(tint);
      m.mat.uniforms.time.value = t;
    }
    if (!s) this.pass(walk);
    this.mist.forEach((m) => (m.material.uniforms.time.value = t));
    this.glows.forEach((g) => (g.visible = !!s));
    this.glows[0].material.color.copy(tint).multiplyScalar(0.2 + 0.05 * Math.sin(t * 2.3) + 0.3 * still * Math.exp(-v.since / 300));
    const flicker = 0.42 + 0.05 * Math.sin(t * 9) + 0.04 * Math.sin(t * 14.3);
    for (const g of this.glows.slice(1)) g.material.color.set('#ff7a24').multiplyScalar(flicker);
    const [veil, a] = s ? ['#000000', 0] as const : MOOD[v.mood];
    this.veil.visible = a > 0;
    this.veil.material.color.set(veil);
    this.veil.material.opacity = a;
    this.lead(t, v.mood, still);
    this.leaves.update(t, still);
    this.fires.update(t * still, height);
  }

  /** moves what goes by; each thing comes back far away once it is behind the eye */
  private pass(walk: number) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const near = 2.4;
    const along = (z: number) => near - ((((near - z - walk) % 12) + 12) % 12);
    for (let i = 0; i < this.walkers.count; i++) {
      const side = i % 2 ? 1 : -1;
      const k = 0.8 + 0.6 * at(i, 22);
      m.compose(new THREE.Vector3(side * (1.45 + 1.3 * at(i, 21)), 1.1, along(-0.75 * i)), q.setFromEuler(e.set(0, i * 2.1, 0.05 * Math.sin(i * 7))), new THREE.Vector3(k, 1, k));
      this.walkers.setMatrixAt(i, m);
    }
    this.walkers.instanceMatrix.needsUpdate = true;
    for (const { mesh, spots } of this.cards) {
      spots.forEach((s, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(s.x, s.y, along(s.z)), q.setFromEuler(e.set(0, 0, s.tilt)), new THREE.Vector3(s.w, s.h, 1))));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** the fox fires of the 前兆 cross the path in a long bend, out of the depth to the front */
  private lead(t: number, mood: FoxScene['mood'], still: number) {
    const on = mood === 'deep' || mood === 'deep2';
    this.procession.forEach(([fire, pool], i) => {
      fire.visible = pool.visible = on;
      if (!on) return;
      const u = ((still * t) / 11 + i / 9) % 1;
      const z = -7.5 + 8.6 * u;
      const x = 0.85 * Math.sin(u * 5.2 + 0.4) * (0.6 + 0.5 * u);
      const a = Math.min(1, u * 6) * Math.min(1, (1 - u) * 7) * (0.85 + 0.15 * Math.sin(t * 5 + i * 2));
      fire.position.set(x, GROUND + 0.62 + 0.05 * Math.sin(t * 2.4 + i), z);
      pool.position.set(x, GROUND + 0.01, z);
      fire.material.color.set(mood === 'deep2' ? '#ff7a3a' : '#7fd7ff').multiplyScalar(1.5 * a);
      pool.material.color.set(mood === 'deep2' ? '#a02a10' : '#1c6a8a').multiplyScalar(0.55 * a);
    });
  }
}
