import { Shards } from './shards.ts';
/**
 * The machine #2 LCD, drawn with WebGL into a render target that the cabinet shows on its screen.
 * It only shows what main.ts tells it (the Director's decisions and the AT numbers); it decides
 * nothing about the game. Timings are in TIMING (仮値, docs/specs/presentation.md).
 */
import { Announce, FACES, flashAt, PALETTES, sinceBeat, TIER_FACES, type Palette, type Title } from './announce.ts';
import { corona, fascia } from './metal.ts';
import { BAND, cornerPlate, cutStone, FRAME_TOP, ironFrame, LCD_H, LCD_W, rimLight, STAGE_H, STONES, WINDOWS } from './frame.ts';
import * as THREE from 'three';
import { edgeMaterial } from './edges.ts';
import type { Shaders } from '../shaders.ts';
import type { AfterShow, LeverShow, Outcome, Stage } from '../../engine/show.ts';
import type { RubyTheme } from '../art-m2.ts';
import { END_ART_H, END_ART_W, drawEndArt, portrait } from './end-art.ts';
import { Background, type BgParams, type Rgb, rgb } from './bg.ts';
import {
  clamp01, easeIn, easeOut, gemTexture, glowTexture, paint, pop, Quad, RAINBOW, span, TextQuad,
  type TextStyle, TIER_COLORS, visualRng,
} from './draw.ts';

export { LCD_H, LCD_W } from './frame.ts';

/** Timing of each effect in ms (design values, not measured on real machines). */
export const TIMING = {
  cutIn: { delay: 60, in: 160, hold: 700, out: 200 },
  lantern: 900,
  rock: 1100,
  quake: { dark: 120, hold: 420, shake: 700 },
  ore: { in: 140 },
  flash: 520,
  notice: 1200,
  banner: { in: 220, hold: 1500, out: 300 },
  /** how long a major announcement stays when nothing follows (the next lever always ends it) */
  major: 3600,
  /** the pause before an outcome: the screen goes dark in this time */
  veil: 140,
  rushStep: 500,
};

/** where the sound of each announcement strikes after the letters have landed, in seconds: the same times as in tools/synth/m2.py */
const BEATS = {
  direct: [2.02, 2.44], ceiling: [1.98, 2.7], cz: [1.58, 1.86], czWin: [1.9, 2.28],
  cont: [1.82, 2.14], add100: [1.92, 2.37], limit: [2.12, 2.52, 3.11],
};

/**
 * Sound cues: what the screen starts showing, at the moment it starts (docs/specs/presentation.md). The sound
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
  /** the normal scene last shown: a 前兆 that has not shown itself yet must keep it */
  scene: number;
}

/** 0 坑口, 1 坑道, -1 when the stage has a picture of its own */
const sceneOf = ({ stage: s, scene }: LcdFrame): number => (s.kind === 'normal' ? s.scene : s.kind === 'pre' && (s.phase === 'pre' || s.phase === 'shot') ? scene : -1);

/** end-screen glow colour by screen id */
const END_GLOW: Record<string, string> = { odd: '#2f7fe0', even: '#2fbf4a', high: '#9b3fe0', ge2: '#dfe6f0', ge4: '#ffcf5a', six: '#ff3040' };
/** field colours behind a cut-in, by expectation tier */
const TIER_FIELDS: Palette[] = [
  [[0.03, 0.04, 0.06], [0.35, 0.4, 0.5], [0.9, 0.95, 1]],
  [[0.01, 0.04, 0.14], [0.03, 0.25, 0.9], [0.4, 0.8, 1]],
  [[0.1, 0.06, 0.01], [0.8, 0.5, 0.02], [1, 0.9, 0.35]],
  PALETTES.red,
  PALETTES.amber,
  PALETTES.violet,
];
/** draw order of the announcements: above the HUD */
const TOP = 120;
/** corner plates behind the numbers of an AT and a CZ */
const CORNER = { w: 484, h: 92 };
const GOLD: [string, string, string] = ['#fff4c4', '#ffb000', '#7a4a00'];
/** the number to press next, and the ones after it: three quarters as tall (docs/research/cabinet-medalless.md) */
const NAV_NEXT: TextStyle = { size: 168, fill: ['#fff3b0', '#ff9a10'], strokes: [['#5a0610', 0.03], ['#ffffff', 0.022], ['#1a0306', 0.03]], depth: ['#3a0408', 0.07], glow: '#ff5a18' };
const NAV_REST: TextStyle = { size: 119, fill: ['#ffffff', '#aeb6c6'], strokes: [['#1a1c26', 0.035], ['#dfe4ee', 0.02]], depth: ['#14161e', 0.05] };
/** units and the words beside a number are about two thirds of the figures (docs/research/lettering.md) */
const UNIT = { chars: 'G枚SET残り準備獲得 ', scale: 0.64 };
const INK = '#1c0508';
const figures = (size: number, fill: [string, string], glow?: string): TextStyle => ({ size, fill, strokes: [[INK, 0.055]], depth: [INK, 0.05], small: UNIT, glow });

/** the cut-in picture covers the whole screen, with room to lean and to push in */
const CUT_W = LCD_W * 1.1;
const CUT_H = (CUT_W * 570) / 960;
const CUT_WORDS = ['掘削', '掘削', '強掘削', '強掘削', '共鳴', '共鳴'];

