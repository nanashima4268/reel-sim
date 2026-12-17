import type { ArtState } from '../engine/art.ts';
import type { FoxLever, FoxOutcome, FoxStage } from '../engine/show-m3.ts';

/**
 * Machine #3's LCD picture (docs/specs/presentation-m3.md): a 2D canvas laid out in millimetres of the 210 x 155 mm screen,
 * with the sizes measured on machines of 2009-2010 (docs/research/cabinet-art-look.md). It draws only what the player is
 * being told: the stage the presentation lottery shows, the results after their pause, and the counts of a running ART.
 */
export const SCREEN_W = 210;
export const SCREEN_H = 155;

export interface FoxView {
  stage: FoxStage;
  mode: string;
  /** a running ART as the player knows it (null before it is announced) */
  art: { state: ArtState; left: number; set: number; net: number } | null;
  /** press number (1..3) per reel, or null */
  nav: number[] | null;
  stopped: boolean[];
  /** the reels are spinning or being stopped */
  playing: boolean;
}

type Picture = 'street' | 'forest' | 'stage' | 'dancer-white' | 'dancer-black' | 'mask-white' | 'mask-black';
const PICTURES: Picture[] = ['street', 'forest', 'stage', 'dancer-white', 'dancer-black', 'mask-white', 'mask-black'];

/** expectation colours, white..rainbow (rainbow is drawn as a gradient) */
const TIER = ['#f3efe4', '#3f9bff', '#ffd23a', '#ff3b2f', '#ffbf1f', 'rainbow'];
const STEP_KANJI = ['', '壱', '弐', '参'];
/** fonts loaded by main.ts for the shrine layout */
const BRUSH = 'Matsuri, serif';
const ROUND = 'Omatsuri, sans-serif';

/** something shown for a while: `at` start (ms), `ms` length */
type Shot =
  | { kind: 'cut'; at: number; ms: number; tier: number }
  | { kind: 'lantern' | 'drum' | 'dark' | 'flash'; at: number; ms: number }
  | { kind: 'title'; at: number; ms: number; text: string; sub: string; tier: number }
  | { kind: 'add'; at: number; ms: number; games: number; tier: number }
  | { kind: 'part'; at: number; ms: number }
  | { kind: 'battle'; at: number; ms: number; win: boolean };

const ease = (u: number) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));

