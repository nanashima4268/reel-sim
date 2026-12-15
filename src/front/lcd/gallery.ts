import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BgParams } from './bg.ts';

// A gallery bay in camera space. The repeating arch, rails and ore share one draw call.
// Coordinates are design units. The perspective divide keeps the station ahead fixed.
const pitch = 2.8;
const bays = 11;
const surfaces = { basalt: 0, brass: 1, ruby: 2, lamp: 3, sleeper: 4, steel: 5 };
function kit() {
  const pieces: THREE.BufferGeometry[] = [];
  function piece(src: THREE.BufferGeometry, mat: number, x: number, y: number, z: number, tilt = 0) {
    const geo = src.index ? src.toNonIndexed() : src;
    if (mat === 2 || mat === 7 || mat === 9) geo.computeVertexNormals();
    geo.rotateZ(tilt).translate(x, y, z);
    geo.setAttribute('surface', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(mat), 1));
    pieces.push(geo);
  }
  return { piece, finish: () => mergeGeometries(pieces) };
}

function bay() {
  const { piece, finish } = kit();
  const { basalt, brass, ruby, lamp, sleeper, steel } = surfaces;
  for (const side of [-1, 1]) {
    const x = side * 3.92;
    piece(new RoundedBoxGeometry(0.36, 5.6, 0.41, 1, 0.045), basalt, x, 1.28, 0);
    piece(new THREE.BoxGeometry(0.09, 5.6, 0.47), brass, x - side * 0.13, 1.28, 0);
    piece(new RoundedBoxGeometry(0.16, 2.6, 0.25, 1, 0.033), brass, x - side * 0.82, 3.05, 0, side * -0.76);
    for (const y of [-0.82, 1.48, 2.12, 3.8]) {
      piece(new RoundedBoxGeometry(0.56, 0.14, 0.56, 1, 0.026), brass, x, y, 0);
      piece(new THREE.CylinderGeometry(0.066, 0.066, 0.07, 8).rotateX(Math.PI / 2), steel, x, y, 0.29);
    }
    piece(new THREE.BoxGeometry(0.52, 0.09, 0.12), brass, x - side * 0.35, 1.86, 0);
    const lx = x - side * 0.56;
    piece(new THREE.CylinderGeometry(0.112, 0.112, 0.35, 8), lamp, lx, 1.58, 0);
    for (const y of [1.37, 1.8]) piece(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8), brass, lx, y, 0);
    for (let i = 0; i < 9; i++) {
      const z = (i / 9 - 0.5) * pitch;
      piece(
        new THREE.DodecahedronGeometry(0.44 + 0.24 * Math.sin(i * 4.3)).rotateY(i),
        basalt,
        side * (3.8 + 0.26 * Math.cos(i * 4)),
        -1.21,
        z,
        i,
      );
      const height = 0.35 + 0.17 * (1 + Math.sin(i * 41 + side));
      piece(
        new THREE.CylinderGeometry(0.031, 0.16, height * 1.56, 6, 1).rotateY(i * 0.6),
        ruby,
        side * (3.46 + 0.23 * Math.cos(i)),
        -1.23 + height * 0.48,
        z,
        0.42 * Math.cos(i * 7),
      );
    }
    piece(new THREE.BoxGeometry(0.046, 0.08, pitch), steel, side * 0.765, -1.36, 0);
    piece(new THREE.BoxGeometry(0.098, 0.045, pitch), steel, side * 0.765, -1.29, 0);
  }
  for (let i = 0; i < 5; i++) piece(new THREE.BoxGeometry(2.15, 0.105, 0.147), sleeper, 0, -1.47, ((i - 2) * pitch) / 5);
  piece(new THREE.BoxGeometry(8.36, 0.29, 0.48), basalt, 0, 4, 0);
  piece(new THREE.BoxGeometry(8.36, 0.08, 0.5), brass, 0, 3.86, 0);
  // Lock the floor and rough wall strata to the same moving bay as the track.
  piece(new THREE.BoxGeometry(12, 0.4, pitch), 6, 0, -1.72, 0);
  for (const side of [-1, 1]) {
    piece(new THREE.BoxGeometry(0.6, 10, pitch), 0, side * 5.35, 1.7, 0);
    for (let i = 0; i < 7; i++) {
      const y = i * 1.06 - 1;
      piece(
        new THREE.IcosahedronGeometry(1, 0).scale(0.9, 1.32, 1.85).rotateX(i),
        0,
        side * (4.92 + 0.31 * Math.sin(i * 7 + side)),
        y,
        0,
        i * 0.14,
      );
    }
    for (let i = 0; i < 3; i++) {
      piece(
        new THREE.CylinderGeometry(0.06, 0.32, 1.1 + i * 0.28, 6).rotateX(0.19 * i),
        7,
        side * (4.28 - 0.17 * i),
        0.24 + i * 0.42,
        i * 0.29,
        side * 0.54,
      );
    }
  }
  piece(new THREE.BoxGeometry(12, 0.5, pitch), 0, 0, 5, 0);
  for (let i = 0; i < 7; i++)
    piece(
      new THREE.ConeGeometry(0.48, 0.32 + 0.85 * Math.sin(i * 3.8) ** 2, 5).rotateX(Math.PI),
      7,
      i - 3,
      4.69,
      Math.sin(i),
      0.17 * Math.cos(i),
    );
  return finish();
}

