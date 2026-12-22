/**
 * The AT's picture (docs/specs/presentation.md): a trestle through a vast cave toward one giant ruby, the hero of the screen.
 * One light model for everything: warm lanterns along the bridge, the strong light of the stone ahead, a cool fill, coloured depth.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BgParams } from './bg.ts';

/** length of one bay of the bridge */
const pitch = 2.8;
const BAYS = 14;
/** where the stone hangs */
const HERO = new THREE.Vector3(0, 1.6, -14.5);

let rock: THREE.Texture | null = null;
/** the rock's picture (public/lcd/mine-rock.webp); without it the cave is plain grey */
export async function loadRock(base = './lcd/'): Promise<void> {
  try {
    rock = await new THREE.TextureLoader().loadAsync(base + 'mine-rock.webp');
  } catch {
    return;
  }
  rock.colorSpace = THREE.SRGBColorSpace;
  rock.wrapS = rock.wrapT = THREE.RepeatWrapping;
  rock.anisotropy = 4;
}

/** a fixed scatter, the same on every run */
const at = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const K = { rock: 0, brass: 1, ruby: 2, lamp: 3, wood: 4, steel: 5, hero: 9 };
function put(list: THREE.BufferGeometry[], src: THREE.BufferGeometry, kind: number, x = 0, y = 0, z = 0, unrolled = false) {
  const g = src.index ? src.toNonIndexed() : src;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  g.translate(x, y, z);
  // where the rock's picture lies: over each flat side of the wood, unrolled around the cave
  const uv = g.attributes.uv as THREE.BufferAttribute;
  if (kind === K.wood || (kind === K.rock && !unrolled)) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const k = kind === K.wood ? 0.5 : 0.26;
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
      if (a >= b && a >= c) uv.setXY(i, p.getZ(i) * k, p.getY(i) * k);
      else if (b >= c) uv.setXY(i, p.getX(i) * k, p.getZ(i) * k);
      else uv.setXY(i, p.getX(i) * k, p.getY(i) * k);
    }
  }
  g.setAttribute('surface', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(kind), 1));
  list.push(g);
}

/** a pointed six-sided crystal standing on y = 0 */
function crystal(r: number, h: number, tip = 0.34) {
  const g = new THREE.CylinderGeometry(r * 0.92, r * 0.7, h * (1 - tip), 6, 1).toNonIndexed();
  g.translate(0, (h * (1 - tip)) / 2, 0);
  const c = new THREE.ConeGeometry(r * 0.92, h * tip, 6, 1).toNonIndexed();
  c.translate(0, h * (1 - tip) + (h * tip) / 2, 0);
  const m = mergeGeometries([g, c]);
  m.computeVertexNormals();
  return m;
}

/** one bay of the trestle: sleepers, rails, railing, a lantern on each side */
function trestle() {
  const l: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) put(l, new THREE.BoxGeometry(2.5 + 0.2 * at(i, 1), 0.12, 0.24).rotateY(0.03 * (at(i, 2) - 0.5)), K.wood, 0, -1.5, ((i - 2.5) * pitch) / 6);
  for (const s of [-1, 1]) {
    put(l, new THREE.BoxGeometry(0.05, 0.1, pitch), K.steel, s * 0.72, -1.39, 0);
    put(l, new THREE.BoxGeometry(0.11, 0.035, pitch), K.steel, s * 0.72, -1.33, 0);
    put(l, new THREE.BoxGeometry(0.2, 0.26, pitch), K.wood, s * 1.12, -1.68, 0);
    put(l, new THREE.BoxGeometry(0.14, 1.5, 0.14), K.wood, s * 1.62, -1, 0);
    put(l, new THREE.BoxGeometry(0.07, 0.07, pitch), K.wood, s * 1.62, -0.55, 0);
    put(l, new THREE.CylinderGeometry(0.018, 0.018, pitch, 5).rotateX(Math.PI / 2), K.brass, s * 1.62, -0.92, 0);
    put(l, new THREE.BoxGeometry(0.17, 0.05, 0.17), K.brass, s * 1.62, -0.24, 0);
    put(l, new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8), K.lamp, s * 1.62, -0.1, 0);
    put(l, new THREE.ConeGeometry(0.13, 0.1, 8), K.brass, s * 1.62, 0.05, 0);
    put(l, new THREE.BoxGeometry(0.12, 5, 0.12).rotateZ(s * 0.18), K.wood, s * 1.6, -4.2, 0);
  }
  return mergeGeometries(l);
}

