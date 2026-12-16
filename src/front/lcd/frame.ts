import { LCD_CHASSIS, LCD_RECT } from '../chassis.ts';
import { paint } from './draw.ts';

type Ink = CanvasRenderingContext2D;

export const LCD_W = 1280;
/** LCD pixels per millimetre of the cabinet */
export const MM = LCD_W / (LCD_RECT.x1 - LCD_RECT.x0);
export const LCD_H = Math.round((LCD_RECT.y1 - LCD_RECT.y0) * MM);

const { pitch, windowW, windowH } = LCD_CHASSIS;
/** the three reel windows cut out of the screen, in LCD pixels */
export const WINDOWS = [-1, 0, 1].map((i) => ({
  x: LCD_W / 2 + i * pitch * MM,
  left: LCD_W / 2 + (i * pitch - windowW / 2) * MM,
  top: (LCD_RECT.y1 - windowH / 2) * MM,
  w: windowW * MM,
  h: windowH * MM,
}));
const REELS = { left: WINDOWS[0].left, right: WINDOWS[2].left + WINDOWS[2].w, top: WINDOWS[0].top, bottom: WINDOWS[0].top + WINDOWS[0].h };
/** the iron frame starts here; above it the whole width belongs to the picture */
export const FRAME_TOP = REELS.top - 26;
const SHOULDER = FRAME_TOP - 34;
/** height of the part of the screen that shows the picture: it runs on behind the top edge of the frame */
export const STAGE_H = Math.round(FRAME_TOP + 12);
/** the message band under the reels */
export const BAND = { x: LCD_W / 2, y: (REELS.bottom + LCD_H) / 2 + 5, w: REELS.right - REELS.left - 40, h: LCD_H - REELS.bottom - 24 };
/** the ten stones beside the reels, five a side from the top */
export const STONES = [0, 1].flatMap((s) => [0, 1, 2, 3, 4].map((k) => {
  const x = (REELS.left - 24) / 2;
  return { x: s ? LCD_W - x : x, y: REELS.top + 26 + k * ((REELS.bottom - REELS.top - 30) / 4) };
}));

function outline(g: Ink) {
  const [l, r] = [REELS.left - 26, REELS.right + 26];
  g.beginPath();
  g.moveTo(-8, LCD_H + 8);
  g.lineTo(-8, SHOULDER + 26);
  g.lineTo(26, SHOULDER);
  g.lineTo(l - 30, SHOULDER);
  g.lineTo(l + 8, FRAME_TOP);
  g.lineTo(r - 8, FRAME_TOP);
  g.lineTo(r + 30, SHOULDER);
  g.lineTo(LCD_W - 26, SHOULDER);
  g.lineTo(LCD_W + 8, SHOULDER + 26);
  g.lineTo(LCD_W + 8, LCD_H + 8);
  g.closePath();
}

function gilt(g: Ink, y0: number, y1: number) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  ['#fff3c4', '#d99a35', '#6b3a10', '#f7cf74', '#8a5216', '#ffe7a6'].forEach((c, i) => gr.addColorStop(i / 5, c));
  return gr;
}

