/**
 * The solid part of machine #3's LCD (docs/specs/presentation-m3.md): for the 面合わせ, the two masks as carved reliefs with the
 * block-print paint on them, on a paved path between trunks. FoxScreen draws the words over it.
 * It knows only what is on the screen: the gap between the masks, the title's colour and the time, never a result to come.
 * Units: the screen is 2.1 x 1.55 at z = 0.
 */
import * as THREE from 'three';
import { edgeMaterial } from './lcd/edges.ts';
import type { FoxScreen, FoxView } from './fox-screen.ts';

export interface FoxScene {
  /** half the distance between the masks in mm, and the slow push (1..1.05) */
  gap: number;
  push: number;
  /** ms since the step began */
  since: number;
  /** colour of the title */
  tint: string;
  /** 0..1: how far the 2D picture has taken over again */
  over: number;
}

const W = 2.1;
const H = 1.55;
const EYE = 3;
const FOG = '#123a4a';

const load = (url: string, repeat = false) =>
  new Promise<THREE.Texture>((done, fail) =>
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      done(t);
    }, undefined, fail),
  );

/** a fixed scatter, the same on every run */
const at = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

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

const sheetF = /* glsl */ `
uniform sampler2D map; uniform vec3 mul, add;
varying vec2 vUv;
void main(){ vec4 c=texture2D(map,vUv); if(c.a<.02) discard; gl_FragColor=vec4(c.rgb*mul+add*c.a,c.a);
#include <colorspace_fragment>
}`;
const uvV = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';

export class FoxDepth {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(2 * THREE.MathUtils.radToDeg(Math.atan(H / 2 / EYE)), W / H, 0.1, 30);
  private masks: { group: THREE.Group; cord: THREE.Group; side: number; mat: THREE.ShaderMaterial }[] = [];
  private mist: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private leaves!: THREE.InstancedMesh;
  private fires!: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private glows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private calm: boolean;

  constructor(calm = false) {
    this.calm = calm;
  }

