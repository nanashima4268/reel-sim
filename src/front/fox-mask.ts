import * as THREE from 'three';

/** mm above the panel: in front of the LCD's bezel */
const Z = 13;
const DEPTH = 4;
/** closing and opening, as measured on two machines of 2010 (docs/research/cabinet-art.md) */
const CLOSE_MS = 280;
const OPEN_MS = 230;

/** the painted boards as one picture, closed: alpha is how much light the paint stops (docs/research/print-assets.md) */
const PAINT = '/panels/fox-mask.webp';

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

// The boards are translucent: whatever the LCD shows behind them arrives blurred, filtered by the paint.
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
 * Two translucent boards, half a fox mask on each, that wait on both sides of the LCD and meet in front of it. Each half moves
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
    const tex = new THREE.TextureLoader().load(PAINT);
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
      const board = new THREE.Shape();
      board.moveTo(0, -height / 2);
      board.lineTo(s * half, -height / 2);
      board.lineTo(s * half, height / 2);
      board.lineTo(0, height / 2);
      board.closePath();
      const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(board, { depth: DEPTH, bevelEnabled: false }), [face, rim]);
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

  /** send each board to a position between 0 (parked) and 1 (closed) */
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
