/**
 * Small drawing parts for the machine #2 LCD: canvas-made textures (text, gems, glows, icons)
 * on flat meshes in an orthographic scene whose units are LCD pixels (x right, y down).
 */
import * as THREE from 'three';
import { gem } from '../art-m2.ts';

export const SMALL_FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",sans-serif';
/** display type for announcements; small labels use SMALL_FONT, where its heavy strokes would clog */
export const FONT = '"LcdDela",' + SMALL_FONT;

/**
 * Load the LCD's display font (Dela Gothic One subset, OFL; public/type/delagothicone.woff2) before any
 * text is drawn. It has one weight; it is registered for every weight so nothing is synthesized.
 */
export async function loadLcdFonts(base = './type/'): Promise<void> {
  try {
    const face = new FontFace('LcdDela', `url(${base}delagothicone.woff2)`, { weight: '100 900' });
    document.fonts.add(await face.load());
  } catch {
    /* the system fallbacks in FONT are used */
  }
}
export const NUM_FONT = 'Gauge,"Barlow Condensed","DIN Condensed","Arial Narrow",sans-serif';

/** Expectation tier colours (white, blue, yellow, red, gold, rainbow): [face top, face bottom, glow] */
export const TIER_COLORS: [string, string, string][] = [
  ['#ffffff', '#cfd6e0', '#ffffff'],
  ['#9fe0ff', '#1f7fe8', '#3aa0ff'],
  ['#fff7a0', '#f0c000', '#ffd400'],
  ['#ff9a8a', '#e01020', '#ff2030'],
  ['#fff2b8', '#d89a10', '#ffbf2e'],
  ['#ffffff', '#ffffff', '#ffffff'],
];
export const RAINBOW = ['#ff3b3b', '#ff9a1f', '#ffe51f', '#3fdc5a', '#2fa8ff', '#8f5bff'];

/** a flat textured quad positioned in LCD pixels (centre x, y; y down) */
export class Quad {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  w: number;
  h: number;

  constructor(tex: THREE.Texture | null, w: number, h: number, additive = false) {
    this.w = w;
    this.h = h;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    this.mesh.scale.set(w, h, 1);
    this.mesh.visible = false;
  }

  /** place and show; scale and rotation optional */
  at(x: number, y: number, s = 1, rot = 0, alpha = 1): this {
    this.mesh.position.set(x, -y, 0);
    this.mesh.scale.set(this.w * s, this.h * s, 1);
    this.mesh.rotation.z = -rot;
    this.mesh.material.opacity = alpha;
    this.mesh.visible = alpha > 0.001 && s > 0.001;
    return this;
  }

  hide() {
    this.mesh.visible = false;
  }

  tint(hex: string) {
    this.mesh.material.color.set(hex);
  }

  /** `dispose`: free the previous texture (only for textures this quad owns) */
  setTexture(tex: THREE.Texture, w: number, h: number, dispose = false) {
    const old = this.mesh.material.map;
    if (old !== tex) {
      this.mesh.material.map = tex;
      // the shader changes only when a map appears, not when it is swapped
      if (!old) this.mesh.material.needsUpdate = true;
      if (dispose && old) old.dispose();
    }
    this.w = w;
    this.h = h;
  }
}

export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

export interface TextStyle {
  size: number;
  /** face fill: one colour, a vertical gradient, or 'rainbow' */
  fill: string | [string, string] | 'rainbow';
  /** outlines from inside out: [colour, width as a share of size] */
  strokes?: [string, number][];
  glow?: string;
  weight?: number;
  font?: string;
  italic?: boolean;
  /** letter spacing in px */
  spacing?: number;
}

