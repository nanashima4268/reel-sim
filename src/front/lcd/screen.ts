/**
 * The machine #2 LCD, drawn with WebGL into a render target that the cabinet shows on its screen.
 * It only shows what main.ts tells it (the Director's decisions and the AT numbers); it decides
 * nothing about the game. Timings are in TIMING (仮値, design.md §3).
 */
import * as THREE from 'three';
import type { AfterShow, LeverShow, Outcome, Stage } from '../../engine/show.ts';
import { LCD_RECT, type RubyTheme } from '../art-m2.ts';
import { END_ART_H, END_ART_W, drawEndArt } from './end-art.ts';
import { Background, type BgParams, mixRgb, type Rgb, rgb } from './bg.ts';
import {
  clamp01, easeIn, easeOut, gemTexture, glowTexture, NUM_FONT, paint, pop, Quad, RAINBOW, span, TextQuad,
  type TextStyle, TIER_COLORS, visualRng,
} from './draw.ts';

export const LCD_W = 1280;
export const LCD_H = Math.round((LCD_W * (LCD_RECT.y1 - LCD_RECT.y0)) / (LCD_RECT.x1 - LCD_RECT.x0));

/** Timing of each effect in ms (design values, not measured on real machines). */
export const TIMING = {
  cutIn: { delay: 60, in: 160, hold: 700, out: 200 },
  lantern: 900,
  rock: 1100,
  quake: { dark: 120, hold: 420, shake: 700 },
  ore: { in: 140 },
  flash: 380,
  notice: 1200,
  banner: { in: 220, hold: 1500, out: 300 },
  rushStep: 500,
};

/**
 * Sound cues: what the screen starts showing, at the moment it starts (design.md §7). The sound
 * thread turns them into sounds; the screen never plays audio itself.
 */
export type LcdCue =
  | { cue: 'lever'; fx: 'lantern' | 'rock' | 'quake'; ctx: CueCtx }
  /** pickaxe cut-in enters; the hit lands TIMING.cutIn.in ms later */
  | { cue: 'pick'; tier: number; ctx: CueCtx }
  /** push-order navigation appears (AT, at the lever) */
  | { cue: 'nav' }
  /** AT add announced at the lever (band above the reels) */
  | { cue: 'notice'; tier: number }
  /** 継続ジャッジ colour on the last game of a set */
  | { cue: 'judgeColor'; tier: number }
  | { cue: 'ore'; color: 'blue' | 'red' }
  | { cue: 'flash' }
  /** the stage on screen changed */
  | { cue: 'stage'; stage: 'normal' | 'pre' | 'deep' | 'deep2' | 'rush' | 'shot' | 'cz' | 'at' | 'judge' | 'end'; step?: number; tier?: number }
  /** an outcome is pending: the pause (ため) before it starts now and lasts `ms` */
  | { cue: 'hold'; ms: number }
  /** an outcome banner appears */
  | { cue: 'result'; kind: Outcome['kind']; target?: string; games?: number; tier?: number; set?: number }
  /** an AT end screen appears */
  | { cue: 'endScreen'; id: string };

/** where a lever effect plays: normal play, a 前兆 (real or fake look the same), CZ, AT */
export type CueCtx = 'normal' | 'pre' | 'cz' | 'at';

export interface LcdFrame {
  stage: Stage;
  set: number;
  setLeft: number;
  gapLeft: number;
  /** net medals of the running AT */
  net: number;
  czLeft: number;
  czGames: number;
  /** press number per reel (1..3), or null */
  nav: number[] | null;
  stopped: boolean[];
  stopsDone: number;
  end: { id: string; name: string; sets: number; games: number; net: number } | null;
}

/** end-screen glow colour by screen id */
const END_GLOW: Record<string, string> = { odd: '#2f7fe0', even: '#2fbf4a', high: '#9b3fe0', ge2: '#dfe6f0', ge4: '#ffcf5a', six: '#ff3040' };
const GOLD: [string, string, string] = ['#fff4c4', '#ffb000', '#7a4a00'];

const style = (size: number, fill: TextStyle['fill'], outer = '#ffffff', inner = '#1a0004', glow?: string): TextStyle => ({
  size,
  fill,
  strokes: [[inner, 0.1], [outer, 0.07]],
  glow,
});
const tierStyle = (size: number, tier: number): TextStyle =>
  tier >= 5 ? style(size, 'rainbow', '#ffffff', '#20002a', '#ffffff') : style(size, [TIER_COLORS[tier][0], TIER_COLORS[tier][1]], '#ffffff', '#14060a', TIER_COLORS[tier][2]);

interface Particle {
  q: Quad;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  t0: number;
  life: number;
  size: number;
  grav: number;
}

export class LcdScreen {
  readonly target: THREE.WebGLRenderTarget;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(0, LCD_W, 0, -LCD_H, -100, 100);
  theme: RubyTheme;
  /** receives sound cues (set by main.ts) */
  onCue: ((c: LcdCue) => void) | null = null;
  private cues: { at: number; c: LcdCue }[] = [];

  private bg = new Background(LCD_W, LCD_H);
  private rnd = visualRng(7);
  private glowTex = glowTexture();
  private gemTex = new Map<string, THREE.Texture>();
  private particles: Particle[] = [];

