/** Parts shared by the solid scenes of machine #3's LCD (fox-wood.ts, fox-fair.ts): loading, sheets, lanterns, leaves, sparks. */
import * as THREE from 'three';

/** the screen is 2.1 x 1.55 at z = 0 in the scenes built round it, seen from `EYE` */
export const W = 2.1;
export const H = 1.55;
export const EYE = 3;

/** What a solid scene has to show. It holds only what the screen already tells: never a result to come. */
export interface FoxScene {
  /** the 面合わせ is a place of its own: the wood at a standstill */
  place: 'street' | 'wood' | 'masks' | 'stage';
  /** light of the wood: the normal stage, the two stages of a 前兆, the preparation of an ART */
  mood: 'dusk' | 'deep' | 'deep2' | 'prep';
  /** shake of the picture, mm */
  shake: [number, number];
  /** ms since the stage or its step began */
  since: number;
  /** masks: half the distance between them in mm, the slow push (1..1.05), and the colour of the title */
  masks: { gap: number; push: number; tint: string } | null;
  /** who is on the stage: nobody, the white dancer, or both facing each other */
  stage: 'dance' | 'held' | 'bonus' | 'duel';
  /** the duel: how far each stands from the middle (mm), how much of each is left, the game (1..3), the colour told */
  duel: { white: number; black: number; whiteLeft: number; blackLeft: number; step: number; glow: string | null } | null;
}

export interface World {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  load(base: string): Promise<void>;
  update(now: number, s: FoxScene, height: number): void;
}

export const load = (url: string, repeat = false) =>
  new Promise<THREE.Texture>((done, fail) =>
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      done(t);
    }, undefined, fail),
  );

/** a fixed scatter, the same on every run */
export const at = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const uvV = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const sheetF = /* glsl */ `
uniform sampler2D map; uniform vec3 mul, add;
varying vec2 vUv;
void main(){ vec4 c=texture2D(map,vUv); if(c.a<.02) discard; gl_FragColor=vec4(c.rgb*mul+add*c.a,c.a);
#include <colorspace_fragment>
}`;

/** a painted picture standing in the scene */
export function sheet(map: THREE.Texture, w: number, h: number, order: number, mul: THREE.ColorRepresentation = '#ffffff', add: THREE.ColorRepresentation = '#000000') {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.ShaderMaterial({ vertexShader: uvV, fragmentShader: sheetF, uniforms: { map: { value: map }, mul: { value: new THREE.Color(mul) }, add: { value: new THREE.Color(add) } }, transparent: true, depthWrite: false }),
  );
  m.renderOrder = order;
  return m;
}

let dot: THREE.CanvasTexture | null = null;
/** a soft round light */
export function glowMap(): THREE.CanvasTexture {
  if (dot) return dot;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.38)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return (dot = new THREE.CanvasTexture(c));
}