/** Draw one line of text with outlines and glow onto a new canvas. Returns the canvas. */
export function textCanvas(s: string, st: TextStyle): HTMLCanvasElement {
  const pad = Math.ceil(st.size * 0.5 + (st.strokes ?? []).reduce((a, [, w]) => a + w * st.size, 0));
  const font = `${st.italic ? 'italic ' : ''}${st.weight ?? 900} ${st.size}px ${st.font ?? (st.size < 56 ? SMALL_FONT : FONT)}`;
  const m = document.createElement('canvas').getContext('2d')!;
  m.font = font;
  const sp = st.spacing ?? 0;
  const tw = Math.ceil(m.measureText(s).width + sp * Math.max(0, s.length - 1));
  const c = document.createElement('canvas');
  c.width = tw + pad * 2;
  c.height = Math.ceil(st.size * 1.3) + pad * 2;
  const g = c.getContext('2d')!;
  g.font = font;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const y = c.height / 2 + st.size * 0.04;
  const each = (fn: (ch: string, x: number) => void) => {
    if (!sp) return fn(s, pad);
    let x = pad;
    for (const ch of s) {
      fn(ch, x);
      x += g.measureText(ch).width + sp;
    }
  };
  // strokes from the outermost in, so inner ones sit on top
  const strokes = [...(st.strokes ?? [])];
  let total = strokes.reduce((a, [, w]) => a + w, 0);
  if (st.glow) {
    g.save();
    g.shadowColor = st.glow;
    g.shadowBlur = st.size * 0.35;
    g.strokeStyle = st.glow;
    g.lineWidth = total * st.size * 2 + 2;
    each((ch, x) => g.strokeText(ch, x, y));
    g.restore();
  }
  if (st.size >= 60 && strokes.length) {
    g.strokeStyle = '#260713';
    g.lineWidth = total * st.size * 2 + 5;
    each((ch,x) => g.strokeText(ch,x,y+st.size*.085));
  }
  for (let i = strokes.length - 1; i >= 0; i--) {
    g.strokeStyle = strokes[i][0];
    g.lineWidth = total * st.size * 2;
    each((ch, x) => g.strokeText(ch, x, y));
    total -= strokes[i][1];
  }
  let fill: string | CanvasGradient;
  if (st.fill === 'rainbow') {
    const gr = g.createLinearGradient(pad, 0, pad + tw, 0);
    RAINBOW.forEach((col, i) => gr.addColorStop(i / (RAINBOW.length - 1), col));
    fill = gr;
  } else if (Array.isArray(st.fill)) {
    const gr = g.createLinearGradient(0, y - st.size * 0.5, 0, y + st.size * 0.5);
    gr.addColorStop(0, st.fill[0]);
    gr.addColorStop(0.29, '#fffef2');
    gr.addColorStop(0.46, st.fill[0]);
    gr.addColorStop(0.50, st.fill[1]);
    gr.addColorStop(0.79, st.fill[0]);
    gr.addColorStop(1, st.fill[1]);
    fill = gr;
  } else fill = st.fill;
  g.fillStyle = fill;
  each((ch, x) => g.fillText(ch, x, y));
  // a thin highlight on the upper half of the face
  if (Array.isArray(st.fill) || st.fill === 'rainbow') {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const hl = g.createLinearGradient(0, y - st.size * 0.5, 0, y);
    hl.addColorStop(0, 'rgba(255,255,255,0.55)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hl;
    g.fillRect(0, y - st.size * 0.6, c.width, st.size * 0.55);
    g.restore();
  }
  return c;
}

/** Text that redraws its texture only when the string or the look changes. */
export class TextQuad extends Quad {
  private text = '';
  private style: TextStyle;
  private look = '';

  constructor(style: TextStyle) {
    super(null, 1, 1);
    this.style = style;
  }

  set(s: string, style?: TextStyle): this {
    // callers pass a fresh but usually equal style on every frame
    const look = style ? JSON.stringify(style) : this.look;
    if (s === this.text && look === this.look) return this;
    this.look = look;
    if (style) this.style = style;
    this.text = s;
    const c = textCanvas(s || ' ', this.style);
    this.setTexture(canvasTexture(c), c.width, c.height, true);
    return this;
  }
}

/** a soft round glow (white; tint with Quad.tint) */
export function glowTexture(size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return canvasTexture(c);
}

/** a cut gem in the given colours, with room for its glint */
export function gemTexture(c: [string, string, string], size = 96): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  gem(g, size / 2, size / 2, size * 0.42, c, 0);
  return canvasTexture(cv);
}

/** draw into a fresh canvas and wrap it as a texture */
export function paint(w: number, h: number, fn: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d')!);
  return canvasTexture(c);
}

/** deterministic visual randomness (not the game's or the Director's stream) */
export function visualRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
export const easeIn = (x: number) => clamp01(x) ** 3;
/** 0 → 1 over [a, b] */
export const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** overshooting pop-in 0 → ~1.1 → 1 */
export const pop = (x: number) => {
  const k = clamp01(x);
  return 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
};
