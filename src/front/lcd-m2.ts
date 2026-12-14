/**
 * LCD for machine #2 「紅玉坑道」. Everything is drawn with canvas primitives (original artwork).
 * It only shows what main.ts tells it; it never decides anything about the game.
 */
import type { Stage } from '../engine/show.ts';
import { gem, LCD_RECT, type RubyTheme } from './art-m2.ts';

export interface LcdBanner {
  kind: 'cz' | 'at' | 'add' | 'set' | 'fail' | 'limit' | 'czFail';
  text: string;
  t0: number;
}

export interface LcdView {
  stage: Stage;
  zb: boolean;
  /** AT */
  set: number;
  setLeft: number;
  gapLeft: number;
  atNet: number;
  /** CZ */
  czLeft: number;
  czGames: number;
  /** weak roles seen during this CZ (cracks) */
  czHits: number;
  /** navigation: press number per reel, and which reels are stopped */
  nav: number[] | null;
  stopped: boolean[];
  stopsDone: number;
  /** lever effect for the current game: lottery tag and start time */
  effect: { tag: string; t0: number } | null;
  banner: LcdBanner | null;
  /** AT result, shown until the next lever */
  end: { id: string; name: string; sets: number; games: number; net: number } | null;
}

/** colours of the end-screen pictures */
const END_GEMS: Record<string, [string, string, string]> = {
  odd: ['#9fd0ff', '#2f7fe0', '#0b2e66'],
  even: ['#b6ffb0', '#2fbf4a', '#0b5a1c'],
  high: ['#e6b3ff', '#9b3fe0', '#3e0b66'],
};

export class RubyLcd {
  private g: CanvasRenderingContext2D;
  private W: number;
  private H: number;
  private last = 0;
  private dust: { x: number; y: number; v: number; s: number }[] = [];
  private glints: { a: number; r: number; s: number }[] = [];
  theme: RubyTheme;

  constructor(canvas: HTMLCanvasElement, theme: RubyTheme) {
    this.g = canvas.getContext('2d')!;
    this.W = canvas.width;
    this.H = canvas.height;
    this.theme = theme;
    for (let i = 0; i < 40; i++) this.dust.push({ x: Math.random() * this.W, y: Math.random() * this.H, v: 0.5 + Math.random(), s: 1 + Math.random() * 3 });
    for (let i = 0; i < 26; i++) this.glints.push({ a: Math.random() * Math.PI * 2, r: Math.random(), s: 3 + Math.random() * 6 });
  }

  /** x on the canvas above reel i (reels sit at -80, 0, 80 mm) */
  private reelX(i: number) {
    return (((i - 1) * 80 - LCD_RECT.x0) / (LCD_RECT.x1 - LCD_RECT.x0)) * this.W;
  }

  /** Draws at most ~30 times a second. Returns true when the canvas changed. */
  draw(t: number, v: LcdView): boolean {
    if (t - this.last < 33) return false;
    this.last = t;
    const { g, W, H } = this;
    g.save();
    if (v.end) this.endScreen(t, v.end);
    else {
      const k = v.stage.kind;
      const pre = k === 'pre';
      const shake = pre ? Math.sin(t / 23) * 3 * (1 - (v.stage as { left: number; total: number }).left / Math.max(1, (v.stage as { total: number }).total) + 0.3) : 0;
      g.translate(shake, shake * 0.5);
      const speed = k === 'at' ? 0.45 : pre ? 0.22 : k === 'cz' ? 0.08 : 0.06;
      this.tunnel(t, speed, k === 'at' ? 'gold' : pre ? 'red' : k === 'preFail' ? 'grey' : 'warm');
      if (k === 'cz') this.czWall(t, v);
      if (pre) this.preOverlay(t, v.stage as { left: number; total: number });
      if (k === 'preFail') this.caption('ただの岩だった…', '#cfc6c8', 0.5);
      this.cart(v.stage.kind === 'at' ? v.atNet : 0);
      this.header(v);
      if (v.effect) this.effect(t, v.effect);
      if (v.banner) this.banner(t, v.banner);
      if (v.nav) this.nav(t, v);
    }
    g.restore();
    // a thin bezel shadow so the screen reads as a panel
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    return true;
  }

