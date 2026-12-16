/**
 * Small drawing parts for the machine #2 LCD: canvas-made textures (text, gems, glows, icons)
 * on flat meshes in an orthographic scene whose units are LCD pixels (x right, y down).
 */
import * as THREE from 'three';
import { gem } from '../art-m2.ts';

/** every word and number on the screen that is not a full-screen announcement: Reggae One (OFL; public/type/reggaeone.woff2) */
export const FONT = 'LcdReggae,"Hiragino Mincho ProN","Yu Mincho",serif';

/** Load the screen's face before any text is drawn. It has one weight, registered for every weight so nothing is synthesized. */
export async function loadLcdFonts(base = './type/'): Promise<void> {
  try {
    const face = new FontFace('LcdReggae', `url(${base}reggaeone.woff2)`, { weight: '100 900' });
    document.fonts.add(await face.load());
  } catch {
    /* the system fallbacks in FONT are used */
  }
}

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
  /** letter spacing in px */
  spacing?: number;
  /** characters drawn smaller on the same foot line: the unit after a number, the word before it */
  small?: { chars: string; scale: number };
  /** a solid side below the letters: [colour, height as a share of size] */
  depth?: [string, number];
}

/** Draw one line of text with outlines and glow onto a new canvas. Returns the canvas. */
export function textCanvas(s: string, st: TextStyle): HTMLCanvasElement {
  const { size } = st;
  const edge = (st.strokes ?? []).reduce((a, [, w]) => a + w * size, 0);
  const pad = Math.ceil(size * 0.5 + edge);
  const g = document.createElement('canvas').getContext('2d')!;
  const fontAt = (px: number) => `${800} ${px}px ${FONT}`;
  // runs of one size, so that kerning inside a run is kept
  const runs: { text: string; px: number; x: number }[] = [];
  for (const ch of s) {
    const px = st.small?.chars.includes(ch) ? size * st.small.scale : size;
    const last = runs.at(-1);
    if (last && last.px === px && !st.spacing) last.text += ch;
    else runs.push({ text: ch, px, x: 0 });
  }
  let width = 0;
  for (const r of runs) {
    g.font = fontAt(r.px);
    r.x = pad + width;
    width += g.measureText(r.text).width + (st.spacing ?? 0);
  }
  const c = g.canvas;
  c.width = Math.ceil(width - (st.spacing ?? 0)) + pad * 2;
  c.height = Math.ceil(size * 1.3) + pad * 2;
  g.lineJoin = 'round';
  // the foot line that centres a figure or a kanji of full size
  const foot = c.height / 2 + size * 0.37;
  const each = (how: 'strokeText' | 'fillText', dy = 0) => {
    for (const r of runs) {
      g.font = fontAt(r.px);
      g[how](r.text, r.x, foot + dy);
    }
  };
  const strokes = st.strokes ?? [];
  if (st.glow) {
    g.save();
    g.shadowColor = st.glow;
    g.shadowBlur = size * 0.3;
    g.strokeStyle = st.glow;
    g.lineWidth = edge * 2 + 2;
    each('strokeText');
    g.restore();
  }
  if (st.depth) {
    g.strokeStyle = st.depth[0];
    g.lineWidth = edge * 2;
    for (let d = size * st.depth[1]; d > 0; d -= 1.5) each('strokeText', d);
  }
  // strokes from the outermost in, so inner ones sit on top
  let total = edge;
  for (let i = strokes.length - 1; i >= 0; i--) {
    g.strokeStyle = strokes[i][0];
    g.lineWidth = total * 2;
    each('strokeText');
    total -= strokes[i][1] * size;
  }
  if (st.fill === 'rainbow') {
    const gr = g.createLinearGradient(pad, 0, pad + width, 0);
    RAINBOW.forEach((col, i) => gr.addColorStop(i / (RAINBOW.length - 1), col));
    g.fillStyle = gr;
  } else if (Array.isArray(st.fill)) {
    // a polished face: bright down to the waist, a dark line there, bright again at the foot
    const gr = g.createLinearGradient(0, foot - size * 0.78, 0, foot + size * 0.04);
    const [hi, lo] = st.fill;
    ([[0, hi], [0.22, '#fffef2'], [0.5, hi], [0.55, lo], [0.82, hi], [1, lo]] as [number, string][]).forEach(([k, col]) => gr.addColorStop(k, col));
    g.fillStyle = gr;
  } else g.fillStyle = st.fill;
  each('fillText');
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
