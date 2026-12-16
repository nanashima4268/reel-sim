/**
 * Full-screen announcements of the machine #2 LCD: solid letters that move one by one over a field of
 * speed lines and cut-glass facets, with one white flash when they land. Every look is a pure function of
 * the time since the announcement started. Measurements behind it: docs/research/pachinko-visual.md.
 *
 * Positions use the LCD's height as 1, origin at the centre, y up.
 */
import * as THREE from 'three';

/** characters of public/lcd/title-glyphs.webp, in order (tools/lcd-title-glyphs.py) */
const CHARS = '紅玉ラッシュ鉱脈探索発見！継続完走再掘削強共鳴+0123456789G';
const CELL = 256;
const EM = 192;
const COLS = 8;
const ROWS = Math.ceil(CHARS.length / COLS);
/** figures are widened to the proportions of real announcements; the signs beside them stand at half their height (docs/research/lettering.md) */
const build = (c: string): { scale: number; wide: number } =>
  /[0-9]/.test(c) ? { scale: 1.12, wide: 1.24 } : c === '+' ? { scale: 0.62, wide: 1.1 } : c === 'G' ? { scale: 0.54, wide: 1.2 } : { scale: 1, wide: 1 };
/** advance of a character in em */
const advance = (c: string) => (/[0-9+]/.test(c) ? 0.6 : c === 'G' ? 0.72 : c === '！' ? 0.5 : /[ッュ]/.test(c) ? 0.78 : 1) * build(c).scale * build(c).wide;

type V3 = [number, number, number];
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const easeOut3 = (x: number) => 1 - (1 - clamp(x)) ** 3;
const fade = (u: number, k: number) => (u < 0 ? 0 : Math.exp(-u / k));
/** damped spring around 0, starting at 1 */
const spring = (u: number, k = 0.1, f = 30) => (u < 0 ? 0 : Math.exp(-u / k) * Math.cos(u * f));

// ---- glyphs ------------------------------------------------------------------------------------------
let atlas: THREE.DataTexture | null = null;