  private tunnel(t: number, speed: number, tint: 'warm' | 'red' | 'gold' | 'grey') {
    const { g, W, H } = this;
    const th = this.theme;
    const vx = W / 2;
    const vy = H * 0.42;
    const bg = g.createRadialGradient(vx, vy, 4, vx, vy, W * 0.8);
    const core = tint === 'red' ? th.ruby[1] : tint === 'gold' ? '#ffcf5a' : tint === 'grey' ? '#55504f' : th.lamp;
    bg.addColorStop(0, core);
    bg.addColorStop(0.12, tint === 'gold' ? '#8a3a08' : th.rock[1]);
    bg.addColorStop(1, '#050203');
    g.fillStyle = bg;
    g.fillRect(-10, -10, W + 20, H + 20);
    // rails
    g.strokeStyle = tint === 'gold' ? 'rgba(255,220,140,0.7)' : 'rgba(200,180,170,0.45)';
    g.lineWidth = 3;
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.moveTo(vx + sx * 6, vy + 6);
      g.lineTo(vx + sx * W * 0.34, H + 10);
      g.stroke();
    }
    // timber frames rushing past
    const N = 8;
    const phase = (t / 1000) * speed;
    for (let k = N - 1; k >= 0; k--) {
      const d = (k / N + phase) % 1;
      const s = 0.05 + d * d * 1.5;
      const hw = W * 0.5 * s;
      const hh = H * 0.55 * s;
      const a = Math.min(1, d * 1.6);
      g.strokeStyle = `rgba(${tint === 'gold' ? '120,70,20' : '70,40,25'},${a})`;
      g.lineWidth = 4 + 26 * s;
      g.beginPath();
      g.moveTo(vx - hw, vy + hh);
      g.lineTo(vx - hw, vy - hh);
      g.lineTo(vx + hw, vy - hh);
      g.lineTo(vx + hw, vy + hh);
      g.stroke();
      // sleepers between the rails
      g.strokeStyle = `rgba(60,35,20,${a})`;
      g.lineWidth = 2 + 10 * s;
      g.beginPath();
      g.moveTo(vx - W * 0.34 * s * 1.1, vy + hh);
      g.lineTo(vx + W * 0.34 * s * 1.1, vy + hh);
      g.stroke();
    }
    // ruby glints on the walls drifting outward
    for (const p of this.glints) {
      const d = (p.r + phase * 1.3) % 1;
      const r = 20 + d * d * W * 0.7;
      const x = vx + Math.cos(p.a) * r;
      const y = vy + Math.sin(p.a) * r * 0.75;
      const tw = 0.5 + 0.5 * Math.sin(t / 180 + p.a * 7);
      g.globalAlpha = Math.min(1, d * 2) * (0.4 + 0.6 * tw);
      gem(g, x, y, p.s * (0.4 + d * 1.6), tint === 'gold' ? ['#fff4c4', '#ffb000', '#7a4a00'] : th.ruby, p.a);
    }
    g.globalAlpha = 1;
  }

  private cart(net: number) {
    const { g, W, H } = this;
    const cx = W / 2;
    const y = H * 0.78;
    // rubies heaped in the cart: more medals, more gems
    const n = Math.min(14, Math.floor(Math.max(0, net) / 40));
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 5);
      gem(g, cx - 60 + (i % 5) * 30 + row * 12, y - 8 - row * 14, 13, this.theme.ruby, i * 0.7);
    }
    g.fillStyle = '#2a2a30';
    g.strokeStyle = '#8a8c96';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(cx - 95, y - 10);
    g.lineTo(cx + 95, y - 10);
    g.lineTo(cx + 75, y + 50);
    g.lineTo(cx - 75, y + 50);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#111';
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.arc(cx + sx * 50, y + 56, 13, 0, Math.PI * 2);
      g.fill();
    }
  }

  private text(s: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign = 'center', stroke = '#1a0004') {
    const g = this.g;
    g.font = `900 ${size}px "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.2;
    g.strokeStyle = stroke;
    g.strokeText(s, x, y);
    g.fillStyle = fill;
    g.fillText(s, x, y);
  }

  private header(v: LcdView) {
    const { g, W } = this;
    const k = v.stage.kind;
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(0, 0, W, 44);
    if (k === 'at') {
      this.text('紅玉ラッシュ', 14, 22, 24, '#ffd27a', 'left');
      this.text(v.gapLeft > 0 ? `準備中 ${v.gapLeft}G` : `SET ${v.set}  残り ${v.setLeft}G`, W / 2 + 40, 22, 22, '#ffffff');
      this.text(`${v.atNet >= 0 ? '+' : ''}${v.atNet}枚`, W - 14, 22, 24, '#ffe9a8', 'right');
    } else if (k === 'cz') {
      this.text('鉱脈探索', 14, 22, 24, this.theme.ruby[0], 'left');
      this.text(`残り ${v.czLeft}G`, W - 14, 22, 24, '#ffffff', 'right');
    } else this.text(v.zb ? '第1坑道' : '第1坑道', 14, 22, 20, '#e8d9cf', 'left');
  }

  private preOverlay(t: number, s: { left: number; total: number }) {
    const { g, W, H } = this;
    const p = 1 - s.left / Math.max(1, s.total);
    g.fillStyle = `rgba(200,0,20,${0.12 + 0.18 * p + 0.06 * Math.sin(t / 120)})`;
    g.fillRect(-10, -10, W + 20, H + 20);
    g.fillStyle = 'rgba(180,150,130,0.6)';
    for (const d of this.dust) {
      d.y += d.v * (2 + p * 4);
      if (d.y > H) (d.y = -5), (d.x = Math.random() * W);
      g.fillRect(d.x, d.y, d.s, d.s);
    }
    this.caption('…ゴゴゴゴ', '#ffb0a0', 0.32 + 0.02 * Math.sin(t / 90));
  }

  private caption(s: string, fill: string, yFrac: number) {
    this.text(s, this.W / 2, this.H * yFrac, 40, fill);
  }

  private czWall(t: number, v: LcdView) {
    const { g, W, H } = this;
    const th = this.theme;
    // a rock face filling the tunnel's end, cracks grow with weak roles
    const cx = W / 2;
    const cy = H * 0.42;
    g.fillStyle = th.rock[1];
    g.beginPath();
    g.ellipse(cx, cy, W * 0.3, H * 0.3, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = th.ruby[1];
    g.lineWidth = 3;
    const cracks = Math.min(6, 1 + v.czHits * 2);
    for (let i = 0; i < cracks; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * W * 0.12, cy + Math.sin(a) * H * 0.1);
      g.lineTo(cx + Math.cos(a + 0.2) * W * 0.26, cy + Math.sin(a + 0.2) * H * 0.24);
      g.stroke();
    }
    const glow = 0.3 + 0.15 * v.czHits + 0.1 * Math.sin(t / 150);
    g.globalAlpha = Math.min(1, glow);
    gem(g, cx, cy, 30 + v.czHits * 8, th.ruby, t / 2000);
    g.globalAlpha = 1;
    // pickaxe swing on each game
    const sw = Math.sin(t / 140);
    g.save();
    g.translate(cx + 150, cy + 40);
    g.rotate(-0.8 + sw * 0.35);
    g.fillStyle = '#7a4a22';
    g.fillRect(-5, -10, 10, 110);
    g.fillStyle = '#a8aab4';
    g.beginPath();
    g.moveTo(-60, -10);
    g.quadraticCurveTo(0, -36, 60, -10);
    g.quadraticCurveTo(0, -20, -60, -10);
    g.fill();
    g.restore();
  }

  private effect(t: number, e: { tag: string; t0: number }) {
    const { g, W, H } = this;
    const a = (t - e.t0) / 900;
    if (a > 1 || a < 0) return;
    const th = this.theme;
    if (e.tag === 'cherry') {
      g.fillStyle = '#5a3a28';
      for (let i = 0; i < 7; i++) {
        const x = W * (0.15 + i * 0.12);
        const y = -20 + a * H * (0.6 + (i % 3) * 0.15);
        g.beginPath();
        g.ellipse(x, y, 14, 10, i, 0, Math.PI * 2);
        g.fill();
      }
      this.text('ガラッ', W * 0.75, H * 0.25, 34, '#ffe0c0');
    } else if (e.tag === 'suika') {
      g.globalAlpha = 1 - a;
      gem(g, W * 0.78, H * 0.28, 26 + a * 20, ['#c8ffb8', '#2fbf4a', '#0b5a1c'], a * 3);
      g.globalAlpha = 1;
      this.text('キラッ', W * 0.6, H * 0.2, 32, '#d8ffd0');
    } else if (e.tag === 'chance') {
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + a * 2;
        gem(g, W / 2 + Math.cos(ang) * 120 * a, H * 0.42 + Math.sin(ang) * 90 * a, 12, ['#fff4c4', '#ffb000', '#7a4a00'], ang);
      }
      this.text('!!', W / 2, H * 0.42, 70, '#ffd27a');
    } else if (e.tag === 'scherry') {
      g.fillStyle = `rgba(255,20,40,${0.6 * (1 - a)})`;
      g.fillRect(-10, -10, W + 20, H + 20);
      gem(g, W / 2, H * 0.42, 50 + a * 40, th.ruby, a * 4);
      this.text('激', W / 2, H * 0.42, 90, '#ffffff', 'center', th.ruby[2]);
    }
  }

  private banner(t: number, b: LcdBanner) {
    const { g, W, H } = this;
    const a = (t - b.t0) / 1800;
    if (a < 0 || a > 1) return;
    const pop = a < 0.12 ? a / 0.12 : 1;
    const fade = a > 0.8 ? (1 - a) / 0.2 : 1;
    g.save();
    g.globalAlpha = fade;
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(0, H * 0.3, W, H * 0.24);
    g.translate(W / 2, H * 0.42);
    g.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
    const color = b.kind === 'add' || b.kind === 'at' ? '#ffd27a' : b.kind === 'fail' || b.kind === 'czFail' ? '#cfc6c8' : this.theme.ruby[0];
    const size = b.kind === 'add' ? 76 : 50;
    this.text(b.text, 0, 0, size, color);
    if (b.kind === 'add' || b.kind === 'at')
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + a * 3;
        gem(g, Math.cos(ang) * (150 + a * 60), Math.sin(ang) * (60 + a * 30), 10, ['#fff4c4', '#ffb000', '#7a4a00'], ang);
      }
    g.restore();
  }

  private nav(t: number, v: LcdView) {
    const { g, H } = this;
    const y = H - 56;
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(0, y - 40, this.W, 96);
    for (let i = 0; i < 3; i++) {
      const x = this.reelX(i);
      const k = v.nav![i];
      const next = !v.stopped[i] && k === v.stopsDone + 1;
      const s = next ? 74 + 6 * Math.sin(t / 80) : 66;
      g.fillStyle = v.stopped[i] ? 'rgba(80,80,80,0.7)' : next ? this.theme.ruby[1] : 'rgba(120,20,30,0.8)';
      g.strokeStyle = next ? '#ffffff' : 'rgba(255,255,255,0.4)';
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect(x - s / 2, y - s / 2, s, s, 10);
      g.fill();
      g.stroke();
      this.text(String(k), x, y + 2, s * 0.7, v.stopped[i] ? '#999' : '#ffffff');
    }
  }

  private endScreen(t: number, e: NonNullable<LcdView['end']>) {
    const { g, W, H } = this;
    const th = this.theme;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1a0608');
    bg.addColorStop(1, th.rock[1]);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    this.text('RESULT', W / 2, 40, 34, th.trim);
    this.text(`${e.sets}セット  ${e.games}G`, W / 2, 86, 28, '#ffffff');
    this.text(`${e.net >= 0 ? '+' : ''}${e.net}枚`, W / 2, 130, 44, '#ffe9a8');
    const cx = W / 2;
    const cy = H * 0.62;
    const bob = Math.sin(t / 400) * 4;
    if (e.id in END_GEMS) gem(g, cx, cy + bob, 70, END_GEMS[e.id], 0.1);
    else if (e.id === 'ge2' || e.id === 'ge4') {
      const metal = e.id === 'ge2' ? ['#f4f6fa', '#aab0bc', '#5a606c'] : ['#fff4c4', '#e0a82e', '#7a4a00'];
      for (let i = 0; i < 5; i++) gem(g, cx - 60 + i * 30, cy - 20 + bob, 16, th.ruby, i);
      const gr = g.createLinearGradient(0, cy - 10, 0, cy + 60);
      metal.forEach((c, i) => gr.addColorStop(i / 2, c));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx - 110, cy - 10);
      g.lineTo(cx + 110, cy - 10);
      g.lineTo(cx + 85, cy + 60);
      g.lineTo(cx - 85, cy + 60);
      g.closePath();
      g.fill();
    } else if (e.id === 'ge5') {
      const hues = ['#ff4d4d', '#ffb000', '#ffe600', '#3fd06a', '#3f9fff', '#9b5cff'];
      hues.forEach((h, i) => {
        const ang = (i / 6) * Math.PI * 2 + t / 1500;
        gem(g, cx + Math.cos(ang) * 60, cy + Math.sin(ang) * 40 + bob, 26, ['#ffffff', h, '#202020'], ang);
      });
    } else if (e.id === 'six') {
      g.fillStyle = th.trim;
      g.beginPath();
      g.moveTo(cx - 100, cy + 50);
      g.lineTo(cx - 110, cy - 30);
      g.lineTo(cx - 55, cy + 5);
      g.lineTo(cx, cy - 60);
      g.lineTo(cx + 55, cy + 5);
      g.lineTo(cx + 110, cy - 30);
      g.lineTo(cx + 100, cy + 50);
      g.closePath();
      g.fill();
      for (const [dx, dy, r] of [[0, -60, 22], [-110, -30, 14], [110, -30, 14], [0, 25, 20]] as const) gem(g, cx + dx, cy + dy + bob, r, th.ruby, 0);
    } else {
      // default: three miners with helmet lamps
      for (let i = -1; i <= 1; i++) {
        const x = cx + i * 90;
        g.fillStyle = '#2a1a12';
        g.beginPath();
        g.ellipse(x, cy + 40, 30, 46, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#e0b080';
        g.beginPath();
        g.arc(x, cy - 18, 20, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#d8a020';
        g.beginPath();
        g.arc(x, cy - 24, 22, Math.PI, 0);
        g.fill();
        g.fillStyle = '#fff6b0';
        g.beginPath();
        g.arc(x, cy - 36, 6, 0, Math.PI * 2);
        g.fill();
      }
    }
    this.text(e.name, W / 2, H - 34, 26, '#ffffff');
  }
}
