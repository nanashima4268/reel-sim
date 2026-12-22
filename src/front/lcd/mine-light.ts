/**
 * How every room of the mine is lit (cavern.ts, gallery.ts): warm lanterns along the way, one strong light ahead, a cool fill from
 * above, coloured depth; and what they are made of: rock, wood, brass, stones with light inside. All of one shader, so a phone
 * compiles it once and the rooms look like one place. Colours are linear, positions in design units, the camera at the origin.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BgParams } from './bg.ts';

/** length of one bay of the way, a pair of lanterns each */
export const pitch = 2.8;
export const BAYS = 14;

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
export const at = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** what a surface is made of; `azure` is a second stone, `sky` the way out, `face` rock that cracks open */
export const K = { rock: 0, brass: 1, ruby: 2, lamp: 3, wood: 4, steel: 5, floor: 6, azure: 7, sky: 8, hero: 9, face: 10 };
export function put(list: THREE.BufferGeometry[], src: THREE.BufferGeometry, kind: number, x = 0, y = 0, z = 0, unrolled = false) {
  const g = src.index ? src.toNonIndexed() : src;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  g.translate(x, y, z);
  // where the rock's picture lies: over each flat side of the wood, unrolled around the cave
  const uv = g.attributes.uv as THREE.BufferAttribute;
  if (kind === K.wood || kind === K.floor || kind === K.face || (kind === K.rock && !unrolled)) {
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
export function crystal(r: number, h: number, tip = 0.34) {
  const g = new THREE.CylinderGeometry(r * 0.92, r * 0.7, h * (1 - tip), 6, 1).toNonIndexed();
  g.translate(0, (h * (1 - tip)) / 2, 0);
  const c = new THREE.ConeGeometry(r * 0.92, h * tip, 6, 1).toNonIndexed();
  c.translate(0, h * (1 - tip) + (h * tip) / 2, 0);
  const m = mergeGeometries([g, c]);
  m.computeVertexNormals();
  return m;
}

const HEAD = /* glsl */ `
uniform mat4 vp; uniform vec3 eye;
uniform float time, travel, impact, dark, flash;
uniform sampler2D rock;
uniform vec3 sun, sunColor, fogNear, fogFar, fill, gem, azure;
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
uniform float crack, veins, outside; uniform vec3 skyLow, skyHigh; uniform sampler2D dots;
// how far a point is from the nearest break of the rock; 'cell' is the size of the pieces
uniform sampler2D breaks;
float apart(vec2 q, float cell){ return texture2D(breaks,q/(cell*8.)).r*.5*cell; }
vec3 stone(vec2 uv){ return texture2D(rock,uv).rgb; }
float bump(vec2 uv){ return texture2D(rock,uv,1.6).g; }
void main(){
  // rounded: some GPUs interpolate even a constant inexactly
  float kind=floor(sort+.5);
  vec3 N=normalize(N0), V=normalize(eye-pos);
  if(dot(N,V)<0.) N=-N;
  bool rocky=kind<.5||kind==4.||kind==6.||kind==10.;
  float wet=0.; vec3 tint=kind==7.?azure:gem;
  vec3 alb; float metal=0.;
  // the bumps come from the picture's own brightness
  if(rocky){
    vec3 t=stone(onRock);
    alb=t*(.55+1.5*stone(onRock*3.7+.3).g);
    float h=bump(onRock);
    vec3 dx=dFdx(pos), dy=dFdy(pos); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1);
    vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
    N=normalize(abs(det)*N-(kind==4.?.4:kind==6.?1.:2.2)*grad/(1.+.12*length(pos-eye)));
    if(kind==4.) alb=alb*vec3(1.25,.82,.55)*.9;
    if(kind==6.){ wet=smoothstep(.16,.05,h); alb*=1.-.5*wet; }
  } else if(kind==1.){ alb=vec3(.86,.47,.13); metal=1.; }
  else if(kind==5.){ alb=vec3(.27,.25,.29); metal=1.; }
  else alb=tint;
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
    float sp=pow(max(0.,dot(R,L)),metal>.5?22.:14.+50.*wet);
    c+=e*(alb*df*(1.-.7*metal)+ (metal>.5?alb*1.6:vec3(.05+.7*wet))*sp);
  }
  // the light ahead
  {
    vec3 d=sun-pos; float r2=dot(d,d); vec3 L=d*inversesqrt(r2);
    vec3 e=sunColor*(1.+.5*impact)*60./(60.+r2);
    c+=e*alb*max(0.,dot(N,L))*(1.-.6*metal);
    c+=e*(metal>.5?alb*1.5:vec3(.05+.6*wet))*pow(max(0.,dot(R,L)),metal>.5?34.:26.);
    c+=e*.4*pow(1.-max(0.,dot(N,V)),4.)*max(0.,dot(L,-V)*.5+.5)*(rocky?alb*2.4:vec3(1.));
  }
  if(metal>.5) c+=alb*(.03+.5*smoothstep(.1,.5,R.y)*smoothstep(.95,.5,R.y))*mix(vec3(.5,.55,1.),sunColor*.6,smoothstep(.2,-.8,R.z));
  if(kind==2.||kind==9.||kind==7.){
    // stones carry the light inside them
    float f=pow(1.-max(0.,dot(N,V)),2.);
    vec3 thru=refract(-V,N,.62);
    float inner=.5+.5*sin(dot(thru,vec3(7.,11.,5.))*2.2+dot(loc,vec3(1.7,2.3,1.1))*1.4+(kind==9.?time*.5:0.));
    float vein=smoothstep(.62,1.,.5+.5*sin(dot(thru,vec3(17.,5.,13.))+loc.y*3.));
    float crackle=stone(loc.xy*.31+thru.xy*.35+loc.z*.2).g;
    inner*=.45+1.5*crackle; vein*=.5+1.4*crackle;
    float g=kind==9.?.8+.7*impact+.12*sin(time*1.7):.6;
    c=c*.35+tint*(.11+inner*inner*g)+(tint*1.1+vec3(.25,.11,.02))*vein*g*.5;
    c+=(tint*1.1+vec3(.15,.08,.03))*f*(kind==9.?.9:.35);
    vec3 h=normalize(vec3(.4*sin(time*.4),.8,.5));
    c+=vec3(1.,.62,.5)*(pow(max(0.,dot(R,h)),60.)*.45+.4*step(.86,.5+.5*sin(dot(R,vec3(9.,13.,7.))))*f);
    if(kind==9.) c+=(tint*1.1+vec3(.2,.15,.03))*exp(-2.2*abs(loc.x)-2.2*abs(loc.z))*(.5+.6*impact);
  }
  if(kind==10.){
    // cracks open from the middle of the face, with the stone's light behind them
    vec2 q=loc.xy+(alb.rg-.12)*.9; float d1=apart(q,2.1), d2=apart(q+3.1,.85);
    float open=smoothstep(-.05,.35,crack*1.5-length(q-vec2(0.,.4))*.23);
    float wide=.012+.055*open*crack;
    float small=smoothstep(.25,.7,crack)*step(.45,texture2D(dots,loc.xy*.012).r);
    float line=smoothstep(wide*1.5,wide*.5,d1)+.7*smoothstep(wide*.7,wide*.2,d2)*small;
    float glow=exp(-d1*8.)+.4*exp(-d2*14.)*small;
    c*=1.-.55*min(1.,glow*open);
    c+=(gem*2.2+vec3(1.7,.72,.2))*line*open*(.8+.9*impact)+gem*1.5*glow*open*(.6+.8*impact);
    c+=gem*open*.10;
  }
  if(kind<.5&&veins>0.){
    // the upper stage of the deep: the veins in the rock glow and breathe
    float d=apart(onRock*2.+(alb.rg-.12)*.5,1.1);
    c+=(gem*2.6+vec3(.5,.12,.03))*(1.5*smoothstep(.05,.012,d)+.55*exp(-d*9.))*veins*(.7+.3*sin(time*2.2+onRock.x*3.)+.6*impact);
  }
  if(kind==3.) c=vec3(3.2,1.75,.62);
  if(kind==8.){
    // the way out: an evening sky over a ridge
    float y=loc.y*.16+.5; float ridge=.3+.1*sin(loc.x*.9)+.05*sin(loc.x*2.7+1.)+.02*sin(loc.x*7.);
    float cloud=texture2D(dots,vec2(loc.x*.012+time*.0004,loc.y*.05)).r;
    c=mix(skyLow,skyHigh,smoothstep(.25,.95,y))+skyLow*.5*smoothstep(.45,.8,cloud)*smoothstep(.9,.4,y);
    c+=skyLow*1.4*exp(-3.*length(loc.xy-vec2(.6,-.9)));
    c=mix(c,skyLow*.10+skyHigh*.12,smoothstep(.012,-.012,y-ridge)*outside);
    // further in there is no sky, only a glow far down the way
    if(outside<.5) c=skyHigh*.25+skyLow*exp(-1.5*length(loc.xy+vec2(0.,1.3)));
  }
  float dist=length(pos-eye);
  float fg=smoothstep(fogStart,fogEnd,dist);
  vec2 dir=normalize(pos-eye).xy-normalize(sun-eye).xy;
  vec3 haze=mix(fogFar,fogNear,smoothstep(.0,.75,length(dir)));
  c=mix(c,haze,fg*(kind==8.?0.:kind==9.||kind==3.?.25:1.));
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
let dots: THREE.DataTexture | null = null;
function randomDots(): THREE.DataTexture {
  const t = new THREE.DataTexture(Uint8Array.from({ length: 4096 }, (_, i) => 255 * at(i % 64, 31 + (i >> 6))), 64, 64, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let breaks: THREE.DataTexture | null = null;
/** how rock breaks: pieces around scattered middles, 8 x 8 of them, seamless; the value is the distance to the next break (1 = half a piece) */
function brokenRock(): THREE.DataTexture {
  const [N, C] = [256, 8];
  const data = new Uint8Array(N * N);
  const mid = (cx: number, cy: number) => {
    const i = (((cy + C) % C) * C + ((cx + C) % C)) | 0;
    return [cx + 0.12 + 0.76 * at(i, 41), cy + 0.12 + 0.76 * at(i, 42)];
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [px, py] = [(x / N) * C, (y / N) * C];
      const near: number[][] = [];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) near.push(mid(Math.floor(px) + i, Math.floor(py) + j));
      let a = near[0];
      const d2 = (m: number[]) => (m[0] - px) ** 2 + (m[1] - py) ** 2;
      for (const m of near) if (d2(m) < d2(a)) a = m;
      let d = 1;
      // the break between two pieces lies halfway between their middles
      for (const m of near) if (m !== a) d = Math.min(d, (d2(m) - d2(a)) / (2 * Math.hypot(m[0] - a[0], m[1] - a[1])));
      data[y * N + x] = 255 * Math.min(1, d * 2);
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** in place of the rock's picture when it could not be loaded */
function plain(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([90, 86, 80, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** the light, the camera and the makers of one kind of room */
export function mineWorld(fov: number, aspect: number, height: number) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 80);
  const num = (value = 0) => ({ value });
  const vec = () => ({ value: new THREE.Vector3() });
  const u = {
    vp: { value: new THREE.Matrix4() }, eye: vec(), time: num(), travel: num(), impact: num(), dark: num(), flash: num(), crack: num(), veins: num(), outside: num(),
    rock: { value: rock ?? plain() }, dots: { value: (dots ??= randomDots()) }, breaks: { value: (breaks ??= brokenRock()) },
    gem: vec(), azure: vec(), sun: vec(), sunColor: vec(), fogNear: vec(), fogFar: vec(), fill: vec(), skyLow: vec(), skyHigh: vec(),
    lampX: num(3.36), lampY: num(1.58), lampPower: num(1.7), fogStart: num(5), fogEnd: num(30),
  };
  const root = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, order: number, to: THREE.Object3D = root): T => {
    o.frustumCulled = false;
    o.renderOrder = order;
    to.add(o);
    return o;
  };
  const light = (vertexShader: string, fragmentShader: string, own: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...u, ...own }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = (seeds: number[][], m: THREE.ShaderMaterial, order: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds.length * 3), 3));
    g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(seeds.flat()), seeds[0].length));
    return add(new THREE.Points(g, m), order);
  };
  const shift = new THREE.Matrix4();
  const c = new THREE.Color();
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    root, cam, u, calm,
    /** `count` copies, `span` apart along the way; returns where it stands */
    solid(geo: THREE.BufferGeometry, count: number, span: number, to?: THREE.Object3D) {
      const own = { ...u, span: num(span), back: num(span > pitch ? 1 : 0.6), model: { value: new THREE.Matrix4() } };
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: own, side: THREE.DoubleSide });
      add(count > 1 ? new THREE.InstancedMesh(geo, m, count) : new THREE.Mesh(geo, m), -40, to);
      return own.model.value;
    },
    /** a sheet of light facing the camera: 0 = shafts around a middle, 1 = falling gold */
    sheet(mode: number, mid: THREE.Vector3, w: number, h: number, order: number, to?: THREE.Object3D) {
      add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), light(BEAM_V, BEAM_F, { mode: num(mode), mid: { value: mid }, size: { value: new THREE.Vector2(w, h) } })), order, to);
    },
    lanterns: () => points(Array.from({ length: BAYS * 2 }, (_, i) => [i % 2 ? 1 : -1, i >> 1]), light(LAMP_V, LAMP_F, { px: num(height) }), -35),
    embers: (n: number, w: number, h: number) => points(Array.from({ length: n }, (_, i) => [at(i, 1), at(i, 2), at(i, 3), at(i, 4)]), light(SPRITE_V, SPRITE_F, { px: num(height), box: { value: new THREE.Vector3(w, h, 20) } }), -30),
    /** what every room takes from the screen's state */
    moment(s: number, distance: number, p: BgParams) {
      u.time.value = s;
      u.travel.value = distance;
      u.impact.value = p.impact;
      u.dark.value = p.dark;
      u.flash.value = p.flash;
      u.crack.value = p.crack;
      // the colours follow the stone of the colour scheme
      c.setRGB(...p.gem, THREE.SRGBColorSpace);
      u.gem.value.set(c.r, c.g, c.b);
    },
    /** the small jolt of a rail joint */
    knock: (distance: number) => (calm ? 0 : 0.012 * Math.exp(-Math.abs(((distance / pitch) % 1) - 0.5) * 16)),
    /** call once the camera is placed */
    aim(shake: THREE.Vector2) {
      cam.updateMatrixWorld();
      u.vp.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(shift.makeTranslation(-2 * shake.x, -2 * shake.y, 0));
      u.eye.value.copy(cam.position);
    },
  };
}
