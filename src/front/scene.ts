import * as THREE from 'three';

/** Cabinet geometry in millimetres. Generic layout, not modelled on any real cabinet. */
export const DIM = {
  reelRadius: 125,
  tapeWidth: 66,
  reelPitchX: 80,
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
  // lamps above the reels: brightness slope a*psi + b*psi^2, its scale, and where the top and bottom returns shade
  uniform vec4 lampSlope;
  uniform vec2 returns;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  varying float vPsi;
  void main() {
    vec4 tex = texture2D(map, vUv);
    if (exposure > 0.0) {
      // a box over the shutter: nine taps across +-exposure, close enough to read as one smear
      vec2 delta = vec2(0.0, exposure * 0.25);
      for (int k = 1; k <= 4; k++) tex += texture2D(map, vUv - float(k) * delta) + texture2D(map, vUv + float(k) * delta);
      tex /= 9.0;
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
    lit *= max(0.2, 1.0 + lampSlope.x * vPsi + lampSlope.y * vPsi * vPsi) * lampSlope.z;
    // The drum dividers and the upper/lower return of the bezel shade the film.
    // U spans the tape width, while vPsi stays fixed to the housing as it turns.
    float side = smoothstep(0.0, 0.115, min(vUv.x, 1.0 - vUv.x));
    float rim = max(smoothstep(returns.x, 0.51, vPsi), smoothstep(returns.y, 0.51, -vPsi));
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
export function reelGeometry(radius: number, width: number, symbols: number, segments = symbols * 8): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const half = Math.PI / symbols; // so that slot 0 is centered at the front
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

const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgcde', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };
/** One glyph with room for its glow. Digits stand 64 px apart, so neighbouring cells overlap. */
const CELL = { w: 88, h: 112, left: 16, pitch: 64 };

/** RGBA pixels (straight alpha) of one character on a transparent ground */
function segmentCell(ch: string, color: string): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = CELL.w;
  canvas.height = CELL.h;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const on = SEG[ch] ?? '';
  const seg = (k: string, rx: number, ry: number, w: number, h: number) => {
    g.shadowColor = color;
    g.shadowBlur = on.includes(k) ? 10 : 0;
    g.fillStyle = on.includes(k) ? color : 'rgba(255,60,40,0.08)';
    g.beginPath();
    const u = CELL.left + rx, v = 8 + ry;
    const l = Math.max(w, h);
    const points = [[0, 4], [4, 0], [l - 4, 0], [l, 4], [l - 4, 8], [4, 8]];
    for (const [a, b] of points) g.lineTo(u + (w > h ? a : b), v + (w > h ? b : a));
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
  return g.getImageData(0, 0, CELL.w, CELL.h).data;
}

/**
 * 7-segment display. The glyphs are rasterized once; a change only composes their pixels into an
 * array. Uploading a canvas instead costs several ms per display on iOS Safari (docs/research/rendering.md).
 */
export class SegmentDisplay {
  readonly texture: THREE.DataTexture;
  private last = '';
  private readonly digits: number;
  private readonly pixels: Uint8Array;
  private readonly width: number;
  private readonly cells: Map<string, Uint8ClampedArray>;
  constructor(digits: number, color = '#ff3b2f') {
    this.digits = digits;
    this.width = digits * CELL.pitch + 16;
    this.pixels = new Uint8Array(this.width * CELL.h * 4);
    this.cells = new Map(Object.keys(SEG).map((ch) => [ch, segmentCell(ch, color)]));
    this.texture = new THREE.DataTexture(this.pixels, this.width, CELL.h);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = true;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.set('');
  }
  set(text: string) {
    const s = text.padStart(this.digits, ' ').slice(-this.digits);
    if (s === this.last) return;
    this.last = s;
    const out = this.pixels;
    for (let i = 0; i < out.length; i += 4) {
      out[i] = 0x12;
      out[i + 1] = out[i + 2] = 0x04;
      out[i + 3] = 255;
    }
    for (let i = 0; i < this.digits; i++) {
      const cell = this.cells.get(s[i]) ?? this.cells.get(' ')!;
      const x0 = 12 - CELL.left + i * CELL.pitch;
      for (let y = 0; y < CELL.h; y++)
        for (let x = Math.max(0, -x0); x < CELL.w && x0 + x < this.width; x++) {
          const a = (y * CELL.w + x) * 4;
          const k = cell[a + 3] / 255;
          if (!k) continue;
          const b = (y * this.width + x0 + x) * 4;
          for (let c = 0; c < 3; c++) out[b + c] = Math.round(out[b + c] + (cell[a + c] - out[b + c]) * k);
        }
    }
    this.texture.needsUpdate = true;
  }
}