function rivet(g: Ink, x: number, y: number, r = 7) {
  const gr = g.createRadialGradient(x - r * 0.4, y - r * 0.5, 1, x, y, r);
  gr.addColorStop(0, '#fff2c8');
  gr.addColorStop(0.45, '#b98339');
  gr.addColorStop(1, '#2b1607');
  g.fillStyle = '#05040680';
  g.beginPath();
  g.arc(x + 1.5, y + 3, r + 1.5, 0, 7);
  g.fill();
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

/** The frame of riveted iron and ruby around the reels. The windows and the message band stay open. */
export function ironFrame(ruby: [string, string, string]) {
  return paint(LCD_W, LCD_H, (g) => {
    outline(g);
    g.save();
    g.clip();
    const iron = g.createLinearGradient(0, SHOULDER, 0, LCD_H);
    iron.addColorStop(0, '#5f626c');
    iron.addColorStop(0.1, '#33353d');
    iron.addColorStop(0.55, '#1d1e24');
    iron.addColorStop(1, '#121318');
    g.fillStyle = iron;
    g.fillRect(0, SHOULDER, LCD_W, LCD_H);
    // hammered plate: short strokes of light and shade
    let s = 9;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) {
      const x = r() * LCD_W, y = SHOULDER + r() * (LCD_H - SHOULDER), a = r() * 3.2;
      g.strokeStyle = r() > 0.5 ? '#ffffff09' : '#0000002e';
      g.lineWidth = 2 + r() * 5;
      g.beginPath();
      g.arc(x, y, 5 + r() * 12, a, a + 0.9);
      g.stroke();
    }
    g.restore();
    // gold outer edge
    for (const [w, ink] of [[13, '#0a0507'], [8, gilt(g, SHOULDER, SHOULDER + 60)], [2, '#fff8dc']] as const) {
      outline(g);
      g.lineWidth = w;
      g.strokeStyle = ink;
      g.stroke();
    }
    // recessed wells for the side stones
    for (const side of [0, 1]) {
      const x = side ? LCD_W - (REELS.left - 24) / 2 : (REELS.left - 24) / 2;
      const [w, y0, y1] = [78, REELS.top - 14, REELS.bottom + 18];
      g.beginPath();
      g.roundRect(x - w / 2, y0, w, y1 - y0, 14);
      g.fillStyle = '#08060a';
      g.fill();
      g.lineWidth = 5;
      g.strokeStyle = gilt(g, y0, y1);
      g.stroke();
      for (const y of [SHOULDER + 24, LCD_H - 30]) for (const dx of [-46, 46]) rivet(g, x + dx, y);
    }
    // ruby inlay and gold lip around the three windows
    const [l, t, w, h] = [REELS.left - 18, REELS.top - 16, REELS.right - REELS.left + 36, REELS.bottom - REELS.top + 32];
    const inlay = g.createLinearGradient(l, t, l + w, t + h);
    inlay.addColorStop(0, ruby[0]);
    inlay.addColorStop(0.3, ruby[2]);
    inlay.addColorStop(0.55, ruby[1]);
    inlay.addColorStop(0.8, ruby[2]);
    inlay.addColorStop(1, ruby[0]);
    for (const [grow, width, ink] of [[4, 20, '#070406'], [4, 14, gilt(g, t, t + h)], [0, 9, inlay], [-7, 4, gilt(g, t, t + h)]] as const) {
      g.beginPath();
      g.roundRect(l - grow, t - grow, w + 2 * grow, h + 2 * grow, 12 + grow);
      g.lineWidth = width;
      g.strokeStyle = ink;
      g.stroke();
    }
    g.fillStyle = '#060508';
    g.beginPath();
    g.roundRect(l + 8, t + 8, w - 16, h - 16, 8);
    g.fill();
    // the message band is an opening: the text runs behind its gold rim
    const [bx, by, bw, bh] = [BAND.x - BAND.w / 2, BAND.y - BAND.h / 2, BAND.w, BAND.h];
    const cut = () => {
      g.beginPath();
      g.moveTo(bx + 16, by);
      g.lineTo(bx + bw - 16, by);
      g.lineTo(bx + bw, by + bh / 2);
      g.lineTo(bx + bw - 16, by + bh);
      g.lineTo(bx + 16, by + bh);
      g.lineTo(bx, by + bh / 2);
      g.closePath();
    };
    g.save();
    g.globalCompositeOperation = 'destination-out';
    cut();
    g.fill();
    g.restore();
    cut();
    g.lineWidth = 4;
    g.strokeStyle = gilt(g, by, by + bh);
    g.stroke();
  });
}