/** the giant ruby: a cluster around one tall crystal, pointed at both ends, and its gold rings */
function hero() {
  const stone: THREE.BufferGeometry[] = [];
  put(stone, crystal(1.5, 4.6), K.hero);
  put(stone, crystal(1.5, 3.4).rotateX(Math.PI), K.hero);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.399;
    const up = i % 3 ? 1 : -1;
    const h = 1.7 + 1.5 * at(i, 3);
    put(stone, crystal(0.36 + 0.34 * at(i, 4), h).rotateX(up > 0 ? 0.55 + 0.4 * at(i, 5) : Math.PI - 0.6).rotateY(a), K.hero, Math.sin(a) * 0.7, 0.2 * up, Math.cos(a) * 0.7);
  }
  const rings: THREE.BufferGeometry[] = [];
  const ring = (r: number, tube: number, teeth: number) => {
    const p: THREE.BufferGeometry[] = [];
    put(p, new THREE.TorusGeometry(r, tube, 8, 96), K.brass);
    put(p, new THREE.TorusGeometry(r * 0.93, tube * 0.45, 6, 96), K.lamp);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      put(p, new THREE.BoxGeometry(tube * 3.4, tube * 2.2, tube * 1.6).rotateZ(a), K.brass, Math.cos(a) * (r + tube * 1.6), Math.sin(a) * (r + tube * 1.6), 0);
    }
    return mergeGeometries(p);
  };
  rings.push(ring(4.3, 0.12, 36), ring(3.35, 0.075, 0));
  return { stone: mergeGeometries(stone), rings };
}

/** a stretch of cave wall, `len` long and seamless along z, displaced by turning noise */
function caveWall(len: number) {
  const nu = 46;
  const nv = 40;
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const v = p.getY(i) + 0.5;
    const a = -Math.PI / 2 + v * Math.PI * 2;
    const z = -u * len;
    const w = (z / len) * Math.PI * 2;
    const n = 1.5 * Math.sin(a * 3 + 1.4 * Math.sin(w)) + 0.9 * Math.sin(a * 7 + w * 2) + 0.7 * Math.sin(a * 13 - w * 3) + 0.45 * Math.sin(a * 23 + w * 5) + 0.8 * Math.sin(w * 2 + a * 2);
    const r = 11.5 + n;
    p.setXYZ(i, Math.cos(a) * r * 1.15, Math.sin(a) * r * (Math.sin(a) < 0 ? 0.95 : 0.72) + 1.5, z);
  }
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  const list: THREE.BufferGeometry[] = [];
  // three turns of the picture along the stretch and seven around: it meets itself on every side
  for (let i = 0; i < f.attributes.uv.count; i++) f.attributes.uv.setXY(i, f.attributes.uv.getX(i) * 3, f.attributes.uv.getY(i) * 7);
  put(list, f, K.rock, 0, 0, 0, true);
  // stones and hanging rock grown on the wall
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const y = -3.4 + 7 * at(i, 1);
    const x = s * (8.6 + 1.6 * at(i, 2) - 0.12 * y * y * 0.4);
    const r = 0.16 + 0.24 * at(i, 6);
    put(list, crystal(r, r * (4 + 3 * at(i, 5))).rotateZ(s * (0.5 + 0.8 * at(i, 4))).rotateY(at(i, 7)), K.ruby, x, y, -len * at(i, 3));
  }
  for (let i = 0; i < 12; i++) {
    const h = 1.2 + 2.6 * at(i, 11);
    const c = new THREE.ConeGeometry(0.3 + 0.4 * at(i, 12), h, 7, 1).rotateX(Math.PI).toNonIndexed();
    c.computeVertexNormals();
    put(list, c, K.rock, -7 + 14 * at(i, 13), 8.4 - h / 2, -len * at(i, 14));
  }
  return mergeGeometries(list);
}

const HEAD = /* glsl */ `
uniform mat4 vp; uniform vec3 eye;
uniform float time, travel, impact, dark, flash;
uniform sampler2D rock;
uniform vec3 sun, sunColor, fogNear, fogFar, fill, gem;
uniform float lampX, lampY, lampPower, fogStart, fogEnd;
const float PITCH=${pitch.toFixed(2)};`;