// Open table, bevel, girdle and pointed pavilion, with individual facet normals.
function cutStone(r: number) {
  const points: number[] = [];
  const levels = [
    [0, 0.56],
    [0.51, 0.52],
    [0.96, 0.18],
    [1, 0.07],
    [0.86, -0.13],
    [0, -0.76],
  ];
  const vertex = (level: number, i: number) => {
    const [radius, z] = levels[level];
    const angle = ((i + (level % 2) * 0.5) * Math.PI) / 6;
    return [r * radius * Math.cos(angle), r * radius * Math.sin(angle), r * z];
  };
  for (let level = 0; level < levels.length - 1; level++)
    for (let j = 0; j < 12; j++) {
      const a = vertex(level, j),
        b = vertex(level + 1, j),
        c = vertex(level + 1, j + 1),
        d = vertex(level, j + 1);
      if (level < levels.length - 2) points.push(...a, ...b, ...c);
      if (level > 0) points.push(...a, ...c, ...d);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  return geometry;
}

// Separate solid terminals for the four rooms. Coordinates share the moving track's vanishing point.
function chamber(room: number) {
  const { piece, finish } = kit();
  const gold = 1,
    ruby = 2,
    lamp = 3;
  const z = room === 0 ? -28 : room === 1 ? -10 : room === 2 ? -7.4 : -15;
  const cy = room === 0 ? 0.75 : room === 3 ? 1.2 : 0.5;
  const radius = room === 0 ? 3.4 : room === 3 ? 4.3 : 3.4;
  const ring = (r: number, tube: number, m: number, d: number) => piece(new THREE.TorusGeometry(r, tube, 8, 56), m, 0, cy, z + d);
  piece(new THREE.BoxGeometry(20, 18, 0.5), 0, 0, 1, z - 1.8);
  piece(new THREE.CylinderGeometry(radius, radius, 0.46, 56).rotateX(Math.PI / 2), room === 0 ? 3 : 8, 0, cy, z - 0.44);
  for (let i = 0; i < 4; i++) ring(radius - i * 0.18, i % 2 ? 0.042 : 0.105, i === 1 ? lamp : gold, -0.02 * i);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      x = Math.cos(a),
      y = Math.sin(a);
    piece(
      new THREE.OctahedronGeometry(i % 3 ? 0.102 : 0.2),
      i % 3 ? gold : lamp,
      x * (radius - 0.31),
      cy + y * (radius - 0.31),
      z + 0.05,
      a,
    );
    if (room === 1 || room === 3)
      piece(new THREE.BoxGeometry(0.11, 1.35, 0.18), gold, x * (radius - 1.27), cy + y * (radius - 1.27), z - 0.13, a - Math.PI / 2);
  }
  if (room === 1 || room === 3) {
    ring(1.51, 0.095, gold, 0.04);
    ring(1.39, 0.046, lamp, 0.06);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI * 0.25;
      piece(new THREE.OctahedronGeometry(0.32).scale(1.6, 0.75, 0.8), gold, Math.cos(a) * 1.89, cy + Math.sin(a) * 1.89, z + 0.05, a);
    }
  }
  if (room !== 0) {
    const r = room === 2 ? 2.68 : room === 3 ? 2.15 : 1.16;
    const stone = room === 2 ? new THREE.IcosahedronGeometry(r, 1).scale(1, 0.95, 0.61) : cutStone(r);
    piece(stone, 9, 0, cy, z + 0.32, 0.32);
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) * Math.PI) / 2;
      if (room === 2) piece(new THREE.BoxGeometry(1.9, 0.43, 0.61), gold, Math.cos(a) * 3, cy + Math.sin(a) * 3, z + 1.16, a);
    }
  }
  if (room === 3) {
    for (const side of [-1, 1])
      for (let i = 0; i < 10; i++) {
        const a = 0.28 + i * 0.093;
        piece(
          new THREE.OctahedronGeometry(1).scale(2.3 - i * 0.109, 0.19, 0.27),
          i % 2 ? gold : lamp,
          side * (2.4 + 0.085 * i),
          cy + 1.89 - i * 0.3,
          z + 0.76,
          side * a,
        );
      }
  }
  return finish();
}