  // lever / stop / settle timeline
  private leverAt = -1e9;
  private show: LeverShow | null = null;
  private stopAt = [-1e9, -1e9, -1e9];
  private settleAt = -1e9;
  private outcomes: { o: Outcome; at: number }[] = [];
  private stageAt = 0;
  private lastStageKey = '';
  /** the frame drawn last; kept on screen until an outcome takes over (see settle) */
  private lastFrame: LcdFrame | null = null;
  private lastCueStage = '';
  private navShown = false;
  private held: LcdFrame | null = null;
  private holdUntil = -1e9;

  // parts
  private stageName = new TextQuad(style(34, ['#fff0d8', '#e8c9a0'], '#2a0a04', '#000000'));
  private topBand = new Quad(null, LCD_W, 104);
  private atTitle = new TextQuad(style(40, ['#fff2b8', '#e0a020'], '#ffffff', '#3a1400', '#ff9a00'));
  private setText = new TextQuad({ size: 44, fill: ['#ffffff', '#ffd27a'], strokes: [['#2a0a00', 0.12]], font: NUM_FONT, weight: 800 });
  private leftLabel = new TextQuad(style(30, '#ffffff', '#000000', '#000000'));
  private leftNum = new TextQuad({ size: 92, fill: ['#ffffff', '#ffe08a'], strokes: [['#3a1000', 0.1], ['#ffffff', 0.04]], font: NUM_FONT, weight: 800, glow: '#ff9a00' });
  private netText = new TextQuad({ size: 54, fill: ['#fff6d0', '#ffc94a'], strokes: [['#2a0a00', 0.12]], font: NUM_FONT, weight: 800 });
  private judgeTitle = new TextQuad(style(46, ['#ffffff', '#ffd0d0'], '#ffffff', '#5a0010', '#ff3040'));
  private rushTitle = new TextQuad(style(64, '#ffffff'));
  private dots = [0, 1, 2].map(() => new Quad(null, 34, 34));
  private navBoxes = [0, 1, 2].map(() => new Quad(null, 150, 150));
  private navNums = [0, 1, 2].map(() => new TextQuad({ size: 120, fill: '#ffffff', strokes: [['#5a0010', 0.1]], font: NUM_FONT, weight: 800 }));
  private ores = [0, 1, 2].map(() => new Quad(null, 70, 70));
  private oreGlow = [0, 1, 2].map(() => new Quad(null, 190, 190, true));
  private lanterns = Array.from({ length: 10 }, () => new Quad(null, 46, 62));
  private czLabel = new TextQuad(style(44, ['#ffd0d6', '#ff4058'], '#ffffff', '#3a0008', '#ff2040'));
  private czLeft = new TextQuad({ size: 64, fill: ['#ffffff', '#ffd0d6'], strokes: [['#3a0008', 0.12]], font: NUM_FONT, weight: 800 });
  private noticeBand = new Quad(null, LCD_W, 60, true);
  private pick = new Quad(null, 520, 420);
  private pickText = new TextQuad(style(120, '#ffffff'));
  private cutGlow = new Quad(null, 900, 900, true);
  private lantern = new Quad(null, 150, 210);
  private lanternGlow = new Quad(null, 520, 520, true);
  private banner = new TextQuad(style(110, '#ffffff'));
  private bannerSub = new TextQuad(style(48, '#ffffff'));
  private bannerBack = new Quad(null, LCD_W, 300);
  private burst = new Quad(null, 1400, 1400, true);
  private endPanel = new Quad(null, LCD_W, LCD_H);
  private endTitle = new TextQuad(style(64, ['#fff2b8', '#e0a020'], '#ffffff', '#3a1400', '#ffb000'));
  private endLine = new TextQuad({ size: 56, fill: '#ffffff', strokes: [['#1a0004', 0.12]], font: NUM_FONT, weight: 800 });
  private endNet = new TextQuad({ size: 120, fill: ['#fff6d0', '#ffc94a'], strokes: [['#2a0a00', 0.1], ['#ffffff', 0.04]], font: NUM_FONT, weight: 800, glow: '#ff9a00' });
  private endName = new TextQuad(style(40, '#ffffff', '#000000', '#000000'));
  private endGem = new Quad(null, 300, 300);
  private endArt = new Map<string, THREE.Texture>();
  private endGlow = new Quad(null, 800, 800, true);

  constructor(theme: RubyTheme) {
    this.theme = theme;
    this.target = new THREE.WebGLRenderTarget(LCD_W, LCD_H);
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.target.texture.anisotropy = 4;
    this.camera.position.z = 10;
    this.scene.add(this.bg.mesh);
    const order: Quad[] = [
      this.lanternGlow, this.lantern, ...this.oreGlow, ...this.ores, this.cutGlow, this.pick, this.pickText,
      this.topBand, this.stageName, this.atTitle, this.setText, this.leftLabel, this.leftNum, this.judgeTitle, ...this.dots,
      this.rushTitle, ...this.lanterns, this.czLabel, this.czLeft, this.netText, this.noticeBand,
      ...this.navBoxes, ...this.navNums, this.endPanel, this.endGlow, this.endGem, this.endTitle, this.endLine, this.endNet,
      this.endName, this.bannerBack, this.burst, this.banner, this.bannerSub,
    ];
    order.forEach((q, i) => {
      q.mesh.renderOrder = i + 10;
      this.scene.add(q.mesh);
    });
    this.makeStatic();
    for (let i = 0; i < 60; i++) {
      const q = new Quad(this.glowTex, 1, 1, true);
      q.mesh.renderOrder = 5;
      this.scene.add(q.mesh);
      this.particles.push({ q, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, t0: -1e9, life: 0, size: 0, grav: 0 });
    }
  }

