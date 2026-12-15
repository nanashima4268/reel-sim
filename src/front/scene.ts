import * as THREE from 'three';

/** Cabinet geometry in millimetres. Generic layout, not modelled on any real cabinet. */
export const DIM = {
  reelRadius: 125,
  tapeWidth: 66,
  reelPitchX: 80,
  symbols: 21,
  windowW: 72,
  windowH: 122,
};

export const REEL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPsi;
  uniform float axisY;
  uniform float axisZ;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPsi = atan(wp.y - axisY, wp.z - axisZ);
    vec4 mv = viewMatrix * wp;
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

export const REEL_FRAG = /* glsl */ `
  float square(float x) { return x*x; }
  uniform sampler2D map;
  uniform vec3 rowLight;   // top, middle, bottom LED intensity
  uniform float exposure;
  uniform float backlight; // overall
  uniform vec3 keyDir;     // world space
  uniform float ambient;
  uniform float rowAngle;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPsi;
  void main() {
    vec4 tex = texture2D(map, vUv);
    if (exposure > 0.0) {
      vec2 delta = vec2(0.0, exposure);
      tex = tex * 0.6 + (texture2D(map,vUv-delta) + texture2D(map,vUv+delta)) * 0.2;
    }
    vec3 n = normalize(vN);
    float diff = max(dot(n, normalize(mat3(viewMatrix) * keyDir)), 0.0);
    // LEDs behind the tape: one per row, light spreads a little across the film
    // Avoid undefined pow(negative, 2) on mobile drivers.
    float s = 0.175;
    float led = rowLight.x * exp(-square((vPsi - rowAngle) / s))
              + rowLight.y * exp(-square(vPsi / s))
              + rowLight.z * exp(-square((vPsi + rowAngle) / s));
    float curve = pow(max(cos(vPsi), 0.0), 3.0);
    float ink = dot(tex.rgb,vec3(0.2126,0.7152,0.0722));
    vec3 lit = tex.rgb * (ambient + 0.55 * diff) * curve
             + tex.rgb * led * backlight * mix(0.72,1.0,ink);
    // The drum dividers and the upper/lower return of the bezel shade the film.
    // U spans the tape width, while vPsi stays fixed to the housing as it turns.
    float side = smoothstep(0.0, 0.115, min(vUv.x, 1.0 - vUv.x));
    float rim = smoothstep(0.33, 0.51, abs(vPsi));
    lit *= mix(0.46, 1.0, side) * (1.0 - 0.69 * rim);
    // faint gloss of the film
    vec3 h = normalize(normalize(mat3(viewMatrix) * keyDir) + vV);
    lit += vec3(0.08) * pow(max(dot(n, h), 0.0), 60.0) * curve;
    vec3 reflected = reflect(-normalize(vV),n);
    float elevation = (reflected * mat3(viewMatrix)).y;
    float strip = exp(-square((elevation-0.39)/0.038)) + 0.65*exp(-square((elevation-0.45)/0.02));
    lit += vec3(0.043,0.048,0.052) * strip * side * (1.0-rim);
    gl_FragColor = vec4(lit, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Cylinder surface with explicit UVs: v runs around the circumference from the front, u across the tape. */
export function reelGeometry(radius: number, width: number, segments = 168): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const half = Math.PI / 21; // so that slot 0 is centered at the front
  for (let i = 0; i <= segments; i++) {
    const v = i / segments;
    const phi = v * Math.PI * 2 - half;
    const y = radius * Math.sin(phi);
    const z = radius * Math.cos(phi);
    for (const u of [0, 1]) {
      pos.push((u - 0.5) * width, y, z);
      nor.push(0, Math.sin(phi), Math.cos(phi));
      uv.push(u, v);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function roundedRect(shape: THREE.Shape | THREE.Path, x: number, y: number, w: number, h: number, r: number) {
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
}

/** 7-segment display drawn to a canvas texture. */
export class SegmentDisplay {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  private last = '';
  private readonly digits: number;
  private readonly color: string;
  constructor(digits: number, color = '#ff3b2f') {
    this.digits = digits;
    this.color = color;
    this.canvas.width = digits * 64 + 16;
    this.canvas.height = 112;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.set('');
  }
  set(text: string) {
    const s = text.padStart(this.digits, ' ').slice(-this.digits);
    if (s === this.last) return;
    this.last = s;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = '#120404';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgcde', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
    for (let i = 0; i < this.digits; i++) {
      const x = 12 + i * 64;
      const on = SEG[s[i]] ?? '';
      const seg = (k: string, rx: number, ry: number, w: number, h: number) => {
        g.shadowColor = this.color;
        g.shadowBlur = on.includes(k) ? 10 : 0;
        g.fillStyle = on.includes(k) ? this.color : 'rgba(255,60,40,0.08)';
        g.beginPath();
        const u = x + rx, v = 8 + ry;
        const l = Math.max(w,h);
        const points = [[0,4],[4,0],[l-4,0],[l,4],[l-4,8],[4,8]];
        for (const [a,b] of points) g.lineTo(u + (w>h ? a : b), v + (w>h ? b : a));
        g.closePath();
        g.fill();
      };
      seg('a', 8, 0, 36, 8);
      seg('g', 8, 44, 36, 8);
      seg('d', 8, 88, 36, 8);
      seg('f', 0, 6, 8, 40);
      seg('b', 44, 6, 8, 40);
      seg('e', 0, 50, 8, 40);
      seg('c', 44, 50, 8, 40);
    }
    g.shadowBlur = 0;
    this.texture.needsUpdate = true;
  }
}