// small words get one dark edge: a second, white one fills the gaps inside a kanji
const style = (size: number, fill: TextStyle['fill'], outer = '#ffffff', inner = '#1a0004', glow?: string): TextStyle => ({
  size,
  fill,
  strokes: size < 80 ? [[inner, 0.06]] : [[inner, 0.05], [outer, 0.035]],
  depth: [inner, 0.06],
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
  /** the picture above the reels: the only part with solid shapes, so the only one whose edges need smoothing */
  private stage = new THREE.WebGLRenderTarget(LCD_W, STAGE_H);
  private stageSheet = new THREE.Mesh(new THREE.PlaneGeometry(LCD_W, STAGE_H), edgeMaterial(this.stage.texture));
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(0, LCD_W, 0, -STAGE_H, -100, 100);
  /** the iron frame around the reels, over the picture */
  private desk = new THREE.Scene();
  private deskCamera = new THREE.OrthographicCamera(0, LCD_W, 0, -LCD_H, -100, 100);
  /** colour of the picture now on the screen (times its brightness), and how dark the pause before an outcome has made it: for the cabinet's lights */
  readonly tone = new THREE.Color();
  darkness = 0;
  theme: RubyTheme;
  /** receives sound cues (set by main.ts) */
  onCue: ((c: LcdCue) => void) | null = null;
  private cues: { at: number; c: LcdCue }[] = [];

  private bg = new Background(LCD_W, STAGE_H);
  private rnd = visualRng(7);
  private glowTex = glowTexture();
  private gemTex = new Map<string, THREE.Texture>();
  private particles: Particle[] = [];

  // lever / stop / settle timeline
  private leverAt = -1e9;
  private show: LeverShow | null = null;
  private stopAt = [-1e9, -1e9, -1e9];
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
  private stageName = new TextQuad(style(46, ['#fff0d8', '#e8c9a0'], '#2a0a04', '#000000'));
  private corners = [0, 1].map(() => new Quad(null, 10, 10));
  private iron = new Quad(null, LCD_W, LCD_H);
  private rim = new Quad(null, LCD_W, LCD_H, true);
  private bandBack = new Quad(null, BAND.w, BAND.h);
  private band = new TextQuad({ size: 31, fill: ['#fff2cc', '#e0a64a'], strokes: [['#1a0508', 0.07]] });
  private deskVeil = new Quad(null, LCD_W, LCD_H);
  private setText = new TextQuad(figures(46, ['#ffffff', '#ffd27a']));
  private leftNum = new TextQuad(figures(68, ['#ffffff', '#ffd98a'], '#ff9a00'));
  private netText = new TextQuad(figures(62, ['#fff6d0', '#ffc94a']));
  /** a dark ground that keeps the titles of the 継続ジャッジ and the 掘削3連 readable over bright stone */
  private judgeBack = new Quad(null, 640, 190);
  private judgeTitle = new TextQuad(style(62, ['#ffffff', '#ffd0d0'], '#ffffff', '#5a0010', '#ff3040'));
  private rushTitle = new TextQuad(style(64, '#ffffff'));
  private dots = [0, 1, 2].map(() => new Quad(null, 34, 34));
  private navNums = [0, 1, 2].map(() => new TextQuad(NAV_NEXT));
  private ores = [0, 1, 2].map(() => new Quad(null, 58, 58));
  private oreGlow = [0, 1, 2].map(() => new Quad(null, 190, 190, true));
  private stones = STONES.map(() => new Quad(null, 70, 70));
  private stoneGlow = STONES.map(() => new Quad(null, 150, 150, true));
  private czLabel = new TextQuad(style(44, ['#ffd0d6', '#ff4058'], '#ffffff', '#3a0008', '#ff2040'));
  private czLeft = new TextQuad(figures(68, ['#ffffff', '#ffc0c8'], '#ff2040'));
  private shards = new Shards();
  private announce: Announce;
  private veil = new Quad(null, LCD_W, STAGE_H);
  private holds: { from: number; to: number }[] = [];
  private inserts = new Map<number, THREE.Texture>();
  private pick = new Quad(null, 520, 420);
  private pickText = new TextQuad(style(120, '#ffffff'));
  private cutGlow = new Quad(null, 900, 900, true);
  private lantern = new Quad(null, 150, 210);
  private lanternGlow = new Quad(null, 520, 520, true);
  private banner = new TextQuad(style(110, '#ffffff'));
  private bannerSub = new TextQuad(style(48, '#ffffff'));
  private rays = [new Quad(null, 1500, 1500, true), new Quad(null, 1100, 1100, true)];
  private bannerBack = new Quad(null, LCD_W, 300);
  private burst = new Quad(null, 1400, 1400, true);
  private endPanel = new Quad(null, LCD_W, STAGE_H);
  private endTitle = new TextQuad(style(64, ['#fff2b8', '#e0a020'], '#ffffff', '#3a1400', '#ffb000'));
  private endLine = new TextQuad({ ...figures(62, ['#ffffff', '#d8d4dc']), small: { chars: 'SETG ', scale: 0.64 } });
  private endNet = new TextQuad(figures(128, ['#fff6d0', '#ffc94a'], '#ff9a00'));
  private endName = new TextQuad(style(40, '#ffffff', '#000000', '#000000'));
  private endGem = new Quad(null, 300, 300);
  private endArt = new Map<string, THREE.Texture>();
  private endGlow = new Quad(null, 800, 800, true);
  private endRays = [new Quad(null, 900, 900, true), new Quad(null, 700, 700, true)];
  private endPool = new Quad(null, 620, 110, true);

  constructor(theme: RubyTheme) {
    this.theme = theme;
    this.target = new THREE.WebGLRenderTarget(LCD_W, LCD_H, { depthBuffer: false });
    // dark tones are stored in sRGB steps: linear 8 bits show bands
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.anisotropy = 4;
    this.stage.texture.colorSpace = THREE.SRGBColorSpace;
    this.camera.position.z = 10;
    this.announce = new Announce(LCD_W / STAGE_H, typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.veil.tint('#000000');
    this.veil.mesh.renderOrder = TOP - 1;
    this.scene.add(this.bg.mesh, this.shards.mesh, this.announce.group, this.veil.mesh);
    this.deskVeil.tint('#000000');
    this.deskCamera.position.z = 10;
    this.stageSheet.position.set(LCD_W / 2, -STAGE_H / 2, 0);
    this.stageSheet.renderOrder = -1;
    this.desk.add(this.stageSheet);
    const front: Quad[] = [
      this.bandBack, this.band, this.iron, this.rim, ...this.stoneGlow, ...this.stones, ...this.oreGlow, ...this.ores, ...this.navNums, this.deskVeil,
    ];
    front.forEach((q, i) => {
      q.mesh.renderOrder = i;
      this.desk.add(q.mesh);
    });
    const order: Quad[] = [
      this.lanternGlow, this.lantern, this.cutGlow, this.pick, this.pickText,
      ...this.corners, this.stageName, this.setText, this.leftNum, this.judgeBack, this.judgeTitle, ...this.dots,
      this.rushTitle, this.czLabel, this.czLeft, this.netText, this.endPanel, this.endGlow, ...this.endRays, this.endPool, this.endGem, this.endTitle, this.endLine, this.endNet,
      this.endName, ...this.rays, this.bannerBack, this.burst, this.banner, this.bannerSub,
    ];
    order.forEach((q, i) => {
      q.mesh.renderOrder = i + 10;
      this.scene.add(q.mesh);
    });
    for (const q of [...this.rays, this.bannerBack, this.burst, this.banner, this.bannerSub]) q.mesh.renderOrder += TOP;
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
    this.corners.forEach((q, i) => q.setTexture(cornerPlate(CORNER.w, CORNER.h, i === 1), CORNER.w, CORNER.h, true));
    this.iron.setTexture(ironFrame(th.ruby), LCD_W, LCD_H, true);
    this.rim.setTexture(rimLight(), LCD_W, LCD_H, true);
    this.bandBack.setTexture(
      paint(8, 64, (g) => {
        const gr = g.createLinearGradient(0, 0, 0, 64);
        gr.addColorStop(0, '#080206');
        gr.addColorStop(0.5, '#3a0a16');
        gr.addColorStop(1, '#0c0307');
        g.fillStyle = gr;
        g.fillRect(0, 0, 8, 64);
      }),
      BAND.w,
      BAND.h,
      true,
    );
    const stone = cutStone(th.ruby, 144);
    this.stones.forEach((q) => q.setTexture(stone, 72, 72));
    this.stoneGlow.forEach((q) => q.setTexture(this.glowTex, 150, 150));
    this.judgeBack.setTexture(
      paint(320, 95, (g) => {
        g.scale(1, 95 / 320);
        const gr = g.createRadialGradient(160, 160, 40, 160, 160, 160);
        gr.addColorStop(0, 'rgba(14,2,8,0.96)');
        gr.addColorStop(0.6, 'rgba(14,2,8,0.84)');
        gr.addColorStop(1, 'rgba(14,2,8,0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 320, 320);
      }),
      640,
      190,
    );
    const beams = corona();
    this.rays.forEach((q,i) => q.setTexture(beams, 1650-i*400, 1650-i*400));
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
    const ore = cutStone(['#f0ecec', '#a49ea2', '#39343a'], 144);
    this.ores.forEach((q) => q.setTexture(ore, 66, 66));
    this.oreGlow.forEach((q) => q.setTexture(this.glowTex, 190, 190));
    this.cutGlow.setTexture(this.glowTex, 900, 900);
    this.lanternGlow.setTexture(this.glowTex, 520, 520);
    this.burst.setTexture(this.glowTex, 1400, 1400);
    this.endGlow.setTexture(this.glowTex, 800, 800);
    this.bannerBack.setTexture(fascia(LCD_W, 330, true), LCD_W, 330);
    this.endPanel.setTexture(this.judgeBack.mesh.material.map!, 1000, 620);
    this.endRays.forEach((q, i) => q.setTexture(beams, 980 - i * 240, 980 - i * 240));
    this.endPool.setTexture(this.glowTex, 620, 110);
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

  // --- events from main.ts
  lever(t: number, show: LeverShow) {
    this.leverAt = t;
    this.sparked = false;
    this.show = show;
    this.holdUntil = Math.min(this.holdUntil, t);
    this.holds = [];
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
      const panel = tier >= 4 ? 3 : tier >= 2 ? 2 : 1;
      if (!this.inserts.has(panel)) {
        this.inserts.set(panel, this.insert(panel));
      }
      this.pick.setTexture(this.inserts.get(panel)!, CUT_W, CUT_H);
      if (!this.announce.ready) this.pickText.set(CUT_WORDS[tier], tierStyle(132, tier));
    }
  }

  stop(t: number, stopsDone: number) {
    this.stopAt[stopsDone - 1] = t;
    if (stopsDone === 1 && this.show && this.show.ore !== 'none') this.cue(t, { cue: 'ore', color: this.show.ore });
    if (stopsDone === 3 && this.show?.flash) this.cue(t, { cue: 'flash' });
    if (stopsDone === 3 && this.show?.flash) for (let i = 0; i < 18; i++) this.spawnGem(t, LCD_W / 2, STAGE_H * 0.45, this.theme.ruby);
  }

  /** the results of a finished game; returns when the last pause before one of them ends (`t` when there is none) */
  settle(t: number, after: AfterShow): number {
    this.holds = [];
    let at = t;
    let told = t;
    let until = -1e9;
    for (const o of after.outcomes) {
      const hold = 'hold' in o ? o.hold : 0;
      if (hold > 0 && !(o.kind === 'preFail' && o.quiet)) this.cue(at, { cue: 'hold', ms: hold });
      if (hold > 0 && !(o.kind === 'preFail' && o.quiet)) this.holds.push({ from: at, to: at + hold });
      at += hold;
      if (hold > 0) told = at;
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
      // the games left must not jump before the number is told
      if (o.kind === 'add') until = Math.max(until, hold > 0 ? at : until);
      else until = Math.max(until, at + TIMING.banner.in + (o.kind === 'preFail' || o.kind === 'czFail' || o.kind === 'end' ? TIMING.banner.hold * 0.7 : 0));
      at += TIMING.banner.in + TIMING.banner.hold * 0.6;
    }
    if (until > t && this.lastFrame) {
      this.held = { ...this.lastFrame, nav: null, stopped: [true, true, true], stopsDone: 3 };
      this.holdUntil = until;
    }
    return told;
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
    for (const o of all) o.visible = o === this.bg.mesh || o === this.announce.group;
    for (const o of this.desk.children) o.visible = o === this.stageSheet;
    this.announce.hide();
    this.shards.mesh.renderOrder = 6;
    this.bg.update(t, this.bgParams(t, v), STAGE_H);
    if (v.end) {
      this.drawEnd(t, v.end);
    } else {
      this.drawLever(t);
      if (k === 'normal' || k === 'pre') this.drawNormal(t, v);
      if (k === 'cz') this.drawCz(t, v);
      if (k === 'at') this.drawAt(t, v);
    }
    this.drawFrame(t, v);
    this.drawFlash(t);
    this.drawHold(t);
    this.drawOutcome(t);
    this.drawParticles(t);
  }

  private insert(panel: number) {
    return paint(960, 570, (g) => {
      if (!portrait(g, panel, 960, 570)) g.drawImage(this.glowTex.image, 0, 0, 960, 570);
    });
  }

  /** start on the shaders of every part (shaders.ts) */
  ask(shaders: Shaders) {
    this.announce.warm();
    shaders.ask({ what: this.scene, camera: this.camera, target: this.stage });
    shaders.ask({ what: this.desk, camera: this.deskCamera, target: this.target });
  }

  /** Draw everything once before play: shaders, rooms and pictures would otherwise be made at their first appearance. */
  prepare(renderer: THREE.WebGLRenderer) {
    for (const panel of [1, 2, 3]) {
      if (!this.inserts.has(panel)) this.inserts.set(panel, this.insert(panel));
      renderer.initTexture(this.inserts.get(panel)!);
    }
    for (const o of [...this.scene.children, ...this.desk.children]) o.visible = true;
    for (const look of [NAV_NEXT, NAV_REST]) this.navNums[0].set('1', look);
    this.announce.warm();
    this.bg.prepare(() => this.render(renderer));
  }

  /** pixels of the picture, 1 = LCD_W × STAGE_H */
  setScale(s: number) {
    this.target.setSize(Math.round(LCD_W * s), Math.round(LCD_H * s));
    this.stage.setSize(Math.round(LCD_W * s), Math.round(STAGE_H * s));
  }

  render(renderer: THREE.WebGLRenderer) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.stage);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.target);
    renderer.render(this.desk, this.deskCamera);
    renderer.setRenderTarget(prev);
  }

  // --- background per stage
  private bgParams(t: number, v: LcdFrame): BgParams {
    const th = this.theme;
    const s = v.stage;
    const impact = 1 - span(t - Math.max(...this.stopAt), 0, 410);
    const inner = sceneOf(v) === 1;
    let p: BgParams = { room: 0, impact: s.kind === 'normal' || s.kind === 'pre' ? impact * 0.25 : impact, speed: inner ? 1.6 : 1.2, veinGlow: 0.35, crack: 0, dark: 0, flash: 0, shake: 0, gem: rgb(th.ruby[1]), tense: 0, inner, cut: 0 };
    if (s.kind === 'pre' && (s.phase === 'deep' || s.phase === 'deep2')) {
      p = { ...p, room: 1, speed: 1.2 + 1.8 * easeOut(span(t, this.stageAt, this.stageAt + 1200)), veinGlow: s.phase === 'deep2' ? 1.4 : 0.7, impact };
    }
    if (s.kind === 'pre' && s.phase === 'rush')
      p = { ...p, room: 2, cut: s.step, crack: (s.step - 1) / 3 + 0.2 * easeOut(span(t, this.leverAt, this.leverAt + 400)), speed: 0.3, shake: 3, veinGlow: 0.7, impact };
    if (s.kind === 'cz') p = { ...p, room: 2, crack: 0.12 + 0.065 * (v.czGames - v.czLeft), speed: 0.2, veinGlow: 0.8 };
    // the result of an AT is told in the cave it was played in
    if (v.end) p = { ...p, room: 3, speed: 0.5, impact: 0, dark: 0.35 };
    if (s.kind === 'at') p = { ...p, room: 3, speed: s.judge ? 3 : 7, tense: s.judge ? 1 : 0 };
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
      this.lantern.at(210, 150, 1, sw);
      this.lanternGlow.tint('#ffb347');
      this.lanternGlow.at(210, 200, 1 + 0.3 * Math.sin(k * Math.PI), 0, 0.5 * Math.sin(k * Math.PI));
    }
    if (fx.startsWith('pick')) {
      const c = TIMING.cutIn;
      const tier = Number(fx.slice(4));
      const a = lt - c.delay;
      if (a > 0 && a < c.in + c.hold + c.out) {
        const inK = easeOut(span(a, 0, c.in));
        const outK = easeIn(span(a, c.in + c.hold, c.in + c.hold + c.out));
        const u = (a - c.in) / 1000; // since the blow
        const side = tier >= 4 ? 0 : tier >= 2 ? -1 : 1;
        // pushed in hard by the blow, then drifting; the picture never stands still
        const blow = u < 0 ? 0 : Math.exp(-u / 0.07);
        const zoom = 1 + 0.16 * blow + 0.07 * span(a, c.in, c.in + c.hold) + 0.5 * outK;
        this.pick.at(LCD_W * (0.5 + side * 0.02 * Math.min(1, Math.max(0, u))) + (1 - inK) * 1600, STAGE_H * 0.5 + (this.announce.calm ? 0 : 10 * blow * Math.sin(a / 11)), zoom, -0.03 + 0.02 * span(a, c.in, c.in + c.hold), 1 - outK);
        const above = this.pick.mesh.renderOrder;
        this.announce.field(a / 1000, TIER_FIELDS[tier], { order: above + 0.2, alpha: inK * (1 - outK), speed: 2.2, rain: tier >= 5 ? 1 : 0, edge: 1, ex: 1.7 });
        if (this.announce.ready) this.announce.word(u, CUT_WORDS[tier], TIER_FACES[tier], { x: tier === 2 || tier === 3 ? -0.3 : -0.34, y: -0.2, size: tier === 2 || tier === 3 ? 0.26 : 0.36, roll: 0.08, alpha: 1 - outK, order: above + 0.3, out: outK });
        else {
          const textK = span(a, c.in, c.in + 120);
          this.pickText.at(LCD_W * 0.28, STAGE_H * 0.66, pop(textK), -0.08, textK * (1 - outK));
        }
        if (tier >= 3) this.announce.flash(flashAt(u) * (tier >= 4 ? 1 : 0.8), above + 0.9);
        if (Math.abs(a - c.in) < 20 && !this.sparked) {
          this.sparked = true;
          for (let i = 0; i < 22; i++) this.spawnSpark(t, LCD_W * 0.5, STAGE_H * 0.48, tier >= 5 ? RAINBOW[i % RAINBOW.length] : TIER_COLORS[tier][2]);
        }
      }
      if (a < 0) this.sparked = false;
    }
  }
  private sparked = false;

  // --- normal and 前兆
  private drawNormal(t: number, v: LcdFrame) {
    const s = v.stage;
    let name = sceneOf(v) === 1 ? '坑道' : '坑口';
    if (s.kind === 'pre' && (s.phase === 'deep' || s.phase === 'rush')) name = '深部';
    if (s.kind === 'pre' && s.phase === 'deep2') name = '紅の深部';
    this.stageName.set(name).at(this.stageName.w / 2, 44);
    if (s.kind === 'pre' && s.phase === 'rush') {
      const k = easeOut(span(t, this.stageAt, this.stageAt + 400));
      this.judgeBack.at(LCD_W / 2, 88, 1, 0, k);
      this.rushTitle.set(`掘削3連　${s.step}`, tierStyle(64, s.title)).at(LCD_W / 2, 62, pop(k), 0, k);
      for (let i = 0; i < 3; i++) {
        const on = i < s.step;
        this.dots[i].tint(on ? TIER_COLORS[s.title][2] : '#3a3034');
        this.dots[i].at(LCD_W / 2 - 50 + i * 50, 122, on && i === s.step - 1 ? 1 + 0.15 * Math.sin(t / 90) : 1);
      }
    }
  }

  /** what the message band says; only what the stage on the screen already shows */
  private message(v: LcdFrame): string {
    if (v.end) return '紅玉ラッシュ 終了';
    const s = v.stage;
    if (s.kind === 'cz') return '鉱脈探索　のこりの紅玉が消えるまでに掘り当てろ';
    if (s.kind === 'at') return s.judge ? '継続ジャッジ' : v.gapLeft > 0 ? '紅玉ラッシュ 準備中' : 'レア役で上乗せのチャンス';
    if (s.kind === 'pre' && s.phase === 'rush') return '掘削3連';
    return 'チェリー・スイカ・チャンス目でチャンス';
  }

  /** the colour the picture has now: never anything that is not on the screen */
  private toneAt(t: number, v: LcdFrame): [string, number] {
    const s = v.stage;
    const rain = RAINBOW[Math.floor(t / 110) % RAINBOW.length];
    const tier = (k: number): string => (k >= 5 ? rain : TIER_COLORS[k][2]);
    for (const { o, at } of this.outcomes) {
      const ot = t - at;
      if (ot < 0 || ot > 2400 || (o.kind === 'preFail' && o.quiet)) continue;
      // the end screen brings its own colour with it
      if (o.kind === 'end' && v.end) break;
      if (o.kind === 'preFail' || o.kind === 'czFail' || o.kind === 'end') return ['#8088a0', 0.3];
      if (o.kind === 'add') return [o.tier >= 5 ? rain : '#ffb01e', 1];
      if (o.kind === 'limit' || (o.kind === 'preWin' && o.target === 'direct')) return [rain, 1];
      if (o.kind === 'preGoOn' || (o.kind === 'preWin' && o.target === 'cz')) return ['#ff3a26', 1];
      return ['#ffb01e', 1];
    }
    if (v.end) return [END_GLOW[v.end.id] ?? '#ffb347', 0.5];
    const fx = this.show?.fx;
    const lt = t - this.leverAt;
    if (fx?.startsWith('pick') && lt > TIMING.cutIn.delay && lt < TIMING.cutIn.delay + TIMING.cutIn.in + TIMING.cutIn.hold) return [tier(Number(fx.slice(4))), 0.95];
    if (fx === 'quake' && lt < TIMING.quake.hold) return ['#400008', 0.2];
    if (this.show?.flash && t - this.stopAt[2] >= 0 && t - this.stopAt[2] < TIMING.flash) return ['#ff1838', 1];
    if (s.kind === 'at') {
      const jt = this.show?.judgeTier ?? -1;
      return s.judge ? (jt >= 0 && lt > TIMING.cutIn.delay ? [tier(jt), 0.85] : ['#ff3a2e', 0.6]) : ['#ffa21e', 0.72];
    }
    if (s.kind === 'cz') return ['#ff5a36', 0.6];
    if (s.kind === 'pre' && s.phase === 'rush') return [tier(s.title), 0.6];
    if (s.kind === 'pre' && s.phase === 'deep2') return ['#ff0e34', 0.72];
    if (s.kind === 'pre' && s.phase === 'deep') return ['#ff2a3c', 0.5];
    return sceneOf(v) === 1 ? ['#2a5cff', 0.5] : ['#ff5a26', 0.46];
  }

  /** the iron frame, its stones and band, and what stands on its top edge: the ore lamps or the press order */
  private drawFrame(t: number, v: LcdFrame) {
    const s = v.stage;
    const [hex, level] = this.toneAt(t, v);
    this.tone.set(hex);
    const held = this.holds.find((h) => t >= h.from && t < h.to);
    this.darkness = held ? 0.985 * easeOut(span(t, held.from, held.from + TIMING.veil)) : 0;
    const beat = 0.85 + 0.15 * Math.sin(t / 260);
    this.bandBack.at(BAND.x, BAND.y);
    this.band.set(this.message(v)).at(BAND.x, BAND.y + 1);
    this.iron.at(LCD_W / 2, LCD_H / 2);
    // AT add announced at the lever: the frame around the reels lights up
    const n = v.end ? -1 : (this.show?.notice ?? -1);
    const lt = t - this.leverAt;
    const called = n >= 0 && s.kind === 'at' && lt >= 0 && lt < TIMING.notice * 4;
    this.rim.tint(called ? (n >= 5 ? RAINBOW[Math.floor(t / 80) % 6] : '#ff2030') : hex);
    this.rim.at(LCD_W / 2, LCD_H / 2, 1, 0, called ? easeOut(span(lt, 0, 150)) * (0.8 + 0.2 * Math.sin(t / 60)) : level * 0.62 * beat);
    // the side stones count the games of a CZ down; otherwise they only glow with the picture
    this.stones.forEach((q, i) => {
      const { x, y } = STONES[i];
      const on = s.kind !== 'cz' || i < v.czLeft;
      const last = s.kind === 'cz' && i === v.czLeft - 1;
      q.tint(on ? '#ffffff' : '#3c2c34');
      q.at(x, y, last ? 1.06 + 0.08 * Math.sin(t / 100) : 1);
      this.stoneGlow[i].tint(s.kind === 'cz' ? '#ff4030' : hex);
      this.stoneGlow[i].at(x, y, 1, 0, on ? 0.3 + 0.5 * level * beat : 0);
    });
    if (!v.end) {
      if (v.nav) this.drawNav(t, v, v.nav);
      else this.drawOre(t);
    }
    if (this.darkness) this.deskVeil.at(LCD_W / 2, LCD_H / 2, 1, 0, this.darkness);
    this.tone.multiplyScalar(level);
  }

  private drawOre(t: number) {
    const sh = this.show;
    const lit = sh && sh.ore !== 'none' && t >= this.stopAt[0];
    const k = lit ? easeOut(span(t - this.stopAt[0], 0, TIMING.ore.in)) : 0;
    for (const [i, { x }] of WINDOWS.entries()) {
      const y = FRAME_TOP - 2;
      this.ores[i].at(x, y);
      this.ores[i].tint(lit ? (sh.ore === 'red' ? '#ffb0b8' : '#b0d4ff') : '#9a9094');
      if (lit) {
        this.oreGlow[i].tint(sh.ore === 'red' ? '#ff2a3d' : '#2f8fff');
        this.oreGlow[i].at(x, y, 0.8 + 0.1 * Math.sin(t / 120 + i), 0, 0.9 * k);
      }
    }
  }

  /** press order, standing on the frame right above each reel: the next one is the largest */
  private drawNav(t: number, v: LcdFrame, nav: number[]) {
    for (const [i, { x }] of WINDOWS.entries()) {
      const next = !v.stopped[i] && nav[i] === v.stopsDone + 1;
      const size = next ? NAV_NEXT : NAV_REST;
      const y = FRAME_TOP + 2 - size.size * 0.36;
      if (next) {
        this.oreGlow[i].tint('#ff9a20');
        this.oreGlow[i].at(x, y, 2 + 0.15 * Math.sin(t / 70), 0, 0.85);
      }
      this.navNums[i].set(String(nav[i]), size).at(x, y, next ? 1 + 0.04 * Math.sin(t / 70) : 1, 0, v.stopped[i] ? 0.28 : 1);
    }
  }

  // --- CZ
  private drawCz(_t: number, v: LcdFrame) {
    this.plates();
    this.czLabel.set('鉱脈探索').at(28 + this.czLabel.w / 2 - 22, 42);
    this.czLeft.set(`残り ${v.czLeft}G`).at(LCD_W + 22 - this.czLeft.w / 2, 45);
  }

  private plates() {
    this.corners.forEach((q, i) => q.at(i ? LCD_W - CORNER.w / 2 : CORNER.w / 2, CORNER.h / 2));
  }

  // --- AT: games left and the set in the left corner, medals won in the right one
  private drawAt(t: number, v: LcdFrame) {
    const s = v.stage as Extract<Stage, { kind: 'at' }>;
    this.plates();
    const left = v.gapLeft > 0 ? v.gapLeft : v.setLeft;
    this.leftNum.set(`${v.gapLeft > 0 ? '準備' : '残り'} ${left}G`).at(this.leftNum.w / 2 - 22, 45);
    this.setText.set(`SET ${v.set}`).at(CORNER.w - 12 - this.setText.w / 2, 48);
    this.netText.set(`獲得 ${Math.max(0, v.net)}枚`).at(LCD_W + 16 - this.netText.w / 2, 45);
    if (s.judge) {
      this.judgeBack.at(LCD_W / 2, 154);
      this.judgeTitle.set('継続ジャッジ').at(LCD_W / 2, 132, 1 + 0.03 * Math.sin(t / 120));
      for (let i = 0; i < 3; i++) {
        this.dots[i].tint(i < s.judge ? '#ff3040' : '#3a3034');
        this.dots[i].at(LCD_W / 2 - 50 + i * 50, 186, 1);
      }
      const jt = this.show?.judgeTier ?? -1;
      if (jt >= 0) {
        const a = t - this.leverAt - TIMING.cutIn.delay;
        if (a > 0) {
          this.judgeTitle.set('継続ジャッジ', tierStyle(62, jt));
          this.cutGlow.tint(jt >= 5 ? RAINBOW[Math.floor(t / 70) % 6] : TIER_COLORS[jt][2]);
          this.cutGlow.at(LCD_W / 2, 150, 0.5, 0, 0.5);
        }
      } else this.judgeTitle.set('継続ジャッジ', style(62, ['#ffffff', '#ffd0d0'], '#ffffff', '#5a0010', '#ff3040'));
    }
  }

  /** 紅玉フラッシュ at the third stop: must be unmistakable, it is how a チャンス目 is told from a missed bell */
  private drawFlash(t: number) {
    const u = t - this.stopAt[2];
    if (!this.show?.flash || u < 0 || u > TIMING.flash) return;
    const k = 1 - u / TIMING.flash;
    this.announce.field(u / 1000, PALETTES.ruby, { order: TOP, alpha: Math.min(1, 1.5 * k) * 0.94, speed: 3, ex: 1.8 + 2 * k * k });
    this.announce.flash(flashAt(u / 1000), TOP + 3);
  }

  /** the pause before an outcome is the same darkness whether it is won or lost */
  private drawHold(t: number) {
    for (const h of this.holds) if (t >= h.from && t < h.to) this.veil.at(LCD_W / 2, STAGE_H / 2, 1, 0, 0.985 * easeOut(span(t, h.from, h.from + TIMING.veil)));
  }

  /** the outcomes announced over the whole screen; null for the quiet ones, which keep the plain banner */
  private titleOf(o: Outcome): { title: Title; sub: string } | null {
    const one = (text: string, size: number, face: Title['rows'][0]['face'], y = 0.02) => [{ text, size, y, face }];
    const two = (a: string, b: string, size: number, f1: Title['rows'][0]['face'], f2 = f1) => [
      { text: a, size, y: 0.235, face: f1 },
      { text: b, size: b.length > 3 ? size * 0.82 : size, y: -0.14, face: f2 },
    ];
    switch (o.kind) {
      case 'preWin':
        if (o.target === 'cz') return { title: { rows: two('鉱脈', '探索', 0.41, FACES.ruby), enter: 'drop', palette: PALETTES.amber, rain: 0, major: true, beats: BEATS.cz }, sub: 'チャンスゾーン突入' };
        return o.target === 'ceiling'
          ? { title: { rows: two('紅玉', 'ラッシュ', 0.45, FACES.gold), enter: 'burst', palette: PALETTES.red, rain: 0.25, major: true, beats: BEATS.ceiling }, sub: '天井到達' }
          : { title: { rows: two('紅玉', 'ラッシュ', 0.45, FACES.gold, FACES.rainbow), enter: 'slam', palette: PALETTES.violet, rain: 1, major: true, beats: BEATS.direct }, sub: 'AT直撃' };
      case 'preGoOn':
        return { title: { rows: one('再掘削！', 0.36, FACES.ruby), enter: 'drop', palette: PALETTES.amber, rain: 0, major: false }, sub: '' };
      case 'czWin':
        return { title: { rows: two('鉱脈', '発見！', 0.41, FACES.gold), enter: 'slam', palette: PALETTES.red, rain: 0.25, major: true, beats: BEATS.czWin }, sub: '紅玉ラッシュ突入' };
      case 'add':
        return {
          title: { rows: one(`+${o.games}G`, o.games >= 100 ? 0.44 : 0.5, o.tier >= 5 ? FACES.rainbow : FACES.gold), enter: 'slam', palette: o.tier >= 5 ? PALETTES.violet : PALETTES.red, rain: o.tier >= 5 ? 1 : 0, major: o.tier >= 5, beats: o.tier >= 5 ? BEATS.add100 : undefined },
          sub: '',
        };
      case 'cont':
        return { title: { rows: one('継続！', 0.5, FACES.gold, 0.05), enter: 'spin', palette: PALETTES.red, rain: 0.25, major: true, beats: BEATS.cont }, sub: `SET ${o.set}` };
      case 'limit':
        return { title: { rows: one('完走', 0.62, FACES.rainbow, 0.06), enter: 'burst', palette: PALETTES.violet, rain: 1, major: true, beats: BEATS.limit }, sub: '有利区間 上限到達' };
      default:
        return null;
    }
  }

  // --- outcomes after the third stop
  private drawOutcome(t: number) {
    for (let i = 0; i < this.outcomes.length; i++) {
      const { o, at } = this.outcomes[i];
      const ot = t - at;
      const b = TIMING.banner;
      if (ot < 0) continue;
      const big = this.announce.ready ? this.titleOf(o) : null;
      const next = this.outcomes[i + 1]?.at ?? Infinity;
      if (big) {
        const end = Math.min(big.title.major ? TIMING.major : b.in + b.hold + b.out, next - at);
        if (ot >= end) continue;
        if (o.kind === 'add' && ot < 20) for (let j = 0; j < 16; j++) this.spawnGem(t, LCD_W / 2, STAGE_H * 0.45, GOLD);
        this.announce.title(ot / 1000, (end - ot) / 1000, big.title, TOP);
        this.shards.mesh.renderOrder = TOP + 2;
        const beat = this.announce.calm ? -1 : sinceBeat(ot / 1000, big.title.beats);
        this.shards.update(beat < 0 ? ot : beat * 1000, LCD_W, STAGE_H);
        if (end - ot > 200) this.bg.mesh.visible = false; // fully covered
        if (big.sub) {
          const k = easeOut(span(ot, 180, 380)) * span(end - ot, 0, 160);
          this.bannerSub.set(big.sub, style(56, ['#ffffff', '#ffe0a0'], '#ffffff', '#3a0008')).at(LCD_W / 2 + (1 - k) * 260, STAGE_H * 0.91, 1, -0.02, k);
        }
        continue;
      }
      if (ot > b.in + b.hold + b.out) continue;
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
          main = '封印解除ならず';
          st = style(72, ['#d8d0d0', '#9a9090'], '#000000', '#000000');
          break;
        case 'preGoOn':
          main = '再掘削！';
          st = tierStyle(90, 3);
          break;
        case 'czWin':
          main = '鉱脈発見！';
          sub = '紅玉ラッシュ突入';
          st = tierStyle(120, 4);
          burst = '#ffcf5a';
          break;
        case 'czFail':
          main = '探索終了';
          st = style(64, ['#d8d0d0', '#9a9090'], '#000000', '#000000');
          break;
        case 'add':
          main = `+${o.games}G`;
          st = { ...tierStyle(190, o.tier), small: UNIT };
          burst = o.tier >= 5 ? '#ffffff' : '#ffcf5a';
          if (ot < 20 && ot >= 0) for (let i = 0; i < 16; i++) this.spawnGem(t, LCD_W / 2, STAGE_H * 0.45, GOLD);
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
      const cy = STAGE_H * .45;
      const tilt = burst ? -.045 : 0;
      this.bannerBack.at(LCD_W / 2, cy, 1.1, tilt, alpha * .94);
      this.bannerBack.mesh.scale.y *= inK * (1 - outK);
      this.banner.set(main, st).at(LCD_W / 2, cy - (sub ? 34 : 0), pop(span(ot, 0, b.in)), tilt, alpha);
      if (sub) this.bannerSub.set(sub, style(48, ['#ffffff', '#ffe0a0'], '#000000', '#2a0a00')).at(LCD_W / 2, cy + 88, 1, tilt, alpha);
      if (burst) {
        this.shards.update(ot,LCD_W,STAGE_H);
        this.rays.forEach((q,i) => {
          q.tint(burst);
          q.at(LCD_W/2, cy, .65 + .45*inK, ot*(i ? -.00029 : .0004), alpha * .82);
        });
        this.burst.tint(burst);
        this.burst.at(LCD_W / 2, STAGE_H * 0.43, 0.4 + 0.8 * easeOut(span(ot, 0, 500)), 0, 0.8 * (1 - span(ot, 0, 900)));
      }
    }
  }

  // --- end screen
  private drawEnd(t: number, e: NonNullable<LcdFrame['end']>) {
    const lx = 322;
    this.endPanel.at(lx - 20, STAGE_H * 0.42);
    this.endTitle.set('RESULT').at(lx, 84);
    this.endLine.set(`${e.sets} SET    ${e.games} G`).at(lx, 190);
    const net = this.endNet.set(`獲得 ${Math.max(0, e.net)}枚`);
    // the picture begins at 620: five figures have to fit beside it
    net.at(lx, 322, Math.min(1, 560 / net.w));
    const still = this.announce.calm ? 0 : 1;
    const framed = e.id === 'default';
    const [ax, cy] = [framed ? 936 : 924, STAGE_H * 0.44];
    const key = `${e.id}:${this.theme.id}`;
    let tex = this.endArt.get(key);
    if (!tex) this.endArt.set(key, (tex = paint(END_ART_W, END_ART_H, (g) => drawEndArt(g, e.id, this.theme))));
    const glow = e.id === 'ge5' ? RAINBOW[Math.floor(t / 200) % 6] : (END_GLOW[e.id] ?? '#ffb347');
    this.endGlow.tint(glow);
    this.endGlow.at(ax, cy, 0.85 + 0.05 * Math.sin(t / 300), 0, 0.6);
    // the prize floats before turning rays, its light on the ground below
    this.endRays.forEach((q, i) => {
      q.tint(glow);
      q.at(ax, cy, 1, still * t * (i ? -0.00012 : 0.00016), 0.34);
    });
    const bob = still * Math.sin(t / 900);
    if (!framed) {
      this.endPool.tint(glow);
      this.endPool.at(ax, STAGE_H - 118, 1 - 0.05 * bob, 0, 0.75);
    }
    const size = framed ? 0.92 : 1.12;
    this.endGem.setTexture(tex, END_ART_W * size, END_ART_H * size);
    this.endGem.at(ax, cy - (framed ? 0 : 10 * bob), 1, framed ? 0 : still * 0.025 * Math.sin(t / 1300));
    this.endName.set(e.name).at(ax, STAGE_H - 70, 1, 0, 0.95);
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