const VERT = HEAD + /* glsl */ `
attribute float surface;
uniform float span, back; uniform mat4 model;
varying vec3 pos, N0; varying float sort; varying vec3 loc; varying vec2 onRock;
void main(){
  onRock=uv;
  sort=surface; vec3 v=(model*vec4(position,1.)).xyz; N0=mat3(model)*normal; loc=position;
  #ifdef USE_INSTANCING
  // the nearest first, so that what it hides is never shaded
  float d=mod(-travel,span)+float(gl_InstanceID)*span-span*back;
  v.z-=d;
  #endif
  pos=v;
  gl_Position=vp*vec4(v,1.);
}`;

const FRAG = HEAD + /* glsl */ `
varying vec3 pos, N0; varying float sort; varying vec3 loc; varying vec2 onRock;
vec3 stone(vec2 uv){ return texture2D(rock,uv).rgb; }
float bump(vec2 uv){ return texture2D(rock,uv,1.6).g; }
void main(){
  // rounded: some GPUs interpolate even a constant inexactly
  float kind=floor(sort+.5);
  vec3 N=normalize(N0), V=normalize(eye-pos);
  if(dot(N,V)<0.) N=-N;
  bool rocky=kind<.5||kind==4.;
  vec3 alb; float metal=0.;
  // the bumps come from the picture's own brightness
  if(rocky){
    vec3 t=stone(onRock);
    alb=t*(.55+1.5*stone(onRock*3.7+.3).g);
    float h=bump(onRock);
    vec3 dx=dFdx(pos), dy=dFdy(pos); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1);
    vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
    N=normalize(abs(det)*N-(kind==4.?.4:2.2)*grad/(1.+.12*length(pos-eye)));
    if(kind==4.) alb=alb*vec3(1.25,.82,.55)*.9;
  } else if(kind==1.){ alb=vec3(.86,.47,.13); metal=1.; }
  else if(kind==5.){ alb=vec3(.27,.25,.29); metal=1.; }
  else alb=gem;
  if(metal>.5){ float worn=stone(loc.xy*.6+loc.z*.5).g; alb*=.35+1.5*worn; N=normalize(N+.35*(worn-.35)*vec3(.5,1.,.3)); }
  vec3 c=vec3(0.), R=reflect(-V,N);
  // cool light from above, so that the shadows are blue and never black
  c+=alb*fill*(.55+.45*N.y);
  // the two nearest lanterns of this side
  float base=mod(-travel,PITCH)-PITCH*.6; float n0=floor((-pos.z-base)/PITCH);
  for(int k=0;k<2;k++){
    vec3 l=vec3(pos.x<0.?-lampX:lampX,lampY,-(base+(n0+float(k))*PITCH));
    vec3 d=l-pos; float r2=dot(d,d); vec3 L=d*inversesqrt(r2);
    float fl=1.+.09*sin(time*9.+l.x*4.+floor((l.z-travel)/PITCH+.5)*2.4);
    vec3 e=vec3(1.,.5,.17)*lampPower*fl/(.35+r2);
    float df=max(0.,dot(N,L));
    float sp=pow(max(0.,dot(R,L)),metal>.5?22.:14.);
    c+=e*(alb*df*(1.-.7*metal)+ (metal>.5?alb*1.6:vec3(.05))*sp);
  }
  // the light ahead
  {
    vec3 d=sun-pos; float r2=dot(d,d); vec3 L=d*inversesqrt(r2);
    vec3 e=sunColor*(1.+.5*impact)*60./(60.+r2);
    c+=e*alb*max(0.,dot(N,L))*(1.-.6*metal);
    c+=e*(metal>.5?alb*1.5:vec3(.05))*pow(max(0.,dot(R,L)),metal>.5?34.:26.);
    c+=e*.4*pow(1.-max(0.,dot(N,V)),4.)*max(0.,dot(L,-V)*.5+.5)*(rocky?alb*2.4:vec3(1.));
  }
  if(metal>.5) c+=alb*(.03+.5*smoothstep(.1,.5,R.y)*smoothstep(.95,.5,R.y))*mix(vec3(.5,.55,1.),sunColor*.6,smoothstep(.2,-.8,R.z));
  if(kind==2.||kind==9.){
    // stones carry the light inside them
    float f=pow(1.-max(0.,dot(N,V)),2.);
    vec3 thru=refract(-V,N,.62);
    float inner=.5+.5*sin(dot(thru,vec3(7.,11.,5.))*2.2+dot(loc,vec3(1.7,2.3,1.1))*1.4+(kind==9.?time*.5:0.));
    float vein=smoothstep(.62,1.,.5+.5*sin(dot(thru,vec3(17.,5.,13.))+loc.y*3.));
    float crackle=stone(loc.xy*.31+thru.xy*.35+loc.z*.2).g;
    inner*=.45+1.5*crackle; vein*=.5+1.4*crackle;
    float g=kind==9.?.8+.7*impact+.12*sin(time*1.7):.6;
    c=c*.35+gem*(.11+inner*inner*g)+(gem*1.1+vec3(.25,.11,.02))*vein*g*.5;
    c+=(gem*1.1+vec3(.15,.08,.03))*f*(kind==9.?.9:.35);
    vec3 h=normalize(vec3(.4*sin(time*.4),.8,.5));
    c+=vec3(1.,.62,.5)*(pow(max(0.,dot(R,h)),60.)*.45+.4*step(.86,.5+.5*sin(dot(R,vec3(9.,13.,7.))))*f);
    if(kind==9.) c+=(gem*1.1+vec3(.2,.15,.03))*exp(-2.2*abs(loc.x)-2.2*abs(loc.z))*(.5+.6*impact);
  }
  if(kind==3.) c=vec3(3.2,1.75,.62);
  float dist=length(pos-eye);
  float fg=smoothstep(fogStart,fogEnd,dist);
  vec2 dir=normalize(pos-eye).xy-normalize(sun-eye).xy;
  vec3 haze=mix(fogFar,fogNear,smoothstep(.0,.75,length(dir)));
  c=mix(c,haze,fg*(kind==9.||kind==3.?.25:1.));
  // filmic shoulder: bright parts keep their colour
  c=c*(1.-dark)+gem*flash*.9;
  c=(c*(2.2*c+.05))/(c*(2.*c+.55)+.12);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;

const SPRITE_V = HEAD + /* glsl */ `
uniform float px; uniform vec3 box; attribute vec4 seed; varying float a, k;
void main(){
  // embers rise and drift; every seventh is a large soft light near the lens
  float big=step(.86,seed.w);
  float d=mod(seed.z*box.z-travel*.9,box.z);
  float u=fract(seed.y+time*(.03+.07*seed.x));
  vec3 p=vec3((seed.x-.5)*box.x+.35*sin(time*.9+seed.w*40.),(u-.4)*box.y+.2*sin(time*1.7+seed.x*30.),-d);
  gl_Position=vp*vec4(p,1.);
  a=smoothstep(0.,.12,u)*smoothstep(1.,.7,u)*smoothstep(box.z,box.z*.6,d)*smoothstep(.5,1.6,d)*(.6+.4*sin(time*(4.+6.*seed.x)+seed.y*50.));
  a*=mix(1.,.2,big); k=big;
  gl_PointSize=clamp(px*mix(.022,.12,big)*(.6+.8*seed.y)/gl_Position.w*6.,1.5,px*.16);
}`;
const SPRITE_F = /* glsl */ `
uniform float dark; varying float a,k;
void main(){ float r=length(gl_PointCoord-.5)*2.; float g=k>.5?smoothstep(1.,.86,r)*(.55+.45*r):pow(max(0.,1.-r),2.)*1.1+smoothstep(.4,.1,r);
  gl_FragColor=vec4(mix(vec3(1.,.42,.1),vec3(1.,.8,.4),smoothstep(.5,0.,r)),g*a*(1.-dark));
  #include <colorspace_fragment>
}`;

/** soft light around every lantern */
const LAMP_V = HEAD + /* glsl */ `
uniform float px; attribute vec2 seed; varying float a;
void main(){
  float d=mod(seed.y*PITCH-travel,PITCH*${BAYS.toFixed(1)})-PITCH*.6;
  vec4 p=vp*vec4(seed.x*lampX,lampY,-d,1.); gl_Position=p;
  a=smoothstep(.6,2.5,d)*smoothstep(34.,16.,d)*(1.+.12*sin(time*9.+seed.x*4.+seed.y*2.4));
  gl_PointSize=min(px*1.5*sqrt(lampPower/4.)/p.w,px*.6);
}`;
const LAMP_F = /* glsl */ `
uniform float dark; varying float a;
void main(){ float r=length(gl_PointCoord-.5)*2.; float g=.5*pow(max(0.,1.-r),3.)+.25*exp(-r*9.);
  gl_FragColor=vec4(vec3(1.,.5,.16)*1.5,g*a*(1.-dark));
  #include <colorspace_fragment>
}`;

/** light shafts and falling gold, on sheets that face the camera */
const BEAM_V = HEAD + 'uniform vec3 mid; uniform vec2 size; varying vec2 u; void main(){u=uv; gl_Position=vp*vec4(mid+vec3(position.xy*size,0.),1.);}';
const BEAM_F = HEAD + /* glsl */ `
uniform float mode; varying vec2 u;
uniform sampler2D dots;
// noise read between random dots: far cheaper than computing it at every pixel
float n(vec2 p){ return texture2D(dots,p/64.).r; }
void main(){
  vec3 c; float a;
  if(mode<.5){
    vec2 p=(u-.5)*2.; float r=length(p), an=atan(p.y,p.x);
    // seamless around the circle: noise read on a ring
    vec2 o=vec2(cos(an),sin(an));
    float s=n(o*5.+time*.12)*n(o*11.-time*.09+7.);
    a=smoothstep(1.,.05,r)*(smoothstep(.12,.5,s)*.6+.32*exp(-r*5.))+.5*impact*exp(-60.*(r-(1.-impact)*.8)*(r-(1.-impact)*.8));
    a+=.9*exp(-r*r*26.);
    c=sunColor*.5;
  } else {
    float s=n(vec2(u.x*26.,u.y*3.+time*1.6))*.6+n(vec2(u.x*70.,u.y*9.+time*3.4))*.6;
    a=pow(s,3.5)*pow(sin(u.x*3.1416),2.5)*smoothstep(1.,.9,u.y)*smoothstep(.0,.25,u.y);
    c=vec3(1.7,.95,.3);
  }
  gl_FragColor=vec4(c,a*(1.-dark));
  #include <colorspace_fragment>
}`;

/** 64 x 64 random dots, seamless */
function randomDots(): THREE.DataTexture {
  const t = new THREE.DataTexture(Uint8Array.from({ length: 4096 }, (_, i) => 255 * at(i % 64, 31 + (i >> 6))), 64, 64, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function cavern(aspect: number, height: number) {
  const cam = new THREE.PerspectiveCamera(58, aspect, 0.1, 80);
  const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  const u = {
    vp: { value: new THREE.Matrix4() }, eye: v3(), time: { value: 0 }, travel: { value: 0 }, impact: { value: 0 }, dark: { value: 0 }, flash: { value: 0 },
    rock: { value: rock ?? new THREE.DataTexture(new Uint8Array([90, 86, 80, 255]), 1, 1) },
    gem: v3(), sun: { value: HERO }, sunColor: v3(), fogNear: v3(0.012, 0.016, 0.06), fogFar: v3(), fill: v3(),
    lampX: { value: 1.62 }, lampY: { value: -0.1 }, lampPower: { value: 1.7 }, fogStart: { value: 7 }, fogEnd: { value: 40 },
  };
  if (!rock) u.rock.value.needsUpdate = true;
  const dots = { value: randomDots() };
  const root = new THREE.Group();
  /** `count` copies, `span` apart along the way; returns where it stands */
  const solid = (geo: THREE.BufferGeometry, count: number, span: number) => {
    const own = { ...u, span: { value: span }, back: { value: span > pitch ? 1 : 0.6 }, model: { value: new THREE.Matrix4() } };
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: own, side: THREE.DoubleSide });
    const mesh = count > 1 ? new THREE.InstancedMesh(geo, m, count) : new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -40;
    root.add(mesh);
    return own.model.value;
  };
  const light = (vertexShader: string, fragmentShader: string, own: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...u, ...own }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const add = (o: THREE.Object3D, order: number) => {
    o.frustumCulled = false;
    o.renderOrder = order;
    root.add(o);
  };
  const sheet = (mode: number, mid: THREE.Vector3, w: number, h: number, order: number) =>
    add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), light(BEAM_V, BEAM_F, { dots, mode: { value: mode }, mid: { value: mid }, size: { value: new THREE.Vector2(w, h) } })), order);

  const h = hero();
  solid(trestle(), BAYS, pitch);
  const stone = solid(h.stone, 1, 0);
  const rings = h.rings.map((r) => solid(r, 1, 0));
  // loose stones drifting past the bridge
  const shards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const g = new THREE.OctahedronGeometry(0.09 + 0.15 * at(i, 21)).scale(1, 1.6, 1).rotateX(at(i, 22) * 3).rotateZ(at(i, 23) * 3).toNonIndexed();
    g.computeVertexNormals();
    put(shards, g, K.ruby, (i % 2 ? 1 : -1) * (3.4 + 3.6 * at(i, 24)), -1.6 + 4.6 * at(i, 25), -22 * at(i, 26));
  }
  solid(mergeGeometries(shards), 2, 22);
  solid(caveWall(22), 3, 22);
  sheet(0, new THREE.Vector3(0, HERO.y, HERO.z - 3), 27, 27, -38);
  for (const [x, z, w] of [[-7.4, -21, 1.9], [8.6, -25, 2.6], [-11.5, -29, 2.2]]) sheet(1, new THREE.Vector3(x, 1.5, z), w, 15, -37);
  const points = (seeds: number[][], m: THREE.ShaderMaterial, order: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds.length * 3), 3));
    g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(seeds.flat()), seeds[0].length));
    add(new THREE.Points(g, m), order);
  };
  points(Array.from({ length: BAYS * 2 }, (_, i) => [i % 2 ? 1 : -1, i >> 1]), light(LAMP_V, LAMP_F, { px: { value: height } }), -35);
  points(Array.from({ length: 300 }, (_, i) => [at(i, 1), at(i, 2), at(i, 3), at(i, 4)]), light(SPRITE_V, SPRITE_F, { px: { value: height }, box: v3(15, 9, 20) }), -30);

  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ahead = new THREE.Vector3();
  const shift = new THREE.Matrix4();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  /** 0 = the ride, 1 = the last games of a set: the lanterns sink and the view closes in on the stone */
  let tense = 0;
  let last = -1;
  return {
    mesh: root,
    update(t: number, distance: number, p: BgParams, shake: THREE.Vector2) {
      const s = t / 1000;
      const dt = last < 0 || Math.abs(s - last) > 1 ? 9 : s - last;
      last = s;
      tense += (p.tense - tense) * (1 - Math.exp(-dt / 0.45));
      u.time.value = s;
      u.travel.value = distance;
      u.impact.value = p.impact;
      u.dark.value = p.dark;
      u.flash.value = p.flash;
      // the colours follow the stone of the colour scheme
      const gem = c.setRGB(...p.gem, THREE.SRGBColorSpace);
      u.gem.value.set(gem.r, gem.g, gem.b);
      u.sunColor.value.set(1.1, 0.7, 0.23).addScaledVector(u.gem.value, 2.2 + 0.8 * tense);
      u.fogFar.value.set(0.03, 0.028, 0.04).addScaledVector(u.gem.value, 0.42);
      u.fill.value.set(0.14, 0.24, 0.62).multiplyScalar(1 - 0.45 * tense);
      u.lampPower.value = 1.7 * (1 - 0.6 * tense);
      // the cart leans into slow bends and knocks over the rail joints
      const sway = calm ? 0 : Math.sin(s * 0.37);
      const knock = calm ? 0 : 0.012 * Math.exp(-Math.abs(((distance / pitch) % 1) - 0.5) * 16);
      cam.position.set(0.5 * sway, 0.32 + (calm ? 0 : 0.1 * Math.sin(s * 0.53)) + knock + 0.35 * tense, -3.2 * tense);
      cam.up.set(calm ? 0 : 0.035 * Math.sin(s * 0.37 + 1.2), 1, 0);
      cam.lookAt(ahead.set(calm ? 0 : 0.9 * Math.sin(s * 0.37 + 0.6), 0.75 + 0.35 * tense, -16));
      cam.updateMatrixWorld();
      u.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(shift.makeTranslation(-2 * shake.x, -2 * shake.y, 0));
      u.eye.value.copy(cam.position);
      const y = HERO.y + 0.18 * Math.sin(s * 0.9);
      stone.makeRotationFromEuler(e.set(0.06 * Math.sin(s * 0.7), s * 0.32, 0.1)).setPosition(0, y - 0.3, HERO.z);
      rings[0].makeRotationFromEuler(e.set(0.42, 0.2 * Math.sin(s * 0.3), s * 0.22)).setPosition(0, y, HERO.z);
      rings[1].makeRotationFromEuler(e.set(-0.7, 0.5 + s * 0.27, 0)).setPosition(0, y, HERO.z);
    },
  };
}