  private gem(c: [string, string, string]): THREE.Texture {
    const k = c.join();
    let t = this.gemTex.get(k);
    if (!t) this.gemTex.set(k, (t = gemTexture(c, 128)));
    return t;
  }

  /** textures drawn once (and again when the theme changes) */
  private makeStatic() {
    const th = this.theme;
    this.topBand.setTexture(
      paint(8, 104, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 104);
        gr.addColorStop(0, 'rgba(10,2,4,0.92)');
        gr.addColorStop(0.75, 'rgba(30,6,10,0.7)');
        gr.addColorStop(1, 'rgba(30,6,10,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 8, 104);
      }),
      LCD_W,
      104,
    );
    const box = (fill: string, edge: string) =>
      paint(150, 150, (g) => {
        g.fillStyle = fill;
        g.strokeStyle = edge;
        g.lineWidth = 8;
        g.beginPath();
        g.roundRect(8, 8, 134, 134, 22);
        g.fill();
        g.stroke();
      });
    this.navBoxes.forEach((q) => q.setTexture(box(th.ruby[1], '#ffffff'), 150, 150));
    this.dots.forEach((q) =>
      q.setTexture(
        paint(34, 34, (g) => {
          g.fillStyle = '#ffffff';
          g.beginPath();
          g.arc(17, 17, 13, 0, Math.PI * 2);
          g.fill();
        }),
        34,
        34,
      ),
    );
    this.ores.forEach((q) => q.setTexture(this.gem(['#e8e0dc', '#8a8480', '#3a3634']), 70, 70));
    this.oreGlow.forEach((q) => q.setTexture(this.glowTex, 190, 190));
    this.cutGlow.setTexture(this.glowTex, 900, 900);
    this.lanternGlow.setTexture(this.glowTex, 520, 520);
    this.burst.setTexture(this.glowTex, 1400, 1400);
    this.endGlow.setTexture(this.glowTex, 800, 800);
    this.noticeBand.setTexture(
      paint(8, 60, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 60);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.7, 'rgba(255,255,255,0.9)');
        gr.addColorStop(1, 'rgba(255,255,255,1)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 8, 60);
      }),
      LCD_W,
      60,
    );
    this.bannerBack.setTexture(
      paint(8, 300, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 300);
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(0.25, 'rgba(0,0,0,0.65)');
        gr.addColorStop(0.75, 'rgba(0,0,0,0.65)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 8, 300);
      }),
      LCD_W,
      300,
    );
    this.endPanel.setTexture(
      paint(8, 256, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 256);
        gr.addColorStop(0, '#12040a');
        gr.addColorStop(0.6, th.rock[1]);
        gr.addColorStop(1, '#080203');
        g.fillStyle = gr;
        g.fillRect(0, 0, 8, 256);
      }),
      LCD_W,
      LCD_H,
    );
    // pickaxe: wooden haft and a steel head
    this.pick.setTexture(
      paint(520, 420, (g) => {
        g.translate(260, 210);
        g.rotate(-0.5);
        const wood = g.createLinearGradient(-14, 0, 14, 0);
        wood.addColorStop(0, '#5a3214');
        wood.addColorStop(0.5, '#b07a40');
        wood.addColorStop(1, '#4a2810');
        g.fillStyle = wood;
        g.beginPath();
        g.roundRect(-14, -120, 28, 300, 10);
        g.fill();
        const steel = g.createLinearGradient(0, -170, 0, -90);
        steel.addColorStop(0, '#f4f6fa');
        steel.addColorStop(0.5, '#9aa0ac');
        steel.addColorStop(1, '#3e434c');
        g.fillStyle = steel;
        g.strokeStyle = '#1a1c20';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(-230, -70);
        g.quadraticCurveTo(-120, -175, 0, -160);
        g.quadraticCurveTo(120, -175, 230, -70);
        g.quadraticCurveTo(110, -125, 0, -112);
        g.quadraticCurveTo(-110, -125, -230, -70);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = '#2a2c30';
        g.fillRect(-26, -168, 52, 62);
      }),
      520,
      420,
    );
    this.lantern.setTexture(
      paint(150, 210, (g) => {
        g.strokeStyle = '#3a3026';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(75, 0);
        g.lineTo(75, 40);
        g.stroke();
        g.fillStyle = '#2c2620';
        g.fillRect(35, 40, 80, 18);
        g.fillRect(35, 170, 80, 18);
        const glass = g.createRadialGradient(75, 115, 6, 75, 115, 60);
        glass.addColorStop(0, '#fff8d0');
        glass.addColorStop(0.4, '#ffb347');
        glass.addColorStop(1, 'rgba(160,70,10,0.9)');
        g.fillStyle = glass;
        g.beginPath();
        g.roundRect(42, 58, 66, 112, 12);
        g.fill();
        g.strokeStyle = '#2c2620';
        g.lineWidth = 5;
        for (const x of [42, 75, 108]) {
          g.beginPath();
          g.moveTo(x, 58);
          g.lineTo(x, 170);
          g.stroke();
        }
      }),
      150,
      210,
    );
    this.lanterns.forEach((q) =>
      q.setTexture(
        paint(46, 62, (g) => {
          g.fillStyle = '#ffffff';
          g.beginPath();
          g.roundRect(10, 10, 26, 44, 6);
          g.fill();
          g.fillRect(14, 2, 18, 8);
          g.fillRect(14, 54, 18, 6);
        }),
        46,
        62,
      ),
    );
  }

  /** the stage on screen when a lever effect starts */
  private get ctx(): CueCtx {
    return (this.lastFrame?.stage.kind ?? '') as CueCtx;
  }

  private cue(at: number, c: LcdCue, now = false) {
    if (now) this.onCue?.(c);
    else this.cues.push({ at, c });
  }

  setTheme(theme: RubyTheme) {
    this.theme = theme;
    this.makeStatic();
  }

  /** x on the LCD above reel i (reels at -80 / 0 / 80 mm) */
  reelX(i: number) {
    return (((i - 1) * 80 - LCD_RECT.x0) / (LCD_RECT.x1 - LCD_RECT.x0)) * LCD_W;
  }

  // --- events from main.ts
  lever(t: number, show: LeverShow) {
    this.leverAt = t;
    this.show = show;
    this.holdUntil = Math.min(this.holdUntil, t);
    this.stopAt = [-1e9, -1e9, -1e9];
    this.outcomes = this.outcomes.filter((x) => x.at > t - 50 && x.o.kind === 'end');
    const fx = show.fx;
    const ctx = this.ctx;
    if (fx === 'lantern' || fx === 'rock' || fx === 'quake') this.cue(t, { cue: 'lever', fx, ctx });
    if (fx.startsWith('pick')) this.cue(t + TIMING.cutIn.delay, { cue: 'pick', tier: Number(fx.slice(4)), ctx });
    if (show.notice >= 0) this.cue(t, { cue: 'notice', tier: show.notice });
    if (show.judgeTier >= 0) this.cue(t + TIMING.cutIn.delay, { cue: 'judgeColor', tier: show.judgeTier });
    if (fx === 'rock') for (let i = 0; i < 12; i++) this.spawnRock(t + i * 40);
    if (fx.startsWith('pick')) {
      const tier = Number(fx.slice(4));
      this.pickText.set('ガキィン', tierStyle(120, tier));
    }
  }

  stop(t: number, stopsDone: number) {
    this.stopAt[stopsDone - 1] = t;
    if (stopsDone === 1 && this.show && this.show.ore !== 'none') this.cue(t, { cue: 'ore', color: this.show.ore });
    if (stopsDone === 3 && this.show?.flash) this.cue(t, { cue: 'flash' });
    if (stopsDone === 3 && this.show?.flash) for (let i = 0; i < 18; i++) this.spawnGem(t, LCD_W / 2, LCD_H * 0.45, this.theme.ruby);
  }

  settle(t: number, after: AfterShow) {
    this.settleAt = t;
    let at = t;
    let until = -1e9;
    for (const o of after.outcomes) {
      const hold = 'hold' in o ? o.hold : 0;
      if (hold > 0 && !(o.kind === 'preFail' && o.quiet)) this.cue(at, { cue: 'hold', ms: hold });
      at += hold;
      this.outcomes.push({ o, at });
      if (!(o.kind === 'preFail' && o.quiet))
        this.cue(at, {
          cue: 'result',
          kind: o.kind,
          ...(o.kind === 'preWin' ? { target: o.target } : {}),
          ...(o.kind === 'add' ? { games: o.games, tier: o.tier } : {}),
          ...(o.kind === 'cont' ? { set: o.set } : {}),
        });
      // the next stage appears under the flash of a win, or once a loss / an end has been read
      if (o.kind !== 'add') until = Math.max(until, at + TIMING.banner.in + (o.kind === 'preFail' || o.kind === 'czFail' || o.kind === 'end' ? TIMING.banner.hold * 0.7 : 0));
      at += TIMING.banner.in + TIMING.banner.hold * 0.6;
    }
    if (until > t && this.lastFrame) {
      this.held = { ...this.lastFrame, nav: null, stopped: [true, true, true], stopsDone: 3 };
      this.holdUntil = until;
    }
  }

  // --- per frame
  update(t: number, live: LcdFrame) {
    const v = this.held && t < this.holdUntil ? this.held : live;
    if (v === live) {
      this.held = null;
      this.lastFrame = { ...live, stopped: [...live.stopped] };
    }
    const k = v.stage.kind;
    const key = k === 'pre' ? `pre:${v.stage.phase}` : k === 'normal' ? `normal:${v.stage.scene}` : k;
    if (key !== this.lastStageKey) {
      this.lastStageKey = key;
      this.stageAt = t;
    }
    // stage cues (scene changes inside the normal stage make no sound)
    const st = v.end ? 'end:' + v.end.id : k === 'pre' ? `${v.stage.phase}:${v.stage.step}` : k === 'at' && v.stage.judge ? `judge:${v.stage.judge}` : k;
    if (st !== this.lastCueStage) {
      {
        // also on the first frame, so a restored session starts with the right music
        const s = v.stage;
        if (v.end) this.cue(t, { cue: 'endScreen', id: v.end.id }, true);
        else if (s.kind === 'pre') this.cue(t, { cue: 'stage', stage: s.phase, ...(s.phase === 'rush' ? { step: s.step, tier: s.title } : {}) }, true);
        else if (s.kind === 'at' && s.judge) this.cue(t, { cue: 'stage', stage: 'judge', step: s.judge }, true);
        else this.cue(t, { cue: 'stage', stage: s.kind }, true);
      }
      this.lastCueStage = st;
    }
    if (live.nav && !this.navShown) this.cue(t, { cue: 'nav' }, true);
    this.navShown = !!live.nav;
    for (let i = 0; i < this.cues.length; i++)
      if (this.cues[i].at <= t) {
        const c = this.cues[i].c;
        // a lever before the first frame: take the context from the frame now on screen
        if ((c.cue === 'lever' || c.cue === 'pick') && !c.ctx) c.ctx = v.stage.kind;
        this.onCue?.(c);
        this.cues.splice(i--, 1);
      }
    const all = this.scene.children;
    for (const o of all) if (o !== this.bg.mesh) o.visible = false;
    this.bg.update(t, this.bgParams(t, v), LCD_H);
    if (v.end) {
      this.drawEnd(t, v.end);
    } else {
      this.drawLever(t);
      if (k === 'normal' || k === 'pre') this.drawNormal(t, v);
      if (k === 'cz') this.drawCz(t, v);
      if (k === 'at') this.drawAt(t, v);
      if (!v.nav) this.drawOre(t);
    }
    this.drawOutcome(t);
    this.drawParticles(t);
  }

  render(renderer: THREE.WebGLRenderer) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
  }

  // --- background per stage
  private bgParams(t: number, v: LcdFrame): BgParams {
    const th = this.theme;
    const s = v.stage;
    const wall0 = rgb(th.rock[1]);
    let p: BgParams = { speed: 1.2, wall: mixRgb(wall0, rgb('#8a6650'), 0.6), vein: rgb(th.ruby[1]), core: rgb(th.lamp), veinGlow: 0.35, face: 0, crack: 0, dark: 0, flash: 0, shake: 0 };
    if (s.kind === 'normal' && s.scene === 1) p = { ...p, wall: mixRgb(wall0, rgb('#203040'), 0.25), core: mixRgb(rgb(th.lamp), rgb('#ffffff'), 0.2), speed: 1.6 };
    if (s.kind === 'pre') {
      const deep = s.phase === 'deep' || s.phase === 'deep2' || s.phase === 'rush';
      if (deep) {
        const k = easeOut(span(t, this.stageAt, this.stageAt + 1200));
        p.wall = mixRgb(p.wall, mixRgb(wall0, rgb(th.ruby[2]), 0.6), k);
        p.core = mixRgb(p.core, rgb(th.ruby[0]), k);
        p.speed = 1.2 + 1.8 * k;
        p.veinGlow = s.phase === 'deep2' ? 1.4 : 0.7;
      }
      if (s.phase === 'rush') {
        p.face = easeOut(span(t, this.stageAt, this.stageAt + 700));
        p.crack = (s.step - 1) / 3 + 0.2 * easeOut(span(t, this.leverAt, this.leverAt + 400));
        p.speed = 0.3;
        p.shake = 3;
      }
    }
    if (s.kind === 'cz') {
      p = { ...p, wall: mixRgb(wall0, rgb('#7a5a50'), 0.6), core: rgb(th.ruby[0]), face: 1, crack: 0.15 + 0.08 * (v.czGames - v.czLeft), speed: 0.2, veinGlow: 0.8 };
    }
    if (s.kind === 'at') {
      p = { ...p, wall: rgb('#5a3410'), vein: rgb('#ffcf5a'), core: rgb('#fff0b0'), veinGlow: 1.2, speed: 7 };
      if (s.judge) p = { ...p, wall: mixRgb(rgb('#5a3410'), rgb(th.ruby[2]), 0.5), speed: 3 };
    }
    // lever effects that act on the whole screen
    const fx = this.show?.fx;
    const lt = t - this.leverAt;
    if (fx === 'quake') {
      const d = TIMING.quake;
      p.dark = Math.max(p.dark, 0.75 * span(lt, 0, d.dark) * (1 - span(lt, d.hold, d.hold + 200)));
      p.shake = Math.max(p.shake, 14 * (1 - span(lt, 0, d.shake)));
    }
    if (fx === 'rock') p.shake = Math.max(p.shake, 6 * (1 - span(lt, 0, 500)));
    if (fx?.startsWith('pick')) p.shake = Math.max(p.shake, 10 * span(lt, 250, 300) * (1 - span(lt, 300, 700)));
    // third-stop flash
    if (this.show?.flash) p.flash = 1 - span(t - this.stopAt[2], 0, TIMING.flash);
    if (t - this.stopAt[2] < 0) p.flash = 0;
    // outcome flashes
    for (const { o, at } of this.outcomes) {
      const ot = t - at;
      if (ot < 0 || ot > 600) continue;
      if (o.kind === 'preWin' || o.kind === 'czWin') p.flash = Math.max(p.flash, 1 - span(ot, 0, 600));
      if (o.kind === 'preFail' && !o.quiet) p.dark = Math.max(p.dark, 0.4 * (1 - span(ot, 300, 600)));
    }
    return p;
  }

  // --- lever effects
  private drawLever(t: number) {
    const fx = this.show?.fx;
    if (!fx) return;
    const lt = t - this.leverAt;
    if (fx === 'lantern' && lt < TIMING.lantern) {
      const k = span(lt, 0, TIMING.lantern);
      const sw = Math.sin(lt / 90) * 0.25 * (1 - k);
      this.lantern.at(160, 170, 1, sw);
      this.lanternGlow.tint('#ffb347');
      this.lanternGlow.at(160, 220, 1 + 0.3 * Math.sin(k * Math.PI), 0, 0.5 * Math.sin(k * Math.PI));
    }
    if (fx.startsWith('pick')) {
      const c = TIMING.cutIn;
      const tier = Number(fx.slice(4));
      const a = lt - c.delay;
      if (a > 0 && a < c.in + c.hold + c.out) {
        const inK = easeOut(span(a, 0, c.in));
        const outK = easeIn(span(a, c.in + c.hold, c.in + c.hold + c.out));
        const swing = -0.9 + 1.1 * easeOut(span(a, 0, c.in + 120));
        this.pick.at(LCD_W * 0.68 + (1 - inK) * 600 + outK * 600, LCD_H * 0.42, 1, swing, 1 - outK);
        const gc = tier >= 5 ? RAINBOW[Math.floor(t / 70) % RAINBOW.length] : TIER_COLORS[tier][2];
        this.cutGlow.tint(gc);
        this.cutGlow.at(LCD_W * 0.5, LCD_H * 0.45, 0.6 + 0.4 * inK, 0, 0.7 * inK * (1 - outK));
        const textK = span(a, c.in, c.in + 120);
        this.pickText.at(LCD_W * 0.42, LCD_H * 0.45, pop(textK), -0.08, textK * (1 - outK));
        if (Math.abs(a - c.in) < 20 && !this.sparked) {
          this.sparked = true;
          for (let i = 0; i < 22; i++) this.spawnSpark(t, LCD_W * 0.5, LCD_H * 0.48, tier >= 5 ? RAINBOW[i % RAINBOW.length] : TIER_COLORS[tier][2]);
        }
      }
      if (a < 0) this.sparked = false;
    }
  }
  private sparked = false;

  // --- normal and 前兆
  private drawNormal(t: number, v: LcdFrame) {
    const s = v.stage;
    let name = '坑口';
    if (s.kind === 'normal' && s.scene === 1) name = '坑道';
    if (s.kind === 'pre' && (s.phase === 'deep' || s.phase === 'rush')) name = '深部';
    if (s.kind === 'pre' && s.phase === 'deep2') name = '紅の深部';
    this.stageName.set(name).at(24 + this.stageName.w / 2 - 24, 48, 1, 0, 0.9);
    if (s.kind === 'pre' && s.phase === 'rush') {
      const k = easeOut(span(t, this.stageAt, this.stageAt + 400));
      this.rushTitle.set(`掘削3連　${s.step}`, tierStyle(64, s.title)).at(LCD_W / 2, 70, pop(k), 0, k);
      for (let i = 0; i < 3; i++) {
        const on = i < s.step;
        this.dots[i].tint(on ? TIER_COLORS[s.title][2] : '#3a3034');
        this.dots[i].at(LCD_W / 2 - 50 + i * 50, 132, on && i === s.step - 1 ? 1 + 0.15 * Math.sin(t / 90) : 1);
      }
    }
  }

  private drawOre(t: number) {
    const sh = this.show;
    for (let i = 0; i < 3; i++) {
      const x = this.reelX(i);
      const y = LCD_H - 52;
      const lit = sh && sh.ore !== 'none' && t >= this.stopAt[0];
      const k = lit ? easeOut(span(t - this.stopAt[0], 0, TIMING.ore.in)) : 0;
      this.ores[i].at(x, y, 1, 0, 0.55 + 0.45 * k);
      if (lit) {
        const c = sh!.ore === 'red' ? '#ff2a3d' : '#2f8fff';
        this.ores[i].tint(sh!.ore === 'red' ? '#ffb0b8' : '#b0d4ff');
        this.oreGlow[i].tint(c);
        this.oreGlow[i].at(x, y, 0.8 + 0.1 * Math.sin(t / 120 + i), 0, 0.9 * k);
      } else this.ores[i].tint('#ffffff');
    }
  }

  // --- CZ
  private drawCz(t: number, v: LcdFrame) {
    this.czLabel.set('鉱脈探索').at(30 + this.czLabel.w / 2 - 20, 56, 1, 0, 1);
    for (let i = 0; i < v.czGames; i++) {
      const lit = i < v.czLeft;
      const q = this.lanterns[i];
      q.tint(lit ? '#ffb347' : '#3a2a24');
      q.at(LCD_W / 2 - ((v.czGames - 1) * 52) / 2 + i * 52, 60, lit && i === v.czLeft - 1 ? 1 + 0.08 * Math.sin(t / 100) : 1);
    }
    this.czLeft.set(`残り${v.czLeft}G`).at(LCD_W - 40 - this.czLeft.w / 2 + 20, 58, 1);
  }

  // --- AT
  private drawAt(t: number, v: LcdFrame) {
    const s = v.stage as Extract<Stage, { kind: 'at' }>;
    this.topBand.at(LCD_W / 2, 52, 1);
    this.atTitle.set('紅玉ラッシュ').at(24 + this.atTitle.w / 2 - 18, 50, 1);
    this.setText.set(`SET ${v.set}`).at(470, 52, 1);
    this.leftLabel.set(v.gapLeft > 0 ? '準備中' : '残り').at(LCD_W - 300, 56, 1);
    const left = v.gapLeft > 0 ? v.gapLeft : v.setLeft;
    this.leftNum.set(`${left}G`).at(LCD_W - 40 - this.leftNum.w / 2 + 30, 54, 1);
    this.netText.set(`+${Math.max(0, v.net)}枚`).at(LCD_W - 40 - this.netText.w / 2 + 20, LCD_H - 230, 1);
    if (s.judge) {
      this.judgeTitle.set('継続ジャッジ').at(LCD_W / 2, 170, 1 + 0.03 * Math.sin(t / 120));
      for (let i = 0; i < 3; i++) {
        this.dots[i].tint(i < s.judge ? '#ff3040' : '#3a3034');
        this.dots[i].at(LCD_W / 2 - 50 + i * 50, 226, 1);
      }
      const jt = this.show?.judgeTier ?? -1;
      if (jt >= 0) {
        const a = t - this.leverAt - TIMING.cutIn.delay;
        if (a > 0) {
          this.judgeTitle.set('継続ジャッジ', tierStyle(46, jt));
          this.cutGlow.tint(jt >= 5 ? RAINBOW[Math.floor(t / 70) % 6] : TIER_COLORS[jt][2]);
          this.cutGlow.at(LCD_W / 2, 190, 0.5, 0, 0.5);
        }
      } else this.judgeTitle.set('継続ジャッジ', style(46, ['#ffffff', '#ffd0d0'], '#ffffff', '#5a0010', '#ff3040'));
    }
    // lever-time add notice: the band right above the reels lights up
    const n = this.show?.notice ?? -1;
    if (n >= 0) {
      const a = t - this.leverAt;
      if (a < TIMING.notice * 4) {
        const k = easeOut(span(a, 0, 150)) * (0.75 + 0.25 * Math.sin(a / 60));
        this.noticeBand.tint(n >= 5 ? RAINBOW[Math.floor(t / 80) % 6] : '#ff2030');
        this.noticeBand.at(LCD_W / 2, LCD_H - 30, 1, 0, k);
      }
    }
    // navigation, right above each reel
    if (v.nav) {
      for (let i = 0; i < 3; i++) {
        const x = this.reelX(i);
        const y = LCD_H - 120;
        const num = v.nav[i];
        const next = !v.stopped[i] && num === v.stopsDone + 1;
        const s2 = next ? 1.08 + 0.06 * Math.sin(t / 70) : 0.92;
        this.navBoxes[i].tint(v.stopped[i] ? '#555055' : next ? '#ffffff' : '#a07078');
        this.navBoxes[i].at(x, y, s2, 0, v.stopped[i] ? 0.5 : 1);
        this.navNums[i].set(String(num)).at(x, y + 4, s2, 0, v.stopped[i] ? 0.5 : 1);
      }
    }
  }

  // --- outcomes after the third stop
  private drawOutcome(t: number) {
    for (const { o, at } of this.outcomes) {
      const ot = t - at;
      const b = TIMING.banner;
      if (ot < 0 || ot > b.in + b.hold + b.out) continue;
      const inK = easeOut(span(ot, 0, b.in));
      const outK = span(ot, b.in + b.hold, b.in + b.hold + b.out);
      const alpha = inK * (1 - outK);
      let main = '';
      let sub = '';
      let st: TextStyle = style(110, '#ffffff');
      let burst: string | null = null;
      switch (o.kind) {
        case 'preWin':
          main = o.target === 'cz' ? '鉱脈探索' : '紅玉ラッシュ';
          sub = o.target === 'cz' ? 'チャンスゾーン突入' : o.target === 'ceiling' ? '天井到達' : 'AT直撃';
          st = o.target === 'cz' ? tierStyle(120, 3) : tierStyle(120, o.target === 'direct' ? 5 : 4);
          burst = o.target === 'cz' ? '#ff3040' : '#ffcf5a';
          break;
        case 'preFail':
          if (o.quiet) continue;
          main = '岩盤は固かった…';
          st = style(72, ['#d8d0d0', '#9a9090'], '#000000', '#000000');
          break;
        case 'preGoOn':
          main = 'まだ続く！';
          st = tierStyle(90, 3);
          break;
        case 'czWin':
          main = '鉱脈発見！';
          sub = '紅玉ラッシュ突入';
          st = tierStyle(120, 4);
          burst = '#ffcf5a';
          break;
        case 'czFail':
          main = '鉱脈は見つからなかった';
          st = style(64, ['#d8d0d0', '#9a9090'], '#000000', '#000000');
          break;
        case 'add':
          main = `+${o.games}G`;
          st = { ...tierStyle(170, o.tier), font: NUM_FONT, weight: 800 };
          burst = o.tier >= 5 ? '#ffffff' : '#ffcf5a';
          if (ot < 20 && ot >= 0) for (let i = 0; i < 16; i++) this.spawnGem(t, LCD_W / 2, LCD_H * 0.45, GOLD);
          break;
        case 'cont':
          main = '継続！';
          sub = `SET ${o.set}`;
          st = tierStyle(130, 4);
          burst = '#ffcf5a';
          break;
        case 'end':
          main = 'ラッシュ終了';
          st = style(90, ['#ffffff', '#c8c0c0'], '#000000', '#1a0004');
          break;
        case 'limit':
          main = '完走';
          sub = '有利区間 上限到達';
          st = tierStyle(150, 5);
          burst = '#ffffff';
          break;
      }
      this.bannerBack.at(LCD_W / 2, LCD_H * 0.45, 1, 0, alpha * 0.9);
      this.banner.set(main, st).at(LCD_W / 2, LCD_H * 0.42, pop(span(ot, 0, b.in)), 0, alpha);
      if (sub) this.bannerSub.set(sub, style(48, ['#ffffff', '#ffe0a0'], '#000000', '#2a0a00')).at(LCD_W / 2, LCD_H * 0.42 + 110, 1, 0, alpha);
      if (burst) {
        this.burst.tint(burst);
        this.burst.at(LCD_W / 2, LCD_H * 0.43, 0.4 + 0.8 * easeOut(span(ot, 0, 500)), 0, 0.8 * (1 - span(ot, 0, 900)));
      }
    }
  }

  // --- end screen
  private drawEnd(t: number, e: NonNullable<LcdFrame['end']>) {
    this.endPanel.at(LCD_W / 2, LCD_H / 2, 1, 0, 0.94);
    this.endTitle.set('RESULT').at(LCD_W / 2, 74, 1);
    this.endLine.set(`${e.sets} SET    ${e.games} G`).at(LCD_W / 2, 158, 1);
    this.endNet.set(`+${Math.max(0, e.net)}枚`).at(LCD_W / 2, 262, 1);
    const cy = LCD_H * 0.64;
    const key = `${e.id}:${this.theme.id}`;
    let tex = this.endArt.get(key);
    if (!tex) this.endArt.set(key, (tex = paint(END_ART_W, END_ART_H, (g) => drawEndArt(g, e.id, this.theme))));
    const glow = e.id === 'ge5' ? RAINBOW[Math.floor(t / 200) % 6] : (END_GLOW[e.id] ?? '#ffb347');
    this.endGlow.tint(glow);
    this.endGlow.at(LCD_W / 2, cy, 0.85 + 0.05 * Math.sin(t / 300), 0, 0.6);
    this.endGem.setTexture(tex, END_ART_W * 0.9, END_ART_H * 0.9);
    this.endGem.at(LCD_W / 2, cy + Math.sin(t / 420) * 5, 1);
    this.endName.set(e.name).at(LCD_W / 2, LCD_H - 50, 1, 0, 0.95);
  }

  // --- particles
  private spawn(t: number, tex: THREE.Texture, color: string, x: number, y: number, speed: number, size: number, life: number, grav: number, additive: boolean) {
    const p = this.particles.find((q) => t - q.t0 > q.life) ?? this.particles[Math.floor(this.rnd() * this.particles.length)];
    const ang = this.rnd() * Math.PI * 2;
    const sp = speed * (0.4 + 0.6 * this.rnd());
    p.q.setTexture(tex, 1, 1);
    p.q.mesh.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.q.tint(color);
    Object.assign(p, { x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - speed * 0.3, rot: ang, vr: (this.rnd() - 0.5) * 8, t0: t, life, size: size * (0.6 + 0.6 * this.rnd()), grav });
  }
  private spawnSpark(t: number, x: number, y: number, color: string) {
    this.spawn(t, this.glowTex, color, x, y, 900, 40, 600, 900, true);
  }
  private spawnGem(t: number, x: number, y: number, c: [string, string, string]) {
    this.spawn(t, this.gem(c), '#ffffff', x, y, 800, 46, 1100, 1400, false);
  }
  private rockTex: THREE.Texture | null = null;
  private spawnRock(t: number) {
    this.rockTex ??= paint(96, 96, (g) => {
      const gr = g.createLinearGradient(10, 10, 86, 86);
      gr.addColorStop(0, '#a08a7c');
      gr.addColorStop(1, '#2a201c');
      g.fillStyle = gr;
      g.beginPath();
      [[48, 6], [80, 20], [90, 54], [70, 88], [30, 84], [8, 56], [16, 22]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 3;
      g.stroke();
    });
    this.spawn(t, this.rockTex, '#ffffff', 100 + this.rnd() * (LCD_W - 200), -60, 120, 100, 1300, 1500, false);
    const p = this.particles.find((q) => q.t0 === t)!;
    if (p) (p.vx *= 0.2), (p.vy = 100 + this.rnd() * 200);
  }

  private drawParticles(t: number) {
    for (const p of this.particles) {
      const a = (t - p.t0) / 1000;
      if (a < 0 || a * 1000 > p.life) continue;
      const x = p.x + p.vx * a;
      const y = p.y + p.vy * a + 0.5 * p.grav * a * a;
      const k = (a * 1000) / p.life;
      p.q.w = p.q.h = p.size;
      p.q.at(x, y, 1, p.rot + p.vr * a, 1 - clamp01((k - 0.6) / 0.4));
    }
  }
}

export type { Rgb };
