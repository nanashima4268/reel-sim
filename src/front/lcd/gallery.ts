import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BgParams } from './bg.ts';

// A gallery bay in camera space. The repeating arch, rails and ore share one draw call.
// Coordinates are design units. The perspective divide keeps the station ahead fixed.
const pitch = 2.8;
const bays = 5;
const surfaces = { basalt: 0, brass: 1, ruby: 2, lamp: 3, sleeper: 4, steel: 5 };
function bay() {
  const pieces: THREE.BufferGeometry[] = [];
  function piece(src: THREE.BufferGeometry, mat: number, x: number, y: number, z: number, tilt = 0) {
    const geo = src.index ? src.toNonIndexed() : src;
    geo.rotateZ(tilt).translate(x, y, z);
    geo.setAttribute('surface', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(mat), 1));
    pieces.push(geo);
  }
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
  return mergeGeometries(pieces);
}

const vertexShader = /* glsl */ `
attribute float surface;
uniform float travel, aspect, room;
uniform vec2 shake;
varying vec3 n, pos, localPos;
varying float kind;
void main() {
  kind=surface;
  n=normal;
  localPos=position;
  vec3 v=position;
  float pitch=${pitch.toFixed(1)};
  float depth=mod(float(gl_InstanceID)*pitch-travel,pitch*${bays.toFixed(1)})+.1;
  v.z-=depth;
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
uniform sampler2D grain, environment;
uniform vec3 vein;
void main(){
  vec3 N=normalize(n), V=normalize(-pos);
  vec3 L=normalize(vec3(1.7*sin(time*.75)-pos.x,2.4-pos.y,2.8));
  float diff=max(0.,dot(N,L));
  vec3 R=reflect(-V,N);
  float rim=pow(1.-max(0.,dot(N,V)),3.);
  vec2 uv=vec2(localPos.x+localPos.z*.67,localPos.y+localPos.z*.3);
  vec2 tile = vec2(mod(room,2.),1.-floor(room/2.));
  vec3 reflected=texture2D(environment,.5*(tile+.5+.48*R.xy)).rgb;
  vec3 fracture=texture2D(environment,vec2(.04,.56)+.08*fract(uv*1.25)).rgb;
  float noise=texture2D(grain,uv*.54).r;
  float rough=texture2D(grain,uv*3.5).g;
  float stripe=pow(.5+.5*cos(R.y*19.+R.x*4.+time*1.4),10.);
  float shine=pow(max(0.,dot(reflect(-L,N),V)),32.);
  vec3 light=room<.5?vec3(.33,.69,1.):vec3(1.,.48,.22);
  vec3 rgb;
  if(kind<.5){
    rgb=light*(.05+.42*diff)*noise*(.24+rough)+.13*rim+fracture*.17;
  }else if(kind==2.){
    rgb=mix(vec3(.26,.001,.035),vein, .26+.53*diff)+vec3(1.,.14,.06)*(.35*glow+rim);
    rgb*=.19+.56*fracture+.36*reflected;
    rgb+=vec3(1.,.69,.84)*(stripe*.78+shine)+reflected*rim*.42;
  }else if(kind==3.){
    rgb=vec3(1.,.73,.27)+vec3(.44,.24,.23)*diff+sin(time*6.+pos.z)*.045;
  }else if(kind==4.){
    rgb=vec3(.24,.13,.09)*(.36+noise)*(.37+rough)*(.65+.55*texture2D(grain,uv*vec2(.5,9.)).r);
  }else{
    vec3 base=kind==1.?vec3(.98,.56,.18):vec3(.76,.83,.99);
    rgb=base*(.11+.31*diff+.68*stripe+.45*rim+.47*reflected)+light*shine+.17*(rough-.5);
  }
  float fog=smoothstep(4.7,8.1,-pos.z);
  if(kind==4. || (kind==5. && abs(pos.x)<1.))fog=smoothstep(4.,10.,-pos.z);
  rgb=mix(rgb*(1.-dark),vec3(1.,.17,.14),flash*.75);
  gl_FragColor=vec4(pow(max(rgb,0.),vec3(2.2)),1.-fog);
  #include <colorspace_fragment>
}`;

export function gallery(grain: THREE.Texture, aspect: number, environment: THREE.Texture | null) {
  const uniforms = {
    environment: { value: environment ?? grain },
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
  const mesh = new THREE.InstancedMesh(
    bay(),
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      depthWrite: true,
    }),
    bays,
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -90;
  return {
    mesh,
    update(t: number, distance: number, p: BgParams, shake: THREE.Vector2) {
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