/** squared distance to the nearest zero of `g`, in place (Felzenszwalb and Huttenlocher) */
function squaredDistance(g: Float32Array, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const line = (start: number, step: number, len: number) => {
    for (let q = 0; q < len; q++) f[q] = g[start + q * step];
    let k = 0;
    v[0] = 0;
    z[0] = -1e12;
    z[1] = 1e12;
    for (let q = 1; q < len; q++) {
      let x: number;
      do x = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (x <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = x;
      z[k + 1] = 1e12;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      g[start + q * step] = f[v[k]] + (q - v[k]) ** 2;
    }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
}

/** Load the letters and turn each into a distance field (em units, negative inside). */
export async function loadTitleGlyphs(base = './lcd/'): Promise<void> {
  if (atlas) return;
  const img = new Image();
  img.src = `${base}title-glyphs.webp`;
  try {
    await img.decode();
  } catch {
    return; // the plain banner is shown instead
  }
  const W = COLS * CELL;
  const H = ROWS * CELL;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const out = new Uint16Array(W * H);
  const outside = new Float32Array(CELL * CELL);
  const inside = new Float32Array(CELL * CELL);
  for (let i = 0; i < CHARS.length; i++) {
    const cx = (i % COLS) * CELL;
    const cy = Math.floor(i / COLS) * CELL;
    const d = g.getImageData(cx, cy, CELL, CELL).data;
    for (let j = 0; j < CELL * CELL; j++) {
      const a = d[j * 4] / 255;
      outside[j] = a <= 0 ? 1e9 : Math.max(0, 0.5 - a) ** 2;
      inside[j] = a >= 1 ? 1e9 : Math.max(0, a - 0.5) ** 2;
    }
    squaredDistance(outside, CELL, CELL);
    squaredDistance(inside, CELL, CELL);
    let s = new Float32Array(CELL * CELL);
    for (let j = 0; j < s.length; j++) s[j] = (Math.sqrt(outside[j]) - Math.sqrt(inside[j])) / EM;
    // two light blurs keep the bevels free of pixel steps
    for (let k = 0; k < 2; k++) {
      const b = new Float32Array(s.length);
      for (let y = 0; y < CELL; y++)
        for (let x = 0; x < CELL; x++) {
          const l = Math.max(0, x - 1);
          const r = Math.min(CELL - 1, x + 1);
          const u = Math.max(0, y - 1) * CELL;
          const m = y * CELL;
          const n = Math.min(CELL - 1, y + 1) * CELL;
          b[m + x] = (s[m + x] * 4 + (s[m + l] + s[m + r] + s[u + x] + s[n + x]) * 2 + s[u + l] + s[u + r] + s[n + l] + s[n + r]) / 16;
        }
      s = b;
    }
    // stored bottom row first, the way the shader reads it
    for (let y = 0; y < CELL; y++)
      for (let x = 0; x < CELL; x++) out[(H - 1 - cy - y) * W + cx + x] = THREE.DataUtils.toHalfFloat(s[y * CELL + x]);
  }
  atlas = new THREE.DataTexture(out, W, H, THREE.RedFormat, THREE.HalfFloatType);
  atlas.minFilter = atlas.magFilter = THREE.LinearFilter;
  atlas.needsUpdate = true;
}

// ---- shaders -----------------------------------------------------------------------------------------
const NOISE = `
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h3(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yxz+19.19);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 spectrum(float h){return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);}
vec3 film(vec3 x){x=max(mix(vec3(dot(x,vec3(.2126,.7152,.0722))),x,1.22),0.)*.5;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 turnHue(vec3 c,float a){vec3 k=vec3(.57735);a*=6.28318;return clamp(c*cos(a)+cross(k,c)*sin(a)+k*dot(k,c)*(1.-cos(a)),0.,1.);}`;

const FIELD = `
varying vec2 q;
uniform float t,speed,rain,lines,ex,alpha,edge,shift,ink;
uniform vec3 A,B,C;
${NOISE}
void main(){
  vec2 d=q;
  float r=length(d)+1e-3;
  vec3 c=A*.35*(1.-.5*r)*(1.-.55*lines);
  float a=atan(d.y,d.x)/6.28318+.5;
  vec3 s=vec3(0.);
  for(int k=0;k<3;k++){
    float fk=float(k),n=floor(46.*pow(1.9,fk)),id=floor(a*n),h=h1(id+fk*57.);
    float x=fract(log(r)*(.45+.5*h)-t*speed*(.9+1.5*h)+h*9.);
    float w=smoothstep(.48,.12,abs(fract(a*n)-.5));
    vec3 cc=mix(mix(B,C,h1(id+3.)),spectrum(a*2.+log(r)*.25-t*.22+h*.12)*1.15,rain);
    s+=step(.38,h)*w*smoothstep(0.,.12,x)*smoothstep(1.,.35,x)*cc*smoothstep(.06,.62,r)*.95;
  }
  c+=lines*s;
  // cut-glass facets that catch the light one after another
  vec2 g=d*mat2(.97,.24,-.24,.97)*6.5+vec2(t*.10,t*.06);
  g.x+=g.y*.5;
  vec2 i=floor(g),f=fract(g);
  float up=step(1.,f.x+f.y),n=h3(vec3(i,up+2.)),m=h3(vec3(i,up+11.));
  float glint=pow(.5+.5*sin(n*40.+t*(1.6+m*2.)+d.x*4.-d.y*3.),7.);
  float e=min(min(f.x,f.y),min(min(1.-f.x,1.-f.y),abs(f.x+f.y-1.)*.7));
  vec3 cc=mix(mix(B,C,m),spectrum(n*.35+d.x*.3-t*.15),rain);
  c+=lines*.55*(cc*glint*1.1+cc*.22*smoothstep(.05,0.,e))*smoothstep(.12,.7,r);
  c+=C*.02/(r*r+.02)*lines;
  c*=1.-.6*smoothstep(.25,.75,length(d*vec2(.8,1.)));
  c=film(c*ex);
  if(shift>0.)c=turnHue(c,shift);
  gl_FragColor=vec4(c*(1.-ink),alpha*mix(1.,smoothstep(.36,.80,length(d*vec2(.85,1.1))),edge));
  #include <colorspace_fragment>
}`;

const LETTER = `
varying vec2 q;
uniform sampler2D glyphs;
uniform vec2 cell,stretch;
uniform vec3 pos,ang,tint,halo;
uniform float size,heat,sweep,kind,t,hueAt,alpha,ex,shift,ink;
${NOISE}
const float RIM=.026,DEPTH=.22,EYE=1.6;
const vec2 GRID=vec2(${COLS}.,${ROWS}.);
const float SPAN=${(CELL / EM).toFixed(5)};
float field(vec2 p){
  vec2 u=p/SPAN+.5,k=clamp(u,.006,.994);
  return texture2D(glyphs,(cell+k)/GRID).r+length(u-k)*SPAN;
}
mat3 turn(vec3 a){float cx=cos(a.x),sx=sin(a.x),cy=cos(a.y),sy=sin(a.y),cz=cos(a.z),sz=sin(a.z);
  return mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy)*mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx)*mat3(cz,sz,0.,-sz,cz,0.,0.,0.,1.);}
// the studio the metal reflects: dark floor, bright horizon, two softboxes, and a strip light that sweeps across
float studio(vec3 r,float sw){float y=r.y;
  float e=mix(.05,.32,smoothstep(-.9,-.12,y));
  e+=.95*smoothstep(-.13,-.04,y)*(1.-smoothstep(-.02,.5,y)*.72);
  e+=1.5*smoothstep(.10,0.,abs(y-.52+.25*r.x))+.8*smoothstep(.16,0.,abs(r.x-.62));
  return e+5.*smoothstep(.10,0.,abs(r.x+.35*y-sw));}
// 0 gold, 1 spectrum, 2 enamel in tint
vec3 metal(float e,vec2 p){
  if(kind<.5)return mix(vec3(.42,.06,0.),vec3(1.5,.66,.06),smoothstep(.05,.85,e))*(.12+e*1.05)+vec3(1.,.86,.55)*max(0.,e-.95)*1.5;
  if(kind<1.5)return spectrum(hueAt+p.x*.45+p.y*.40-t*.45)*(.30+1.25*e)+vec3(.16)*pow(min(e,2.5),3.);
  return tint*(.18+1.15*e)+vec3(1.,.85,.75)*pow(min(e,2.5),3.)*.12;}
void main(){
  mat3 M=turn(ang);
  vec3 O=(vec3(0.,0.,EYE)-pos)*M/size,D=vec3(q,-EYE)*M/size;
  O.xy/=stretch;D.xy/=stretch;
  float t0=-O.z/D.z;
  if(t0<0.)discard;
  vec2 p=O.xy+D.xy*t0;
  float s=field(p);
  vec3 V=normalize(D),c=vec3(0.);
  vec2 ph=p;
  int hit=-1;
  float wall=0.;
  if(s<RIM+DEPTH*2.){
    for(int i=0;i<14;i++){
      vec2 pi=O.xy+D.xy*((-DEPTH*float(i)/13.-O.z)/D.z);
      if(field(pi)<RIM){hit=i;ph=pi;break;}
    }
    if(hit>0){ // close in on the side wall, so that it has no steps
      float lo=float(hit)-1.,hi=float(hit);
      for(int i=0;i<5;i++){
        float m=(lo+hi)*.5;
        vec2 pi=O.xy+D.xy*((-DEPTH*m/13.-O.z)/D.z);
        if(field(pi)<RIM){hi=m;ph=pi;}else lo=m;
      }
      wall=hi/13.;
    }
  }
  float a=0.;
  if(hit>=0){
    const float w=.011;
    vec2 g=vec2(field(ph+vec2(w,0.))-field(ph-vec2(w,0.)),field(ph+vec2(0.,w))-field(ph-vec2(0.,w)))/(2.*w);
    a=1.;
    if(hit==0){
      if(s<0.){
        // a bevelled face with a raised inner plate
        float k=-s/.032,sl=k<1.?1.05:(k<1.35?-.7:0.);
        sl=mix(sl,0.,smoothstep(1.35,1.5,k));
        float e=studio(reflect(V,normalize(vec3(g*sl+ph*vec2(.22,.55),1.))),sweep);
        c=metal(e*(1.+n3(vec3(ph*26.,1.))*.16)+.06*(1.-smoothstep(0.,1.,k)),ph);
        if(k>1.35)c*=mix(.62,1.25,smoothstep(-.6,.5,ph.y*2.2+.15*sin(ph.x*9.)));
      }else if(s<RIM*.5)c=kind<.5?vec3(.10,.018,0.):kind<1.5?vec3(.05,0.,.07):tint*.05;
      else{
        float e=studio(reflect(V,normalize(vec3(g*.8,1.))),sweep*.8+.1);
        c=kind<.5||kind>1.5?vec3(1.5,1.22,.80)*(.45+e):vec3(1.05,1.05,1.1)*(.35+e);
      }
    }else c=metal(studio(reflect(V,normalize(vec3(g,.15))),sweep)*.55,ph)*mix(.75,.12,wall);
    // white hot, then yellow, then orange, then gone
    c+=heat*mix(vec3(1.6,.42,.06),vec3(3.,2.5,1.9),smoothstep(.1,1.2,heat))*(.65+.5*smoothstep(-.06,0.,s))*2.2;
  }
  float far=max(s-RIM,0.),cover=a;
  if(a<.5){
    c=halo*(exp(-far*16.)*.55+exp(-far*5.)*.22)*(.22+heat*2.6);
    cover=exp(-far*17.)*.8*(1.-min(heat,1.)); // a soft shadow keeps the letters readable on a bright field
  }
  c=film(c*ex);
  if(shift>0.)c=turnHue(c,shift);
  if(ink>.5){c=a>.5&&dot(c,vec3(.3,.6,.1))>.42?vec3(1.):vec3(0.);cover=a;}
  // premultiplied: a glow without cover adds its light
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  gl_FragColor=vec4(gl_FragColor.rgb*alpha,cover*alpha);
}`;

// ---- what is announced -------------------------------------------------------------------------------
export type Palette = [V3, V3, V3];
/** dark, middle and bright colour of the field (linear) */
export const PALETTES = {
  red: [[0.1, 0.004, 0.012], [0.85, 0.045, 0.02], [1, 0.5, 0.1]],
  amber: [[0.2, 0.035, 0.01], [1, 0.3, 0.03], [1, 0.74, 0.28]],
  violet: [[0.07, 0.012, 0.1], [0.75, 0.1, 0.35], [1, 0.62, 0.2]],
  ruby: [[0.3, 0.003, 0.012], [1, 0.015, 0.04], [1, 0.1, 0.12]],
} satisfies Record<string, Palette>;

export interface Face {
  kind: 0 | 1 | 2;
  tint?: V3;
  halo: V3;
}
export const FACES = {
  gold: { kind: 0, halo: [1, 0.42, 0.06] },
  rainbow: { kind: 1, halo: [1, 0.75, 0.3] },
  ruby: { kind: 2, tint: [1, 0.03, 0.04], halo: [1, 0.16, 0.05] },
} satisfies Record<string, Face>;
/** letter faces for the expectation colours white, blue, yellow, red, gold, rainbow */
export const TIER_FACES: Face[] = [
  { kind: 2, tint: [0.8, 0.84, 0.92], halo: [0.6, 0.7, 1] },
  { kind: 2, tint: [0.03, 0.26, 1], halo: [0.1, 0.4, 1] },
  { kind: 2, tint: [1.6, 0.95, 0.02], halo: [1, 0.7, 0.05] },
  FACES.ruby,
  FACES.gold,
  FACES.rainbow,
];

/** the four entrances the user chose (docs/research/pachinko-visual.md) */
export type Entrance = 'slam' | 'drop' | 'spin' | 'burst';

export interface Title {
  rows: { text: string; size: number; y: number; face: Face }[];
  enter: Entrance;
  palette: Palette;
  /** share of rainbow in the field */
  rain: number;
  /** a major impact: white flash, then single black-and-white and hue-turned frames */
  major: boolean;
  /** seconds at which the sound strikes again: a short push toward the viewer, never a flash */
  beats?: number[];
}

/** seconds since the last strike, or -1 before the first */
export const sinceBeat = (u: number, beats: number[] = []) => beats.reduce((r, b) => (u >= b ? u - b : r), -1);

/** the white flash of an impact, `u` in seconds: one white frame, gone after about 0.15 s (the LCD blends in linear light) */
export const flashAt = (u: number) => (u < 0 || u > 0.4 ? 0 : clamp(1.25 * Math.exp(-u / 0.035)));

const MAX_LETTERS = 8;

export class Announce {
  readonly group = new THREE.Group();
  /** prefers-reduced-motion: no white flash, no single-frame effects, no shake */
  calm: boolean;
  private aspect: number;
  private back: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private white: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private letters: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];

  constructor(aspect: number, calm: boolean) {
    this.aspect = aspect;
    this.calm = calm;
    const plane = new THREE.PlaneGeometry(1, 1);
    const flat = `varying vec2 q;uniform vec2 at;uniform float reach;
      void main(){q=at+position.xy*reach*2.;gl_Position=vec4(q.x*2./${aspect.toFixed(5)},q.y*2.,0.,1.);}`;
    const make = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, premultipliedAlpha = false) => {
      const mesh = new THREE.Mesh(
        plane,
        new THREE.ShaderMaterial({
          vertexShader: flat,
          fragmentShader,
          uniforms: { at: { value: new THREE.Vector2() }, reach: { value: aspect }, ...uniforms },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          blending: premultipliedAlpha ? THREE.CustomBlending : THREE.NormalBlending,
          blendSrc: premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
        }),
      );
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const num = (...names: string[]) => Object.fromEntries(names.map((n) => [n, { value: 0 }]));
    const vec = (...names: string[]) => Object.fromEntries(names.map((n) => [n, { value: new THREE.Vector3() }]));
    this.back = make(FIELD, { ...num('t', 'speed', 'rain', 'lines', 'ex', 'alpha', 'edge', 'shift', 'ink'), ...vec('A', 'B', 'C') });
    for (let i = 0; i < MAX_LETTERS; i++)
      this.letters.push(
        make(
          LETTER,
          {
            glyphs: { value: null }, cell: { value: new THREE.Vector2() }, stretch: { value: new THREE.Vector2(1, 1) },
            ...num('size', 'heat', 'sweep', 'kind', 't', 'hueAt', 'alpha', 'ex', 'shift', 'ink'), ...vec('pos', 'ang', 'tint', 'halo'),
          },
          true,
        ),
      );
    this.white = make('uniform float alpha;void main(){gl_FragColor=vec4(1.,1.,1.,alpha);}', num('alpha'));
  }

  /** whether the letters are loaded; without them the caller shows its plain banner */
  get ready() {
    return !!atlas;
  }

  hide() {
    for (const m of this.group.children) m.visible = false;
  }

  /** show every part once, to compile its shaders */
  warm() {
    for (const m of this.letters) m.material.uniforms.glyphs.value = atlas;
    for (const m of this.group.children) m.visible = true;
  }

  /** the field alone; `edge` 1 leaves the middle of the screen open */
  field(u: number, palette: Palette, o: { order: number; alpha: number; speed: number; rain?: number; edge?: number; ex?: number; lines?: number; shift?: number; ink?: number }) {
    const m = this.back;
    const v = m.material.uniforms;
    v.A.value.set(...palette[0]);
    v.B.value.set(...palette[1]);
    v.C.value.set(...palette[2]);
    v.t.value = u;
    v.speed.value = o.speed;
    v.rain.value = o.rain ?? 0;
    v.lines.value = o.lines ?? 1;
    v.ex.value = o.ex ?? 1;
    v.alpha.value = o.alpha;
    v.edge.value = o.edge ?? 0;
    v.shift.value = o.shift ?? 0;
    v.ink.value = o.ink ?? 0;
    m.renderOrder = o.order;
    m.visible = o.alpha > 0.002;
  }

  /** a white flash over everything drawn below `order` */
  flash(alpha: number, order: number) {
    if (this.calm) return;
    this.white.material.uniforms.alpha.value = alpha;
    this.white.renderOrder = order;
    this.white.visible = alpha > 0.01;
  }

  /** one row of letters that has landed `u` seconds ago: the cut-in's words */
  word(u: number, text: string, face: Face, o: { x: number; y: number; size: number; roll: number; alpha: number; order: number; out: number }) {
    if (!atlas) return;
    let i = 0;
    for (const l of layout(text, o.size)) {
      const b = u - l.i * 0.03;
      const far = fade(Math.max(b, 0), 0.04);
      const sp = spring(b - 0.06, 0.09, 30);
      this.letter(i++, l.c, face, {
        u, i: l.i, order: o.order, alpha: b < 0 ? 0 : o.alpha, shift: 0, ink: 0, ex: 1.35, heat: 0.35 * fade(b, 0.09),
        pos: [o.x + l.x * Math.cos(o.roll) * (1 + o.out), o.y + l.x * Math.sin(o.roll), 0.5 * far],
        ang: [-0.06, 0.16 * Math.sin(u * 3) - 0.1, o.roll + 0.4 * far], size: o.size * (1 + 1.2 * far), stretch: [1 + 0.14 * sp, 1 - 0.16 * sp],
      });
    }
  }

  /** a whole announcement, `u` seconds after it started and `left` seconds before it is taken away */
  title(u: number, left: number, a: Title, order: number) {
    if (!atlas) return;
    const gone = clamp(1 - left / 0.2);
    const leave = gone * gone;
    const frame = a.major && !this.calm ? Math.floor((u + 0.001) * 30) : -1;
    const ink = frame === 4 || frame === 8 ? 1 : 0;
    const shift = frame === 6 || frame === 10 ? 0.86 : 0;
    const alpha = 1 - leave;
    const since = this.calm ? -1 : sinceBeat(u, a.beats);
    const beat = since < 0 ? 0 : fade(since, 0.09);
    const shake = this.calm ? 0 : (a.major ? 0.016 : 0.006) * fade(u, 0.13) + 0.014 * beat;
    const sx = shake * Math.sin(u * 94);
    const sy = shake * Math.cos(u * 76);
    this.field(u, a.palette, { order, alpha, speed: 1 + 2 * fade(u, 0.35), rain: a.rain, shift, ink, ex: 1.25 });

    // a slow camera keeps every letter moving even between its own turns
    const zoom = (1 + 0.012 * Math.min(u, 3)) * (1 + 2.2 * leave) * (1 + 0.1 * beat);
    const yaw = this.calm ? 0.06 : 0.15 * Math.sin(u * 1.7 + 0.4);
    const roll = 0.035 + 0.025 * Math.sin(u * 1.2);
    const count = a.rows.reduce((n, r) => n + r.text.length, 0);
    let i = 0;
    for (const row of a.rows)
      for (const l of layout(row.text, row.size)) {
        const p = entrance(a.enter, u, i, count, this.calm);
        let x = l.x * (1 + 1.2 * p.far) + sx;
        let y = row.y + l.y + p.y + sy;
        [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
        this.letter(i, l.c, row.face, {
          u, i, order: order + 1, alpha: p.shown ? alpha : 0, shift, ink, ex: 1.35, heat: p.heat,
          pos: [x * zoom, y * zoom, Math.min(0.9, p.far + x * Math.sin(-yaw))],
          ang: [-0.08 + 0.05 * Math.sin(u * 2.1), yaw - l.x * 0.22 + p.turn, roll + p.roll + 0.03 * Math.sin(u * 3 - i * 0.8)],
          size: row.size * l.scale * zoom * p.scale, stretch: [p.stretch[0] * l.wide, p.stretch[1]],
        });
        i++;
      }
    if (a.major && !ink) this.flash(flashAt(u), order + 3);
  }

  private letter(
    slot: number, ch: string, face: Face,
    o: { u: number; i: number; order: number; alpha: number; shift: number; ink: number; ex: number; heat: number; pos: V3; ang: V3; size: number; stretch: [number, number] },
  ) {
    const m = this.letters[slot];
    const at = CHARS.indexOf(ch);
    if (!m || at < 0) return;
    const v = m.material.uniforms;
    v.glyphs.value = atlas;
    v.cell.value.set(at % COLS, ROWS - 1 - Math.floor(at / COLS));
    v.stretch.value.set(...o.stretch);
    v.pos.value.set(...o.pos);
    v.ang.value.set(...o.ang);
    v.tint.value.set(...(face.tint ?? [1, 1, 1]));
    v.halo.value.set(...face.halo);
    v.size.value = o.size;
    v.heat.value = Math.min(o.heat, 0.45);
    v.sweep.value = -1.5 + 3 * (((o.u + 0.3 - o.i * 0.09 + 13) % 1.3) / 0.78);
    v.kind.value = face.kind;
    v.t.value = o.u;
    v.hueAt.value = o.i * 0.15;
    v.alpha.value = o.alpha;
    v.ex.value = o.ex;
    v.shift.value = o.shift;
    v.ink.value = o.ink;
    // the square that can hold the letter, its side and its shadow at any angle
    const near = 1.6 / Math.max(0.2, 1.6 - o.pos[2]);
    v.at.value.set(o.pos[0] * near, o.pos[1] * near);
    v.reach.value = o.size * near * 0.86 * Math.max(...o.stretch);
    m.renderOrder = o.order + o.i * 0.01;
    m.visible = o.alpha > 0.002;
  }
}

/** letters of a row, centred on x = 0 */
function layout(text: string, size: number) {
  const cs = [...text];
  // neighbouring figures overlap a little, the later one on top
  const tuck = (i: number) => (/[0-9]/.test(cs[i]) && /[0-9]/.test(cs[i + 1] ?? '') ? 0.19 : 0);
  const total = cs.reduce((n, c, i) => n + advance(c) - tuck(i), 0);
  let x = -total / 2;
  return cs.map((c, i) => {
    const at = (x + advance(c) / 2) * size * 0.94;
    x += advance(c) - tuck(i);
    const { scale, wide } = build(c);
    // smaller signs stand on the same foot line as the figures
    return { c, i, x: at, y: /[+G]/.test(c) ? -0.36 * size * (1.12 - scale) : 0, scale, wide };
  });
}

/** pose of letter `i`, `u` seconds after the impact */
function entrance(kind: Entrance, u: number, i: number, count: number, calm: boolean) {
  const p = { shown: true, far: 0, y: 0, scale: 1, turn: 0, roll: 0, heat: 0.4 * fade(u, 0.1), stretch: [1, 1] as [number, number] };
  const squash = (b: number, k: number) => {
    const s = spring(b, 0.1, 30) * k;
    p.stretch = [1 + s, 1 - 1.1 * s];
  };
  if (kind === 'slam') {
    // from in front of the camera down onto the screen
    p.far = 0.8 * fade(Math.max(0, u - i * 0.02), 0.05);
    p.scale = 1 + 1.1 * p.far;
    p.roll = (i % 2 ? -0.5 : 0.5) * p.far;
    squash(u - i * 0.02 - 0.1, 0.16);
  } else if (kind === 'drop') {
    const b = u - i * 0.06 - 0.06;
    const k = clamp(1 + b / 0.13);
    p.shown = k > 0;
    p.y = b < 0 ? 1.1 * (1 - k * k) : 0.09 * Math.max(0, Math.sin(b * 13)) * fade(b, 0.16);
    if (b < 0) p.stretch = [0.84, 1.24];
    else squash(b, 0.22);
  } else if (kind === 'spin') {
    const a = u - i * 0.08;
    const k = 1 - easeOut3(a / 0.5);
    p.shown = a > 0;
    p.turn = calm ? 0 : k * Math.PI * 2;
    p.y = -0.4 * k;
    p.scale = 1 + 0.5 * k;
    squash(a - 0.45, 0.12);
  } else {
    // swells out of the flash, trembling
    p.scale = 1 + 0.6 * fade(u, 0.08) + (calm ? 0 : 0.06 * Math.sin(u * 72) * fade(u, 0.2));
    squash(u - 0.05, 0.14);
  }
  // later, one letter after another turns once around, nearer to the viewer on the way
  const b = u - 1.0 - i * 0.14;
  if (b > 0 && !calm) {
    const v = b % Math.max(2.4, count * 0.14 + 1.3);
    if (v < 1.1) {
      const k = v < 0.6 ? 1 - easeOut3(v / 0.6) : 0;
      p.turn += k * Math.PI * 2;
      p.scale *= 1 + 0.2 * k;
      squash(v - 0.5, 0.1);
    }
  }
  return p;
}