const rooms = new Map<number, THREE.BufferGeometry>();
let passage: THREE.BufferGeometry | undefined;

const vertexShader = /* glsl */ `
attribute float surface;
uniform float travel, aspect, room, time, impact;
uniform vec2 shake;
varying vec3 n, pos, localPos;
varying float kind;
void main() {
  kind=surface;
  n=normal;
  localPos=position;
  vec3 v=position;
  #ifdef USE_INSTANCING
  float pitch=${pitch.toFixed(1)};
  float depth=mod(float(gl_InstanceID)*pitch-travel,pitch*${bays.toFixed(1)})+.1;
  v.z-=depth;
  if(room>2.5 && (surface==0. || surface==7.)) kind=1.;
  if(room>.5 && surface==7.) kind=2.;
  if(surface==0. && abs(v.x)>4.1) v.x+=.16*sin(float(gl_InstanceID)*4.+v.y*2.);
  #else
  if(surface==9.) {
    float a=.18*sin(time*.73)+.19*impact;
    mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
    float centreZ=room<1.5?-9.68:room<2.5?-7.08:-14.68;
    v.xz=spin*(v.xz-vec2(0.,centreZ))+vec2(0.,centreZ);
    n.xz=spin*n.xz;
    if(room>2.5)v.y+=.17*sin(time*2.);
  }
  #endif
  pos=v;
  // Only the blue mine has minecart tracks.
  if(room>.5 && (surface==4. || (surface==5. && abs(v.x)<1.))) {
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  float d=-v.z;
  vec2 centre=room<.5?vec2(.03,-.175):vec2(0.,.03);
  vec2 xy=v.xy * vec2(1.54/aspect,1.54) + d*(centre+shake);
  gl_Position=vec4(xy,1.01*d-.4,d);
}`;
const fragmentShader = /* glsl */ `
varying vec3 n, pos, localPos;
varying float kind;
uniform float time, room, dark, flash, glow;
uniform sampler2D grain;
uniform float impact, crack, face;
uniform vec3 core, wall;
uniform vec3 vein;
void main(){
  vec3 N=normalize(n), V=normalize(-pos);
  vec3 L=normalize(vec3(1.7*sin(time*.75)-pos.x,2.4-pos.y,2.8));
  float diff=max(0.,dot(N,L));
  vec3 R=reflect(-V,N);
  float rim=pow(1.-max(0.,dot(N,V)),3.);
  vec2 uv=vec2(localPos.x+localPos.z*.67,localPos.y+localPos.z*.3);
  vec3 reflected=mix(vec3(.022,.015,.04),core,pow(abs(R.y),6.));
  reflected+=vec3(1.,.57,.17)*pow(max(0.,cos(8.*R.x+R.z)),14.);
  vec3 fracture=texture2D(grain,uv*.73+N.xy).rrg;
  float noise=texture2D(grain,uv*.54).r;
  float rough=texture2D(grain,uv*3.5).g;
  float stripe=pow(.5+.5*cos(R.y*19.+R.x*4.+time*1.4),10.);
  float shine=pow(max(0.,dot(reflect(-L,N),V)),32.);
  vec3 light=room<.5?vec3(.33,.69,1.):vec3(1.,.48,.22);
  vec3 rgb;
  if(kind==6.){
    vec2 floorUV=localPos.xz*vec2(.9,1.);
    float grit=texture2D(grain,floorUV*.47).g;
    float seam=step(.97,fract(localPos.x*1.5))*step(2.5,room);
    rgb=mix(light*vec3(.23,.32,.46),vec3(1.,.68,.21),step(2.5,room))*(.21+.73*noise);
    float pool=exp(-1.96*(abs(pos.x)-2.9)*(abs(pos.x)-2.9)-localPos.z*localPos.z*2.);
    rgb=rgb*(.32+.93*grit)+reflected*(.06+.19*rough)+seam*.3;
    rgb+=vec3(1.,.48,.09)*pool*(.4+rough*.65);
    rgb+=.08*pow(rough,2.)*smoothstep(.3,.5,grit);
  }else if(kind==8.){
    rgb=mix(vec3(.25,.013,.036),vec3(.97,.52,.08),step(2.5,room))*(.38+noise)+.14*stripe;
  }else if(kind<.5){
    rgb=light*(.05+.42*diff)*noise*(.24+rough)+.13*rim+fracture*.17;
    rgb+=wall*.24*rough;
    rgb+=light*pow(max(0.,1.-abs(noise-.52)*38.),3.)*.35;
  }else if(kind==2. || kind==7. || kind==9.){
    rgb=mix(vec3(.26,.001,.035),vein, .26+.53*diff)+vec3(1.,.14,.06)*(.35*glow+rim);
    rgb*=.19+.56*fracture+.36*reflected;
    rgb+=vec3(1.,.69,.84)*(stripe*.78+shine)+reflected*rim*.42;
    if(kind==7.)rgb=rgb.bgr*vec3(.58,1.,1.4)+vec3(.03,.24,.48)*noise;
    if(kind==9.){
      float line=abs(texture2D(grain,localPos.xy*.47).g-.55);
      rgb=vec3(.34,.005,.04)+vec3(.96,.066,.18)*(.17+.82*diff)*(.3+rough);
      float facet=pow(abs(dot(N,normalize(vec3(.42+.33*sin(time),.66,.55)))),6.);
      rgb*=.31+.54*abs(N.y)+.4*rim;
      rgb+=vec3(1.,.23,.19)*facet + vec3(1.,.74,.57)*(shine+.17*rim)+reflected*.23;
      rgb+=vec3(.79,.012,.06)*pow(max(0.,1.-length(localPos.xy-vec2(0.,.65))*.94),2.);
      rgb+=core*face*exp(-90.*line)*smoothstep(.0,.12,crack-length(localPos.xy-vec2(0.,.5))*.27);
    }
  }else if(kind==3.){
    rgb=vec3(1.,.73,.27)+vec3(.44,.24,.23)*diff+sin(time*6.+pos.z)*.045;
  }else if(kind==4.){
    rgb=vec3(.24,.13,.09)*(.36+noise)*(.37+rough)*(.65+.55*texture2D(grain,uv*vec2(.5,9.)).r);
  }else{
    vec3 base=kind==1.?vec3(.98,.56,.18):vec3(.76,.83,.99);
    rgb=base*(.11+.31*diff+.68*stripe+.45*rim+.47*reflected)+light*shine+.17*(rough-.5);
  }
  vec2 q=pos.xy/max(.01,-pos.z);
  float r=length(q);
  float fog=smoothstep(4.,30.,-pos.z);
  vec3 haze=room<.5?vec3(.055,.55,.93):room>2.5?vec3(1.,.67,.15):vec3(.94,.075,.025);
  rgb=mix(rgb,haze,.55*fog);
  float lantern=length(vec3(abs(pos.x)-3.36,pos.y-1.58,localPos.z));
  rgb+=vec3(1.,.48,.11)*.64*exp(-lantern*1.27);
  rgb+=vec3(1.,.13,.14)*.32*exp(-abs(pos.y+1.12)*1.75)*smoothstep(2.,3.5,abs(pos.x));
  rgb+=haze*(.07+.09*sin(time*.9)+.18*glow)*exp(-r*3.);
  if(room<.5)rgb+=vec3(.7,.84,1.)*exp(-length(q-vec2(0.,.025))*11.);
  rgb+=core*impact*(1.-smoothstep(.0,.035,abs(r-(1.-impact)*.58)));
  rgb=mix(rgb*(1.-dark),vec3(1.,.17,.14),flash*.75);
  gl_FragColor=vec4(pow(max(rgb,0.),vec3(2.2)),1.);
  #include <colorspace_fragment>
}`;