export class FoxScreen {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly pics = new Map<Picture, HTMLImageElement>();
  private shots: Shot[] = [];
  /** the normal scene last shown: the プレ前兆 keeps it */
  private scene = 0;
  /** first-stop lantern colour of this game */
  private lamp: FoxLever['lamp'] = 'none';
  /** AT add told at the lever (tier 3 or 5) until the result */
  private notice = -1;
  private judge = -1;
  private end: { sets: number; games: number; net: number } | null = null;
  private endAt: { at: number; end: { sets: number; games: number; net: number } } | null = null;
  private nextLamp: FoxLever['lamp'] = 'none';
  private flash = false;
  private drawnAt = -1e9;
  private still = '';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
    for (const p of PICTURES) {
      const img = new Image();
      img.src = `/lcd/fox-${p}.webp`;
      img.onload = () => (this.still = '');
      this.pics.set(p, img);
    }
  }

  lever(now: number, l: FoxLever) {
    this.end = null;
    this.lamp = 'none';
    this.notice = l.notice;
    this.judge = l.judgeTier;
    this.nextLamp = l.lamp;
    this.flash = l.flash;
    const fx = l.fx;
    if (fx === 'lantern' || fx === 'drum' || fx === 'dark') this.shots.push({ kind: fx, at: now, ms: fx === 'dark' ? 1100 : 1300 });
    else if (fx.startsWith('mask')) this.shots.push({ kind: 'cut', at: now + 60, ms: 1500, tier: Number(fx.slice(4)) });
  }


  /** `n` = how many reels are stopped now */
  stop(now: number, n: number) {
    if (n === 1) this.lamp = this.nextLamp;
    if (n === 3 && this.flash) this.shots.push({ kind: 'flash', at: now, ms: 520 });
  }

  /** a result, shown when its pause ends. `end` = the summary of an ART that ended */
  outcome(now: number, o: FoxOutcome, end?: { sets: number; games: number; net: number }) {
    const at = now + ('hold' in o ? o.hold : 0);
    // a result the boards close over shows once they open again (close 0.28 s + 1.5 s)
    const after = at + 1800;
    if (o.kind === 'preWin' && o.target === 'art') this.shots.push({ kind: 'title', at: after, ms: 3000, text: '狐宵祭', sub: 'ART', tier: 4 });
    else if (o.kind === 'artWin') this.shots.push({ kind: 'title', at: after, ms: 3000, text: '狐宵祭', sub: 'ART', tier: 4 });
    else if (o.kind === 'preFail' && !o.quiet) this.shots.push({ kind: 'part', at, ms: 1600 });
    else if (o.kind === 'preGoOn') this.shots.push({ kind: 'title', at, ms: 2000, text: 'まだ続く', sub: '', tier: 3 });
    else if (o.kind === 'add') this.shots.push({ kind: 'add', at, ms: 2200, games: o.games, tier: o.tier });
    else if (o.kind === 'cont') {
      this.shots.push({ kind: 'battle', at, ms: 1800, win: true });
      this.shots.push({ kind: 'title', at: after, ms: 2600, text: '継続', sub: `第${o.set}幕`, tier: 4 });
    } else if (o.kind === 'end') {
      this.shots.push({ kind: 'battle', at, ms: 1800, win: false });
      this.shots.push({ kind: 'title', at: at + 900, ms: 2400, text: '終幕', sub: '', tier: 0 });
      if (end) this.endAt = { at: at + 900, end };
    }
    if (o.kind === 'add' || o.kind === 'cont' || o.kind === 'end') this.notice = -1;
  }

  /** Draws when something moves (at most `fps`); returns whether the canvas changed. */
  frame(now: number, v: FoxView, fps = 30): boolean {
    if (this.endAt && now >= this.endAt.at) ((this.end = this.endAt.end), (this.endAt = null));
    this.shots = this.shots.filter((s) => now < s.at + s.ms);
    const busy = this.shots.some((s) => now >= s.at) || v.stage.kind === 'pre' || v.stage.kind === 'art' || v.stage.kind === 'held' || (v.stage.kind === 'normal' && v.stage.fires > 0);
    const key = JSON.stringify([v.stage, v.mode, v.art, v.nav, v.stopped, v.playing, this.lamp, this.notice, this.judge, this.end]);
    // the backdrop drifts slowly: 8 frames a second are enough when nothing else moves
    const every = busy ? 1000 / fps : 125;
    if (key === this.still && now - this.drawnAt < every - 2) return false;
    this.still = key;
    this.drawnAt = now;
    this.draw(now, v);
    return true;
  }

  private draw(now: number, v: FoxView) {
    const g = this.g;
    const k = this.canvas.width / SCREEN_W;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    const st = v.stage;
    if (st.kind === 'normal') this.scene = st.scene;
    // shake for the drum
    const drum = this.active('drum', now);
    if (drum) {
      const u = (now - drum.at) / drum.ms;
      g.translate(Math.sin(u * 60) * 2.2 * (1 - u), Math.cos(u * 47) * 1.4 * (1 - u));
    }
    const pic: Picture =
      v.mode !== 'normal' || st.kind === 'art' || st.kind === 'held' ? 'stage'
        : st.kind === 'normal' || (st.kind === 'pre' && st.phase === 'pre') ? (this.scene === 1 ? 'forest' : 'street')
          : 'forest';
    this.backdrop(pic, now);
    if (st.kind === 'pre') this.pre(st, now);
    if (st.kind === 'prep') this.veil('rgba(10,6,30,0.35)');
    if (st.kind === 'held') this.held(now);
    if (v.mode === 'BB' || v.mode === 'RB') this.bonus(v.mode);
    if (st.kind === 'art' && st.battle && v.mode === 'normal') this.battle(st.battle, now);
    if (st.kind === 'normal' && st.fires) this.fires(st.fires, now);
    if (v.art && v.mode === 'normal' && st.kind !== 'held') this.counts(v, now);
    if (v.nav || (st.kind === 'prep' && v.playing)) this.navigation(v);
    if (this.notice >= 0 && v.mode === 'normal') this.frameGlow(this.notice, now);
    for (const s of this.shots) if (now >= s.at) this.shot(s, now);
    if (this.end && v.mode === 'normal' && !v.playing) this.summary(this.end);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private active(kind: Shot['kind'], now: number) {
    return this.shots.find((s) => s.kind === kind && now >= s.at);
  }

  private backdrop(p: Picture, now: number) {
    const g = this.g;
    const img = this.pics.get(p)!;
    if (!img.complete || !img.naturalWidth) {
      g.fillStyle = '#1a0d2a';
      g.fillRect(-5, -5, SCREEN_W + 10, SCREEN_H + 10);
      return;
    }
    // cover the screen, 6% larger, drifting sideways over 40 s
    const s = Math.max(SCREEN_W / img.naturalWidth, SCREEN_H / img.naturalHeight) * 1.06;
    const w = img.naturalWidth * s;
    const h = img.naturalHeight * s;
    const dx = (Math.sin((now / 40000) * Math.PI * 2) * (w - SCREEN_W)) / 2;
    g.drawImage(img, (SCREEN_W - w) / 2 + dx, (SCREEN_H - h) / 2, w, h);
  }

  private veil(color: string) {
    this.g.fillStyle = color;
    this.g.fillRect(-5, -5, SCREEN_W + 10, SCREEN_H + 10);
  }

  private fill(tier: number, x0: number, x1: number): string | CanvasGradient {
    if (TIER[tier] !== 'rainbow') return tier === 4 ? this.gold(x0, x1) : TIER[tier];
    const gr = this.g.createLinearGradient(x0, 0, x1, 0);
    ['#ff3b3b', '#ffb02e', '#ffe94a', '#4ee06a', '#3fa8ff', '#b05cff'].forEach((c, i) => gr.addColorStop(i / 5, c));
    return gr;
  }

  private gold(x0: number, x1: number) {
    const gr = this.g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, '#ffe9a0');
    gr.addColorStop(0.5, '#ffb81c');
    gr.addColorStop(1, '#fff1b8');
    return gr;
  }

  /** text in mm: brush or round face, a dark outline */
  private text(s: string, x: number, y: number, size: number, opt: { font?: string; fill?: string | CanvasGradient; align?: CanvasTextAlign; line?: number; base?: CanvasTextBaseline } = {}) {
    const g = this.g;
    g.font = `${size}px ${opt.font ?? BRUSH}`;
    g.textAlign = opt.align ?? 'center';
    g.textBaseline = opt.base ?? 'middle';
    g.lineJoin = 'round';
    g.lineWidth = opt.line ?? size * 0.16;
    g.strokeStyle = '#1b0a14';
    g.strokeText(s, x, y);
    g.fillStyle = opt.fill ?? '#f3efe4';
    g.fillText(s, x, y);
  }

  /** pictures scaled once to the size they are drawn at (scaling a large picture every frame is slow on phones) */
  private readonly scaled = new Map<string, HTMLCanvasElement>();

  private image(p: Picture, cx: number, cy: number, h: number, alpha = 1) {
    const img = this.pics.get(p)!;
    if (!img.complete || !img.naturalWidth) return;
    const w = (img.naturalWidth / img.naturalHeight) * h;
    const k = this.canvas.width / SCREEN_W;
    const key = `${p}:${Math.round(h * k)}`;
    let c = this.scaled.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      this.scaled.set(key, c);
    }
    const g = this.g;
    g.globalAlpha = alpha;
    g.drawImage(c, cx - w / 2, cy - h / 2, w, h);
    g.globalAlpha = 1;
  }

  /** 前兆: the procession of lights, the upper stage's red, and the 3-game 面合わせ */
  private pre(st: Extract<FoxStage, { kind: 'pre' }>, now: number) {
    if (st.phase === 'pre') return;
    if (st.phase === 'deep' || st.phase === 'deep2') {
      this.veil(st.phase === 'deep2' ? 'rgba(120,10,20,0.38)' : 'rgba(8,10,40,0.42)');
      // fox fires walking in a line from the back of the forest (狐の嫁入り)
      for (let i = 0; i < 9; i++) {
        const u = ((now / 9000 + i / 9) % 1);
        const x = 40 + u * 140;
        const y = 92 - Math.sin(u * Math.PI) * 18 + Math.sin(now / 400 + i) * 1.2;
        this.orb(x, y, 3 + u * 3, st.phase === 'deep2' ? '#ff6a3a' : '#7fd7ff', 0.5 + 0.5 * Math.sin(now / 200 + i * 2));
      }
      this.vertical(st.phase === 'deep2' ? '宵宮' : '狐の嫁入り', 192, 16, 14, st.phase === 'deep2' ? '#ffcf6a' : '#f3efe4');
      return;
    }
    // 面合わせ: the white and the black mask come closer each game
    this.veil('rgba(10,4,20,0.55)');
    const gap = st.phase === 'shot' ? 26 : [0, 70, 48, 26][st.step];
    const bob = Math.sin(now / 500) * 1.5;
    this.image('mask-white', SCREEN_W / 2 - gap, 78 + bob, 70);
    this.image('mask-black', SCREEN_W / 2 + gap, 78 - bob, 70);
    const x0 = SCREEN_W / 2 - 50;
    // the round face: the brush face's わ reads as ち
    this.text('面合わせ', SCREEN_W / 2, 22, 20, { font: ROUND, fill: this.fill(st.title, x0, x0 + 100) });
    if (st.phase === 'rush') this.text(STEP_KANJI[st.step], 18, 22, 16, { fill: '#f3efe4' });
  }

  private vertical(s: string, x: number, y: number, size: number, fill: string) {
    [...s].forEach((c, i) => this.text(c, x, y + i * size * 1.05, size, { fill }));
  }

  private orb(x: number, y: number, r: number, color: string, a: number) {
    const g = this.g;
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.4);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.25, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a;
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr;
    g.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  /** a bonus waiting to be lined up */
  private held(now: number) {
    const g = this.g;
    const gr = g.createRadialGradient(105, 78, 10, 105, 78, 120);
    gr.addColorStop(0, 'rgba(255,230,150,0.55)');
    gr.addColorStop(1, 'rgba(120,20,10,0.6)');
    g.fillStyle = gr;
    g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const s = 1 + Math.sin(now / 350) * 0.03;
    this.text('大当り', SCREEN_W / 2, 66, 46 * s, { fill: this.gold(50, 160) });
    this.text('揃えよ', SCREEN_W / 2, 118, 16, { fill: '#fff4d8' });
  }

  private bonus(mode: string) {
    this.veil('rgba(40,0,10,0.25)');
    this.text(mode === 'BB' ? '大祭' : '小祭', SCREEN_W / 2, 30, 30, { fill: this.gold(70, 140) });
  }

  /** the battle 面比べ: white (left) against black (right) */
  private battle(step: number, now: number) {
    const g = this.g;
    this.veil('rgba(10,4,24,0.45)');
    const res = this.active('battle', now) as Extract<Shot, { kind: 'battle' }> | undefined;
    const u = res ? ease((now - res.at) / 700) : 0;
    const close = [0, 46, 34, 26][step];
    const sway = Math.sin(now / 600) * 2;
    if (step === 3 && this.judge >= 0) {
      const x = SCREEN_W / 2;
      const gr = g.createRadialGradient(x, 85, 5, x, 85, 80);
      const c = this.judge === 5 ? '#ffffff' : TIER[this.judge];
      gr.addColorStop(0, c);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.55;
      g.fillStyle = gr;
      g.fillRect(0, 0, SCREEN_W, SCREEN_H);
      g.globalAlpha = 1;
      // the colour also runs round the edge, to read on the red stage
      this.frameGlow(this.judge, now);
    }
    const wx = SCREEN_W / 2 - close + sway - (res && !res.win ? u * 120 : 0);
    const bx = SCREEN_W / 2 + close - sway + (res && res.win ? u * 120 : 0);
    this.image('dancer-black', bx, 92, 122, res && res.win ? 1 - u : 1);
    this.image('dancer-white', wx, 92, 122, res && !res.win ? 1 - u : 1);
    if (!res) this.text(step === 3 ? '決着' : '面比べ', SCREEN_W / 2, 24, 18, { fill: '#f3efe4' });
    if (step === 1 && !res) this.text('VS', SCREEN_W / 2, 92, 20, { font: ROUND, fill: this.gold(90, 120) });
  }

  private fires(n: number, now: number) {
    for (let i = 0; i < n; i++) {
      const x = SCREEN_W / 2 + (i - (n - 1) / 2) * 16;
      this.orb(x, 18 + Math.sin(now / 450 + i * 1.7) * 2, 3.2, '#8fe0ff', 0.75 + 0.25 * Math.sin(now / 300 + i));
    }
  }

  /** hanging lanterns with the counts: games left at the top left, medals won at the top right */
  private counts(v: FoxView, now: number) {
    const a = v.art!;
    const prep = a.state === 'prep';
    this.lantern(28, now, prep ? '支度' : '残り', prep ? '' : String(a.left), 'G');
    this.lantern(SCREEN_W - 28, now + 700, '獲得', String(a.net), '枚');
    if (!prep && a.set > 0) this.text(`第${a.set}幕`, 56, 10, 7, { font: BRUSH, align: 'left', fill: '#f3efe4' });
    // the band at the foot, 19 mm
    const g = this.g;
    g.fillStyle = 'rgba(14,6,24,0.72)';
    g.fillRect(0, SCREEN_H - 19, SCREEN_W, 19);
    this.text(prep ? '祭りの支度' : '狐宵祭', SCREEN_W / 2, SCREEN_H - 9.5, 10, { fill: prep ? '#f3efe4' : this.gold(80, 130) });
  }

  private lantern(cx: number, now: number, label: string, value: string, unit: string) {
    const g = this.g;
    const sway = this.active('lantern', now) ? 0.12 : 0.03;
    g.save();
    g.translate(cx, 0);
    g.rotate(Math.sin(now / 900) * sway);
    g.strokeStyle = '#2a1408';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 5);
    g.stroke();
    // wide enough for three digits and the unit
    const w = 48;
    const h = 40;
    const y = 5 + h / 2 + 3;
    const body = g.createRadialGradient(0, y, 3, 0, y, w * 0.7);
    const tint = this.lamp === 'red' ? ['#fff0c0', '#ff4a2a', '#8a0f08'] : this.lamp === 'blue' ? ['#e8f6ff', '#3aa0ff', '#0b2a6a'] : ['#fff3c8', '#ff8a2a', '#9a2a0c'];
    tint.forEach((c, i) => body.addColorStop(i / 2, c));
    g.fillStyle = '#1b0a06';
    g.fillRect(-w * 0.32, 5, w * 0.64, 3.5);
    g.fillRect(-w * 0.32, y + h / 2 - 0.5, w * 0.64, 3.5);
    g.beginPath();
    g.ellipse(0, y, w / 2, h / 2, 0, 0, Math.PI * 2);
    g.fillStyle = body;
    g.fill();
    g.strokeStyle = 'rgba(90,20,6,0.55)';
    g.lineWidth = 0.6;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.ellipse(0, y + (i * h) / 8, (w / 2) * Math.sqrt(1 - (i / 4) ** 2), 1.2, 0, 0, Math.PI * 2);
      g.stroke();
    }
    this.text(label, 0, y - 11, 6.4, { fill: '#2a0c04', line: 0.01 });
    // the number 13 mm high, the unit at 0.64
    const size = 13 / 0.72;
    if (value) {
      g.font = `${size}px ${ROUND}`;
      const nw = g.measureText(value).width;
      g.font = `${size * 0.64}px ${ROUND}`;
      const uw = g.measureText(unit).width;
      const x0 = -(nw + uw) / 2;
      this.text(value, x0, y + 9, size, { font: ROUND, align: 'left', base: 'alphabetic', fill: '#fffdf2', line: size * 0.14 });
      this.text(unit, x0 + nw, y + 9, size * 0.64, { font: ROUND, align: 'left', base: 'alphabetic', fill: '#fffdf2', line: size * 0.1 });
    }
    g.restore();
  }

  /** three circles at mid height: the next one large (50 mm) and gold, the rest 30 mm; "？" while the order is not told */
  private navigation(v: FoxView) {
    const g = this.g;
    const next = v.nav ? Math.min(...v.nav.filter((_, r) => !v.stopped[r])) : 0;
    for (let r = 0; r < 3; r++) {
      const x = SCREEN_W / 2 + (r - 1) * 62;
      const y = 84;
      const n = v.nav ? v.nav[r] : 0;
      const big = v.nav ? n === next && !v.stopped[r] : false;
      const done = v.nav ? v.stopped[r] : false;
      const d = big ? 50 : 30;
      g.globalAlpha = done ? 0.35 : 1;
      g.beginPath();
      g.arc(x, y, d / 2, 0, Math.PI * 2);
      const face = g.createRadialGradient(x, y - d * 0.15, 2, x, y, d / 2);
      face.addColorStop(0, big ? '#fff6d0' : '#fdfbf4');
      face.addColorStop(1, big ? '#ffb21c' : '#d8cfc0');
      g.fillStyle = face;
      g.fill();
      g.lineWidth = big ? 3 : 2;
      g.strokeStyle = big ? '#b0150c' : '#5a2a1a';
      g.stroke();
      this.text(n ? String(n) : '？', x, y + d * 0.04, d * 0.62, { font: ROUND, fill: big ? '#b0150c' : '#3a1a10', line: d * 0.06 });
      g.globalAlpha = 1;
    }
  }

  private frameGlow(tier: number, now: number) {
    const g = this.g;
    g.lineWidth = 5 + Math.sin(now / 120) * 1.2;
    g.strokeStyle = this.fill(tier, 0, SCREEN_W);
    g.strokeRect(2.5, 2.5, SCREEN_W - 5, SCREEN_H - 5);
  }

  private shot(s: Shot, now: number) {
    const g = this.g;
    const u = (now - s.at) / s.ms;
    const fade = u > 0.85 ? (1 - u) / 0.15 : 1;
    if (s.kind === 'cut') {
      // the white mask flies in over rays of the expectation colour
      const x = SCREEN_W / 2 + (1 - ease(u * 4)) * 150;
      g.save();
      g.globalAlpha = fade;
      g.translate(x, 80);
      const c = this.fill(s.tier, -100, 100);
      for (let i = 0; i < 16; i++) {
        g.rotate(Math.PI / 8);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(140, -9);
        g.lineTo(140, 9);
        g.closePath();
        g.fillStyle = c;
        g.globalAlpha = fade * (i % 2 ? 0.35 : 0.7);
        g.fill();
      }
      g.restore();
      this.image('mask-white', x, 80, 96, fade);
      g.globalAlpha = 1;
    } else if (s.kind === 'dark') {
      this.veil(`rgba(0,0,0,${0.82 * Math.sin(Math.PI * clamp01(u))})`);
      if (u > 0.3 && u < 0.8) this.orb(SCREEN_W / 2, 70, 4, '#ffd36a', 1);
    } else if (s.kind === 'drum') {
      for (let i = 0; i < 3; i++) {
        const r = ((u * 3 + i / 3) % 1) * 90;
        g.globalAlpha = (1 - r / 90) * 0.6;
        g.strokeStyle = '#ffcf6a';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(SCREEN_W / 2, SCREEN_H / 2, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    } else if (s.kind === 'lantern') {
      for (let i = 0; i < 3; i++) {
        const drop = ease(u * 3) * 30;
        g.save();
        g.translate(45 + i * 60, drop - 22);
        g.rotate(Math.sin(now / 160 + i) * 0.25 * (1 - u));
        const gr = g.createRadialGradient(0, 0, 1, 0, 0, 10);
        gr.addColorStop(0, '#fff3c8');
        gr.addColorStop(1, '#e2501c');
        g.globalAlpha = fade;
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(0, 0, 8, 10, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.globalAlpha = 1;
    } else if (s.kind === 'flash') {
      // an amber sweep, not a white flash (the one white flash belongs to the biggest moment of machine #2)
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = `rgba(255,120,40,${0.6 * (1 - clamp01(u))})`;
      g.fillRect(0, 0, SCREEN_W, SCREEN_H);
      g.globalCompositeOperation = 'source-over';
    } else if (s.kind === 'title') {
      const k = 0.8 + 0.2 * ease(u * 5);
      g.globalAlpha = fade;
      this.veil('rgba(20,4,12,0.45)');
      this.text(s.text, SCREEN_W / 2, 70, 40 * k, { fill: this.fill(s.tier, 40, 170) });
      if (s.sub) this.text(s.sub, SCREEN_W / 2, 112, 18, { font: s.sub === 'ART' ? ROUND : BRUSH, fill: '#fff4d8' });
      g.globalAlpha = 1;
    } else if (s.kind === 'add') {
      // the number 77 mm high, "+" 0.64 and "G" 0.5 of it, side by side on one baseline
      g.globalAlpha = fade;
      const gr = g.createRadialGradient(105, 90, 10, 105, 90, 110);
      gr.addColorStop(0, 'rgba(255,170,40,0.7)');
      gr.addColorStop(1, 'rgba(120,10,0,0.5)');
      g.fillStyle = gr;
      g.fillRect(0, 0, SCREEN_W, SCREEN_H);
      const size = (77 / 0.72) * (0.85 + 0.15 * ease(u * 6));
      const num = String(s.games);
      g.font = `${size}px ${ROUND}`;
      const nw = g.measureText(num).width * 0.92;
      g.font = `${size * 0.64}px ${ROUND}`;
      const pw = g.measureText('+').width;
      g.font = `${size * 0.5}px ${ROUND}`;
      const gw = g.measureText('G').width;
      let x = (SCREEN_W - (pw + nw + gw)) / 2;
      const base = 118;
      const fill = this.fill(s.tier === 5 ? 5 : 4, x, x + pw + nw + gw);
      this.text('+', x, base, size * 0.64, { font: ROUND, align: 'left', base: 'alphabetic', fill });
      x += pw;
      this.text(num, x, base, size, { font: ROUND, align: 'left', base: 'alphabetic', fill });
      x += nw;
      this.text('G', x, base, size * 0.5, { font: ROUND, align: 'left', base: 'alphabetic', fill });
      g.globalAlpha = 1;
    } else if (s.kind === 'part') {
      // the masks pull apart and the dark comes back
      g.globalAlpha = 1 - clamp01(u);
      const gap = 26 + ease(u) * 120;
      this.image('mask-white', SCREEN_W / 2 - gap, 78, 70, 1 - clamp01(u));
      this.image('mask-black', SCREEN_W / 2 + gap, 78, 70, 1 - clamp01(u));
      g.globalAlpha = 1;
    }
  }

  private summary(e: { sets: number; games: number; net: number }) {
    const g = this.g;
    g.fillStyle = 'rgba(14,6,24,0.72)';
    g.fillRect(30, 46, 150, 66);
    this.text('終幕', SCREEN_W / 2, 60, 16, { fill: '#f3efe4' });
    this.text(`${e.sets}幕　${e.games}G　${e.net >= 0 ? '+' : ''}${e.net}枚`, SCREEN_W / 2, 92, 13, { font: ROUND, fill: this.gold(50, 160) });
  }
}
