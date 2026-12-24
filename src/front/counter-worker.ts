/** Draws the data counter off the main thread and hands back pixels (docs/research/rendering.md). */
import { CounterPainter, type PaintJob } from './counter-paint.ts';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<PaintJob>) => void) | null;
  postMessage(m: unknown, transfer?: Transferable[]): void;
};
let painter: Promise<CounterPainter>;
scope.onmessage = async ({ data }) => {
  if (data.kind === 'open') {
    painter = CounterPainter.open(data.fonts, data.view);
    return void painter.then(() => scope.postMessage({ kind: 'ready' }), () => scope.postMessage({ kind: 'failed' }));
  }
  const pixels = (await painter).paint(data);
  scope.postMessage({ kind: data.kind, pixels }, [pixels.buffer]);
};