/** Light running along the inside of the frame: white, tinted by the caller, drawn additively. */
export function rimLight() {
  return paint(LCD_W, LCD_H, (g) => {
    const [l, t, w, h] = [REELS.left - 18, REELS.top - 16, REELS.right - REELS.left + 36, REELS.bottom - REELS.top + 32];
    g.shadowColor = '#fff';
    g.strokeStyle = '#ffffffb0';
    for (const [blur, width] of [[46, 5], [18, 7], [5, 4]]) {
      g.shadowBlur = blur;
      g.lineWidth = width;
      g.beginPath();
      g.roundRect(l, t, w, h, 12);
      g.stroke();
    }
  });
}

/** Corner plate for the two numbers of an AT; the right one is the mirror image. */
export function cornerPlate(w: number, h: number, flip: boolean) {
  return paint(w, h, (g) => {
    if (flip) {
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    const edge = (inset: number) => {
      g.beginPath();
      g.moveTo(-9, -9);
      g.lineTo(w - inset, -9);
      g.lineTo(w - 44 - inset, h - 8 - inset);
      g.lineTo(-9, h - 8 - inset);
      g.closePath();
    };
    const ink = g.createLinearGradient(0, 0, w, 0);
    ink.addColorStop(0, '#12050af5');
    ink.addColorStop(0.65, '#2c0812e0');
    ink.addColorStop(1, '#5c0f1ec0');
    edge(6);
    g.fillStyle = ink;
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = '#0a0406';
    g.stroke();
    g.lineWidth = 4;
    g.strokeStyle = gilt(g, 0, h);
    g.stroke();
  });
}

const mixHex = (a: string, b: string, k: number) =>
  '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

/** A step-cut octagonal stone in a gold setting, lit from the upper left. `c` is its light, middle and dark colour. */
export function cutStone(c: [string, string, string], size: number) {
  return paint(size, size, (g) => {
    const mid = size / 2;
    const ring = (r: number) => Array.from({ length: 8 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 4;
      return [mid + Math.cos(a) * r * mid * 0.92, mid + Math.sin(a) * r * mid] as const;
    });
    const fill = (points: (readonly [number, number])[], ink: string | CanvasGradient) => {
      g.beginPath();
      points.forEach(([x, y]) => g.lineTo(x, y));
      g.closePath();
      g.fillStyle = ink;
      g.fill();
    };
    fill(ring(0.98), '#0a0406');
    fill(ring(0.93), gilt(g, 0, size));
    fill(ring(0.8), '#1a0308');
    const tone = (k: number) => (k < 0.5 ? mixHex(c[2], c[1], k * 2) : mixHex(c[1], k > 0.9 ? '#ffffff' : c[0], (k - 0.5) * 2));
    const steps = [0.77, 0.56, 0.34];
    for (let s = 0; s < 2; s++) {
      const [outer, inner] = [ring(steps[s]), ring(steps[s + 1])];
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        const lit = 0.5 + 0.5 * Math.cos(((i + 1) * Math.PI) / 4 - 4.1);
        const k = s ? 0.18 + 0.7 * (1 - lit) : 0.08 + 0.86 * lit;
        fill([outer[i], outer[j], inner[j], inner[i]], tone(k));
        // a bright sliver where the step turns
        fill([inner[i], inner[j], outer[j]], tone(Math.min(1, k + (i % 2 ? 0.1 : -0.06))));
      }
    }
    const table = ring(steps[2]);
    const face = g.createLinearGradient(mid * 0.7, mid * 0.7, mid * 1.3, mid * 1.3);
    face.addColorStop(0, '#ffffff');
    face.addColorStop(0.22, c[0]);
    face.addColorStop(0.6, c[1]);
    face.addColorStop(1, c[2]);
    fill(table, face);
    g.fillStyle = '#ffffffe0';
    g.beginPath();
    g.ellipse(mid * 0.66, mid * 0.55, size * 0.055, size * 0.028, -0.7, 0, 7);
    g.fill();
  });
}