  async load(base = '/lcd/') {
    const [far, mid, near, path, bark, white, black] = await Promise.all([
      load(`${base}fox-wood-far.webp`), load(`${base}fox-wood-mid.webp`), load(`${base}fox-wood-near.webp`), load(`${base}fox-path.webp`, true), load(`${base}fox-bark.webp`, true),
      load(`${base}fox-mask-white.webp`), load(`${base}fox-mask-black.webp`),
    ]);
    const s = this.scene;
    s.background = new THREE.Color('#0a0716');
    /** a picture that covers the view at depth z, `over` times as large */
    const sheet = (map: THREE.Texture, z: number, over: number, order: number, mul = '#ffffff', add = '#000000') => {
      const k = ((EYE - z) / EYE) * over;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W * k, ((W * k) * 3) / 4 + 0.001), new THREE.ShaderMaterial({ vertexShader: uvV, fragmentShader: sheetF, uniforms: { map: { value: map }, mul: { value: new THREE.Color(mul) }, add: { value: new THREE.Color(add) } }, transparent: true, depthWrite: false }));
      m.position.z = z;
      m.renderOrder = order;
      s.add(m);
      return m;
    };
    sheet(far, -9, 1.12, 0, '#a8b4d0');
    // the path, running away under the masks
      path.repeat.set(3, 9);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 13.8), new THREE.ShaderMaterial({
        uniforms: { map: { value: path }, fog: { value: new THREE.Color(FOG) } },
        vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){vUv=uv*vec2(3.,9.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform sampler2D map; uniform vec3 fog; varying vec2 vUv; varying vec3 vW;
          void main(){ vec3 c=texture2D(map,vUv).rgb; float d=-vW.z;
          float lamp=exp(-1.6*length(vec2(abs(vW.x)-1.15,vW.z+.7)))+.7*exp(-1.4*length(vec2(abs(vW.x)-1.15,vW.z+3.3)));
          c*=vec3(.3,.3,.52)+vec3(2.6,1.15,.4)*lamp; c=mix(c,fog,smoothstep(1.5,8.,d)); c*=1.-.65*smoothstep(1.1,2.2,abs(vW.x));
          gl_FragColor=vec4(c,1.-smoothstep(4.,8.5,d));
          #include <colorspace_fragment>
          }`,
        transparent: true,
      }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(0, -0.86, -4.6);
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
      s.add(trunks);
      sheet(mid, -5.5, 1.1, 0.5, '#7f8fb4', '#04161c');
      sheet(near, 0.5, 1.13, 30, '#a08cb0');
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
    this.addGlows();
    this.addMask(white, -1, false);
    this.addMask(black, 1, true);
    this.addLeaves();
    this.addFires();
  }

  /** lantern light and the coloured light behind the masks */
  private addGlows() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.38)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(c);
    const glow = (x: number, y: number, z: number, size: number, order: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      m.position.set(x, y, z);
      m.renderOrder = order;
      this.scene.add(m);
      this.glows.push(m);
    };
    glow(0, 0, -1.2, 2.9, 7);
    glow(-0.84, -0.3, 0.6, 0.8, 31);
    glow(0.84, -0.3, 0.6, 0.8, 31);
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

  private addLeaves() {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.42 : 1;
      if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    this.leaves = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 34);
    const c = new THREE.Color();
    for (let i = 0; i < 34; i++) this.leaves.setColorAt(i, c.set(['#c42a26', '#8e1624', '#e2662a', '#5e0f2c'][i % 4]));
    this.leaves.frustumCulled = false;
    this.leaves.renderOrder = 20;
    this.scene.add(this.leaves);
  }

  private addFires() {
    const n = 90;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([at(i, 1), at(i, 2), at(i, 3)], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.fires = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, size: { value: 1 } },
      vertexShader: `uniform float time,size; varying float a; varying float k;
        void main(){ vec3 p=position; float u=fract(p.y+time*(.03+.05*p.z)); vec3 q=vec3((p.x-.5)*3.4+.08*sin(time*1.3+p.z*40.),-0.9+u*1.9,-2.6+3.1*p.z);
        a=smoothstep(0.,.15,u)*smoothstep(1.,.5,u)*(.55+.45*sin(time*(3.+4.*p.x)+p.y*60.)); k=step(.72,p.x);
        vec4 v=modelViewMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; gl_PointSize=size*(.012+.03*p.z*p.z)*(1.+k)/-v.z*2.; }`,
      fragmentShader: `varying float a,k; void main(){ float r=length(gl_PointCoord-.5)*2.; float g=smoothstep(1.,0.,r); g=g*g*.5+smoothstep(.45,.1,r)*.9; gl_FragColor=vec4(mix(vec3(1.,.42,.1),vec3(.25,.75,1.),k),g*max(0.,a));
        #include <colorspace_fragment>
        }`,
    }));
    this.fires.frustumCulled = false;
    this.fires.renderOrder = 21;
    this.scene.add(this.fires);
  }

  update(now: number, s: FoxScene, height: number) {
    const t = now / 1000;
    const still = this.calm ? 0 : 1;
    // the step: in with weight, then a slow push
    const hit = still * Math.exp(-s.since / 160) * Math.cos(s.since / 38);
    const cam = this.camera;
    const sway = still * Math.sin(t * 0.42);
    cam.position.set(sway * 0.2, 0.02 + still * 0.02 * Math.sin(t * 0.6) + 0.03 + 0.012 * hit, EYE - (s.push - 1) * 5);
    cam.lookAt(sway * 0.03, 0, -0.6);
    cam.rotation.z += 0.004 * hit;
    const tint = new THREE.Color(s.tint);
    const face = 0.62 - 0.3 * THREE.MathUtils.smoothstep(s.gap, 26, 70);
    for (const m of this.masks) {
      const bob = still * Math.sin(t * 2 + (m.side > 0 ? Math.PI : 0));
      m.group.position.set((m.side * s.gap) / 100, -0.03 + 0.015 * bob, 0.03 * bob);
      // they turn toward each other as they close in
      m.group.rotation.set(0.05 * bob, -m.side * (face + 0.1 * still * Math.sin(t * 0.9 + m.side)), m.side * 0.035 * Math.sin(t * 1.1) * still);
      m.cord.rotation.z = still * 0.09 * Math.sin(t * 1.7 + m.side) + 0.1 * m.side * hit;
      (m.mat.uniforms.tint.value as THREE.Color).copy(tint);
      m.mat.uniforms.time.value = t;
    }
    this.mist.forEach((m) => (m.material.uniforms.time.value = t));
    this.glows[0].material.color.copy(tint).multiplyScalar(0.2 + 0.05 * Math.sin(t * 2.3) + 0.3 * still * Math.exp(-s.since / 300));
    const flicker = 0.42 + 0.05 * Math.sin(t * 9) + 0.04 * Math.sin(t * 14.3);
    for (const g of this.glows.slice(1)) g.material.color.set('#ff7a24').multiplyScalar(flicker);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 34; i++) {
      const z = -2.4 + 3.6 * at(i, 3);
      const u = (at(i, 2) + t * still * (0.05 + 0.05 * at(i, 4))) % 1;
      q.setFromEuler(new THREE.Euler(t * (0.7 + at(i, 5)) * still + i, t * 0.9 * still + i * 2, i));
      const k = 0.014 + 0.014 * at(i, 6);
      m.compose(new THREE.Vector3((at(i, 1) - 0.5) * 3.2 + 0.15 * Math.sin(t * 1.2 + i) - u * 0.4, 1.1 - 2.2 * u, z), q, new THREE.Vector3(k, k, k));
      this.leaves.setMatrixAt(i, m);
    }
    this.leaves.instanceMatrix.needsUpdate = true;
    this.fires.material.uniforms.time.value = t * still;
    this.fires.material.uniforms.size.value = height;
  }
}

/** depth is drawn this much finer than the 2D screen: solid edges and carved lines show it */
const FINER = 1.5;

/**
 * The finished picture of machine #3's LCD. Most scenes are the 2D canvas itself; while FoxScreen shows a solid scene, that is
 * drawn into a target and the canvas, then holding only the words, is laid over it and sent to the GPU only when it changed.
 */
export class FoxPicture {
  readonly screen: FoxScreen;
  readonly target: THREE.WebGLRenderTarget;
  /** whether the last picture is in `target` (else in the canvas) */
  solid = false;
  private readonly depth: FoxDepth;
  /** the solid scene alone; its edges are smoothed as it is copied under the words */
  private readonly rough: THREE.WebGLRenderTarget;
  private readonly words: THREE.CanvasTexture;
  private readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly front = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, -1, 1);

  constructor(screen: FoxScreen, calm = false) {
    this.screen = screen;
    this.depth = new FoxDepth(calm);
    const { width, height } = screen.canvas;
    this.rough = new THREE.WebGLRenderTarget(Math.round(width * FINER), Math.round(height * FINER));
    this.rough.texture.colorSpace = THREE.SRGBColorSpace;
    // the mask boards read a blurred, small copy of the picture
    this.target = new THREE.WebGLRenderTarget(Math.round(width * FINER), Math.round(height * FINER), { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.anisotropy = 4;
    this.words = new THREE.CanvasTexture(screen.canvas);
    this.words.colorSpace = THREE.SRGBColorSpace;
    this.words.generateMipmaps = false;
    this.words.minFilter = THREE.LinearFilter;
    this.words.premultiplyAlpha = true;
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.words, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false }));
    const under = new THREE.Mesh(this.sheet.geometry, edgeMaterial(this.rough.texture));
    this.sheet.renderOrder = 1;
    this.front.add(under, this.sheet);
  }

  /** loads the pictures of the solid scenes; without them the 2D screen draws everything itself */
  async load(): Promise<void> {
    try {
      await this.depth.load();
      this.screen.under = true;
    } catch {
      this.screen.under = false;
    }
  }

  /** draws once before play, so that shaders and textures are not made at the first 面合わせ */
  prepare(renderer: THREE.WebGLRenderer) {
    if (this.screen.under) this.render(renderer, 0, { gap: 70, push: 1, since: 1e4, tint: '#ffffff', over: 1 });
  }

  /** returns whether there is a new picture */
  draw(renderer: THREE.WebGLRenderer, now: number, v: FoxView): boolean {
    if (!this.screen.frame(now, v)) return false;
    const s = this.screen.scene3;
    this.solid = !!s;
    if (s) this.render(renderer, now, s);
    return true;
  }

  private render(renderer: THREE.WebGLRenderer, now: number, s: FoxScene) {
    if (this.screen.redrawn) this.words.needsUpdate = true;
    this.sheet.material.opacity = s.over;
    this.depth.update(now, s, this.target.height);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rough);
    renderer.render(this.depth.scene, this.depth.camera);
    renderer.setRenderTarget(this.target);
    renderer.render(this.front, this.flat);
    renderer.setRenderTarget(prev);
  }
}
