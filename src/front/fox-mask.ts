import * as THREE from 'three';

/** mm above the panel: in front of the LCD's bezel */
const Z = 13;
const DEPTH = 4;
/** closing and opening, as measured on two machines of 2010 (docs/research/cabinet-art.md) */
const CLOSE_MS = 280;
const OPEN_MS = 230;

/** outline of the right half, as fractions of the half width and of the height (0 = centre) */
const HALF: [number, number][][] = [
  [[0, 0.335]],
  [[0.2, 0.335], [0.32, 0.31]],
  [[0.6, 0.43], [0.86, 0.5]],
  [[0.97, 0.36], [1, 0.1], [0.73, -0.1]],
  [[0.5, -0.32], [0.2, -0.46], [0, -0.5]],
];

/** Placeholder paint: white lacquer with vermilion lines. Alpha is how much light the paint stops. */
function paint(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 768;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,248,236,0.3)';
  g.fillRect(0, 0, c.width, c.height);
  const red = 'rgba(214,40,22,0.8)';
  const ink = 'rgba(20,8,30,0.96)';
  for (const s of [-1, 1]) {
    g.save();
    g.translate(512, 384);
    // the plate is 2 half-widths by 1 height; work in half widths and heights
    g.scale(s * 512, -768);
    const shape = (color: string, pts: number[][]) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (const [a, b, x, y] of pts.slice(1)) g.quadraticCurveTo(a, b, x, y);
      g.fill();
    };
    shape(red, [[0.79, 0.43], [0.6, 0.36, 0.5, 0.3], [0.7, 0.27, 0.83, 0.15], [0.88, 0.3, 0.79, 0.43]]);
    shape(red, [[0, 0.27], [0.15, 0.15, 0, 0.04], [0, 0.15, 0, 0.27]]);
    shape(ink, [[0.17, -0.06], [0.36, 0.09, 0.68, 0.07], [0.46, -0.08, 0.17, -0.06]]);
    shape(red, [[0.12, -0.035], [0.34, 0.15, 0.74, 0.09], [0.38, 0.11, 0.12, -0.035]]);
    shape(ink, [[0, -0.36], [0.06, -0.35, 0.12, -0.31], [0.06, -0.3, 0, -0.305], [0, -0.33, 0, -0.36]]);
    for (const [x0, y0, x1, y1] of [[0.3, -0.17, 0.64, -0.11], [0.28, -0.22, 0.57, -0.2], [0.26, -0.27, 0.46, -0.28]]) {
      shape(red, [[x0, y0], [(x0 + x1) / 2, y0 + 0.035, x1, y1], [(x0 + x1) / 2, y0 + 0.008, x0, y0]]);
    }
    g.restore();
  }
  return c;
}

const VERT = /* glsl */ `
  varying vec2 vFace;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vFace = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// The plate is translucent: whatever the LCD shows behind it arrives blurred, filtered by the paint.
const FRAG = /* glsl */ `
  uniform sampler2D paint;
  uniform sampler2D lcd;
  uniform vec4 screen;
  uniform vec2 size;
  varying vec2 vFace;
  varying vec3 vWorld;
  varying vec3 vN;
  void main() {
    vec4 p = texture2D(paint, vFace / size + 0.5);
    vec2 uv = (vWorld.xy - screen.xy) / screen.zw;
    vec2 edge = smoothstep(-0.02, 0.05, uv) * (1.0 - smoothstep(0.95, 1.02, uv));
    vec3 light = textureLod(lcd, clamp(uv, 0.02, 0.98), 4.6).rgb * edge.x * edge.y;
    float room = 0.2 + 0.16 * smoothstep(-0.6, 0.6, vFace.y / size.y);
    vec3 c = p.rgb * (room + 1.5 * (1.0 - p.a) * light);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

type Side = { plate: THREE.Object3D; from: number; to: number; at: number };

/**
 * Two halves of a fox mask that wait on both sides of the LCD and meet in front of it. Each half moves
 * alone: 0 = parked beside the screen, 1 = closed. Purely a display part, driven by announced events only.
 */
export class FoxMask {
  readonly group = new THREE.Group();
  private readonly sides: Side[] = [];
  private readonly travel: number;
  private readonly uniforms: { lcd: { value: THREE.Texture } } & Record<string, { value: unknown }>;

  constructor(rect: { x0: number; x1: number; y0: number; y1: number }, lcd: THREE.Texture) {
    const w = rect.x1 - rect.x0;
    const h = rect.y1 - rect.y0;
    const half = w / 2 - 2;
    const height = h + 6;
    this.travel = w / 2;
    this.group.name = 'MASK';
    this.group.position.set((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2, Z);
    const tex = new THREE.CanvasTexture(paint());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.uniforms = {
      paint: { value: tex },
      lcd: { value: lcd },
      screen: { value: new THREE.Vector4(rect.x0, rect.y0, w, h) },
      size: { value: new THREE.Vector2(half * 2, height) },
    };
    const face = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms });
    const rim = new THREE.MeshStandardMaterial({ color: '#c9974a', metalness: 0.85, roughness: 0.3 });
    for (const s of [-1, 1]) {
      const shape = new THREE.Shape();
      const at = ([x, y]: [number, number]) => [s * x * half, y * height] as const;
      shape.moveTo(...at(HALF[0][0]));
      for (const pts of HALF.slice(1)) {
        const p = pts.map(at);
        if (p.length === 2) shape.quadraticCurveTo(...p[0], ...p[1]);
        else shape.bezierCurveTo(...p[0], ...p[1], ...p[2]);
      }
      shape.closePath();
      const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false, curveSegments: 16 }), [face, rim]);
      plate.name = `MASK.${s < 0 ? 'left' : 'right'}`;
      plate.position.x = s * this.travel;
      this.group.add(plate);
      this.sides.push({ plate, from: 0, to: 0, at: 0 });
    }
  }

  private place(side: Side, now: number): number {
    const span = Math.abs(side.to - side.from) * (side.to > side.from ? CLOSE_MS : OPEN_MS);
    const u = span ? Math.min(1, Math.max(0, (now - side.at) / span)) : 1;
    return side.from + (side.to - side.from) * u;
  }

  /** send each half to a position between 0 (parked) and 1 (closed) */
  move(left: number, right: number, now: number) {
    [left, right].forEach((to, i) => {
      const side = this.sides[i];
      if (side.to === to) return;
      side.from = this.place(side, now);
      side.to = to;
      side.at = now;
    });
  }

  /** the picture whose light falls on the halves */
  light(lcd: THREE.Texture) {
    this.uniforms.lcd.value = lcd;
  }

  tick(now: number) {
    this.sides.forEach((side, i) => {
      side.plate.position.x = (i ? 1 : -1) * this.travel * (1 - this.place(side, now));
    });
  }
}
