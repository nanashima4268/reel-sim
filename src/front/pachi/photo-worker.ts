/**
 * Decodes a picture off the main thread, which would stand still for up to 30 ms while something is played, and cuts it into
 * strips of plain numbers: to take over a decoded picture as it is costs Safari ten times as long.
 */
/** a part of a picture as wide as the whole: its numbers, one or four a pixel, or the picture itself */
export interface Strip {
  width: number;
  height: number;
  data: Uint8Array<ArrayBuffer> | ImageBitmap;
}
/** pixels in a strip */
const MOST = 400_000;
const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; file: Blob; grey: boolean }>) => void) | null; postMessage(m: unknown, transfer: Transferable[]): void };
async function cut(file: Blob, grey: boolean): Promise<Strip[]> {
  const all = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const { width, height } = all, rows = Math.ceil(MOST / width);
  const g = new OffscreenCanvas(width, rows).getContext('2d', { willReadFrequently: true })!;
  g.globalCompositeOperation = 'copy';
  const strips: Strip[] = [];
  for (let y = 0; y < height; y += rows) {
    const h = Math.min(rows, height - y);
    g.drawImage(all, 0, y, width, h, 0, 0, width, h);
    const { data } = g.getImageData(0, 0, width, h);
    const red = grey && new Uint8Array(width * h);
    if (red) for (let i = 0; i < red.length; i++) red[i] = data[i * 4];
    strips.push({ width, height: h, data: red || new Uint8Array(data.buffer) });
  }
  all.close();
  return strips;
}
scope.onmessage = async ({ data: { id, file, grey } }) => {
  const strips = await cut(file, grey).catch(() => null);
  scope.postMessage({ id, strips }, strips?.map((s) => (s.data as Uint8Array<ArrayBuffer>).buffer) ?? []);
};