export function gallery(grain: THREE.Texture, aspect: number) {
  const uniforms = {
    core: { value: new THREE.Vector3() },
    wall: { value: new THREE.Vector3() },
    impact: { value: 0 },
    crack: { value: 0 },
    face: { value: 0 },
    grain: { value: grain },
    aspect: { value: aspect },
    travel: { value: 0 },
    time: { value: 0 },
    room: { value: 0 },
    dark: { value: 0 },
    flash: { value: 0 },
    glow: { value: 0 },
    vein: { value: new THREE.Vector3() },
    shake: { value: new THREE.Vector2() },
  };
  const mesh = new THREE.Group();
  const motes = new THREE.BufferGeometry();
  const points = [];
  for (let i = 0; i < 260; i++) {
    points.push(3.65 * Math.sin(i * 38.72), 1.1 + 2.55 * Math.cos(i * 17.75), (i * 4.873) % 16);
  }
  motes.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const dust = new THREE.Points(
    motes,
    new THREE.ShaderMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      uniforms,
      vertexShader: `
      uniform float time, travel, aspect, room;
      varying float intensity;
      void main(){
        float d=mod(position.z-travel,16.)+.3;
        vec2 drift=vec2(.13*sin(time+position.y),.27*cos(time*.83+position.x));
        vec2 centre=room<.5?vec2(.03,-.175):vec2(0.,.03);
        gl_Position=vec4((position.xy+drift)*vec2(1.54/aspect,1.54)+centre*d,1.01*d-.4,d);
        gl_PointSize=clamp(46./d,2.,14.);
        intensity=(.63+.35*sin(time*2.+position.z*36.))*smoothstep(.4,1.6,d)*(1.-smoothstep(12.,16.,d));
      }`,
      fragmentShader: `
      varying float intensity;
      uniform float dark;
      void main(){
        float falloff=1.-smoothstep(.0,.48,length(gl_PointCoord-.5));
        gl_FragColor=vec4(1.,.74,.36,intensity*falloff*(1.-dark));
      }`,
    }),
  );
  dust.frustumCulled = false;
  dust.renderOrder = -20;
  mesh.add(dust);
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms });
  const arches = new THREE.InstancedMesh((passage ??= bay()), material, bays);
  arches.frustumCulled = false;
  const far = new THREE.Mesh(new THREE.BufferGeometry(), material);
  far.frustumCulled = false;
  mesh.add(arches, far);
  return {
    mesh,
    /** build every room now and let `draw` send it to the GPU, so entering one later costs nothing */
    prepare(draw: () => void) {
      for (let room = 0; room < 4; room++) {
        if (!rooms.has(room)) rooms.set(room, chamber(room));
        far.geometry = rooms.get(room)!;
        draw();
      }
    },
    update(t: number, distance: number, p: BgParams, shake: THREE.Vector2) {
      if (!rooms.has(p.room)) rooms.set(p.room, chamber(p.room));
      far.geometry = rooms.get(p.room)!;
      uniforms.core.value.set(...p.core);
      uniforms.wall.value.set(...p.wall);
      uniforms.impact.value = p.impact;
      uniforms.face.value = p.face;
      uniforms.crack.value = p.crack;
      uniforms.time.value = t * 0.001;
      uniforms.room.value = p.room;
      uniforms.travel.value = distance;
      uniforms.dark.value = p.dark;
      uniforms.flash.value = p.flash;
      uniforms.glow.value = p.veinGlow;
      uniforms.vein.value.set(...p.vein);
      uniforms.shake.value.copy(shake).multiplyScalar(-2);
    },
  };
}
