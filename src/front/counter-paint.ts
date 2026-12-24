/**
 * The data counter's two pictures (printed face, LCD) as plain pixel arrays. Their text and glows take
 * tens of ms on a phone, so a worker draws them when it can; otherwise the same painter runs here.
 * Pixels rather than canvases: iOS Safari stalls for a long time when a canvas is uploaded to WebGL.
 */
import { drawFace, FACE_H, FACE_PX, FACE_W, type FaceModel } from './counter-face.ts';
import { drawLcd, LCD_H, LCD_W, type LcdModel, loadBackdrop, loadCounterFonts } from './counter-lcd.ts';

export type PaintJob =
  | { kind: 'open'; fonts: string; view: string }
  | { kind: 'face'; model: FaceModel }
  /** `model` comes only when the data or the page changed (a new `rev`); other frames move the clock */
  | { kind: 'lcd'; model: LcdModel | null; rev: number; now: number };
type Picture = 'face' | 'lcd';

function context(w: number, h: number): CanvasRenderingContext2D {
  const c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no 2D canvas here');
  return g as CanvasRenderingContext2D;
}

export class CounterPainter {
  private readonly face = context(FACE_W * FACE_PX, FACE_H * FACE_PX);
  private readonly lcd = context(LCD_W, LCD_H);
  private model: LcdModel | null = null;

  /** `view`: the picture behind the LCD's data */
  static async open(fonts: string, view: string) {
    await Promise.all([loadCounterFonts(fonts), loadBackdrop(view)].map((p) => p.catch(() => undefined)));
    return new CounterPainter();
  }

  paint(job: Exclude<PaintJob, { kind: 'open' }>): Uint8ClampedArray<ArrayBuffer> {
    if (job.kind === 'face') {
      drawFace(this.face, job.model);
      return this.face.getImageData(0, 0, FACE_W * FACE_PX, FACE_H * FACE_PX).data;
    }
    if (job.model) this.model = job.model;
    if (this.model) drawLcd(this.lcd, { ...this.model, now: job.now }, job.rev);
    return this.lcd.getImageData(0, 0, LCD_W, LCD_H).data;
  }
}

/** Main-thread side: asks for pictures and passes each finished one on. */
export class CounterPrinter {
  private worker: Worker | null = null;
  private local: CounterPainter | null = null;
  private busy: Record<Picture, boolean> = { face: false, lcd: false };
  private nextFace: FaceModel | null = null;
  private sentRev = -1;
  private readonly show: (what: Picture, pixels: Uint8ClampedArray<ArrayBuffer>) => void;

  constructor(show: (what: Picture, pixels: Uint8ClampedArray<ArrayBuffer>) => void) {
    this.show = show;
  }

  /** resolves once the fonts and the picture are in; falls back to this thread where a worker can't draw text */
  async open(fonts: string, view: string) {
    const ready = await new Promise<boolean>((done) => {
      try {
        const w = new Worker(new URL('./counter-worker.ts', import.meta.url), { type: 'module' });
        this.worker = w;
        w.onerror = () => done(false);
        w.onmessage = ({ data }: MessageEvent<{ kind: 'ready' | 'failed' } | { kind: Picture; pixels: Uint8ClampedArray<ArrayBuffer> }>) => {
          if (data.kind === 'ready' || data.kind === 'failed') return done(data.kind === 'ready');
          if (!('pixels' in data)) return;
          this.busy[data.kind] = false;
          this.show(data.kind, data.pixels);
          if (data.kind === 'face' && this.nextFace) this.face(this.nextFace);
        };
        w.postMessage({ kind: 'open', fonts, view } satisfies PaintJob);
        setTimeout(() => done(false), 10000);
      } catch {
        done(false);
      }
    });
    if (ready) return;
    this.worker?.terminate();
    this.worker = null;
    this.local = await CounterPainter.open(fonts, view);
  }

  private send(job: Exclude<PaintJob, { kind: 'open' }>) {
    if (this.local) return this.show(job.kind, this.local.paint(job));
    this.busy[job.kind] = true;
    this.worker!.postMessage(job);
  }

  /** the newest face always gets printed, even if one is being drawn */
  face(model: FaceModel) {
    this.nextFace = this.busy.face ? model : null;
    if (!this.busy.face) this.send({ kind: 'face', model });
  }

  /** false when the previous picture isn't finished yet: ask again on a later frame */
  lcd(model: () => LcdModel, rev: number, now: number): boolean {
    if (this.busy.lcd) return false;
    this.send({ kind: 'lcd', model: rev === this.sentRev ? null : model(), rev, now });
    this.sentRev = rev;
    return true;
  }
}