export type Glow = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
export function glow(x: number, y: number, z: number, size: number, order: number): Glow {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: glowMap(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  m.position.set(x, y, z);
  m.renderOrder = order;
  return m;
}

/** where things float: a box from `lo` to `hi` */
export interface Box {
  lo: [number, number, number];
  hi: [number, number, number];
}

const m4 = new THREE.Matrix4();
const q4 = new THREE.Quaternion();
const e4 = new THREE.Euler();
const p3 = new THREE.Vector3();
const s3 = new THREE.Vector3();

/** maple leaves turning as they fall */
export class Leaves {
  readonly mesh: THREE.InstancedMesh;
  private readonly box: Box;
  private readonly size: number;

  constructor(n: number, box: Box, size: number, order = 20, colors = ['#c42a26', '#8e1624', '#e2662a', '#5e0f2c']) {
    this.box = box;
    this.size = size;
    const shape = new THREE.Shape();
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? 0.42 : 1;
      if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    this.mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i, c.set(colors[i % colors.length]));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  /** `t` in s; with `still` 0 they hang where they are. `flow`: how far the ground has moved toward the eye */
  update(t: number, still: number, flow = 0) {
    const { lo, hi } = this.box;
    const depth = hi[2] - lo[2];
    const wide = hi[0] - lo[0];
    for (let i = 0; i < this.mesh.count; i++) {
      const u = (at(i, 2) + t * still * (0.05 + 0.05 * at(i, 4))) % 1;
      q4.setFromEuler(e4.set(t * (0.7 + at(i, 5)) * still + i, t * 0.9 * still + i * 2, i));
      const k = this.size * (1 + at(i, 6));
      p3.set(lo[0] + wide * at(i, 1) + wide * (0.05 * Math.sin(t * still * 1.2 + i) - u * 0.12), hi[1] + (lo[1] - hi[1]) * u, lo[2] + ((at(i, 3) * depth + flow) % depth));
      this.mesh.setMatrixAt(i, m4.compose(p3, q4, s3.set(k, k, k)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** sparks and small fox fires rising */
export class Sparks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(n: number, box: Box, size: number, blue = 0.28, order = 21) {
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([at(i, 1), at(i, 2), at(i, 3)], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, size: { value: 1 }, lo: { value: new THREE.Vector3(...box.lo) }, hi: { value: new THREE.Vector3(...box.hi) }, grain: { value: size }, blue: { value: blue } },
      vertexShader: `uniform float time,size,grain,blue; uniform vec3 lo,hi; varying float a; varying float k;
        void main(){ vec3 p=position; float u=fract(p.y+time*(.03+.05*p.z)); vec3 q=vec3(mix(lo.x,hi.x,p.x)+grain*4.*sin(time*1.3+p.z*40.),mix(lo.y,hi.y,u),mix(lo.z,hi.z,p.z));
        a=smoothstep(0.,.15,u)*smoothstep(1.,.5,u)*(.55+.45*sin(time*(3.+4.*p.x)+p.y*60.)); k=step(1.-blue,p.x);
        vec4 v=modelViewMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; gl_PointSize=min(size*.06,size*grain*(.6+1.5*p.z*p.z)*(1.+k)/-v.z*2.); }`,
      fragmentShader: `varying float a,k; void main(){ float r=length(gl_PointCoord-.5)*2.; float g=smoothstep(1.,0.,r); g=g*g*.5+smoothstep(.45,.1,r)*.9; gl_FragColor=vec4(mix(vec3(1.,.42,.1),vec3(.25,.75,1.),k),g*max(0.,a));
        #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = order;
  }

  update(t: number, height: number) {
    this.points.material.uniforms.time.value = t;
    this.points.material.uniforms.size.value = height;
  }
}

/** paper lanterns: ribbed, bright in the middle, with black caps; and the light round each */
export class Lanterns {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly halos: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly count: number;

  constructor(n: number, order: number, fogFar: number, fog: string) {
    this.count = n;
    const line = [[0.42, -1.12], [0.42, -1], [0.72, -0.86], [0.95, -0.5], [1, 0], [0.95, 0.5], [0.72, 0.86], [0.42, 1], [0.42, 1.12]].map(([x, y]) => new THREE.Vector2(x, y));
    const uniforms = { time: { value: 0 }, fog: { value: new THREE.Color(fog) }, far: { value: fogFar }, map: { value: glowMap() } };
    this.mesh = new THREE.InstancedMesh(new THREE.LatheGeometry(line, 14), new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: 'varying float y,f,d; void main(){ y=position.y; mat4 m=modelViewMatrix*instanceMatrix; vec4 p=m*vec4(position,1.); vec3 n=normalize(mat3(m)*vec3(position.x,position.y*.5,position.z)); f=abs(dot(n,normalize(-p.xyz))); d=-p.z; gl_Position=projectionMatrix*p; }',
      fragmentShader: `uniform float time,far; uniform vec3 fog; varying float y,f,d;
        void main(){ vec3 c=mix(vec3(.42,.02,.02),vec3(.95,.13,.03),smoothstep(.2,.45,f)); c=mix(c,vec3(1.,.46,.12),smoothstep(.55,.75,f)*smoothstep(.95,.3,abs(y+.15)));
        c=mix(c,vec3(1.,.82,.45),smoothstep(.82,.97,f)*smoothstep(.6,.1,abs(y+.2)));
        float rib=abs(fract(y*4.5)-.5)*2.; c*=1.-.45*smoothstep(.75,.95,rib);
        c=mix(c,vec3(.03,.012,.02),step(.97,abs(y))); c=mix(vec3(.05,.01,.02),c,smoothstep(.06,.2,f));
        gl_FragColor=vec4(mix(c,fog,.8*smoothstep(far*.35,far,d)),1.);
        #include <colorspace_fragment>
        }`,
    }), n);
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      // always turned to the eye
      vertexShader: 'varying vec2 vUv; varying float d; void main(){ vUv=uv; vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float k=length(instanceMatrix[1].xyz); p.xy+=position.xy*k*6.; d=-p.z; gl_Position=projectionMatrix*p; }',
      fragmentShader: `uniform sampler2D map; uniform float time,far; varying vec2 vUv; varying float d;
        void main(){ float a=texture2D(map,vUv).a; gl_FragColor=vec4(vec3(1.,.36,.1)*a*a*(.42+.04*sin(time*9.+d*3.))*smoothstep(far,far*.3,d),1.);
        #include <colorspace_fragment>
        }`,
    }), n);
    for (const m of [this.mesh, this.halos]) m.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.halos.renderOrder = order + 1;
  }

  /** `swing` in rad */
  place(i: number, x: number, y: number, z: number, r: number, swing: number) {
    // it hangs from a point above its cap
    const drop = r * 1.75;
    q4.setFromEuler(e4.set(0, i, swing));
    m4.compose(p3.set(x + Math.sin(swing) * drop, y - Math.cos(swing) * drop, z), q4, s3.set(r, r * 1.12, r));
    this.mesh.setMatrixAt(i, m4);
    this.halos.setMatrixAt(i, m4);
  }

  update(t: number) {
    this.mesh.material.uniforms.time.value = t;
    this.mesh.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true;
  }
}
