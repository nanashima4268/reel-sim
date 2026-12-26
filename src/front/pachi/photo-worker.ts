/**
 * Decodes a picture off the main thread, which would stand still for up to 30 ms while something is played, and cuts it into
 * strips: an iPhone 17 takes 1.5 ms to hand one over, and 40 for the whole.
 */
/** pixels */
const STRIP = 250_000;
const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; file: Blob }>) => void) | null; postMessage(m: unknown, transfer: Transferable[]): void };
const as = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const;
async function cut(file: Blob) {
  const all = await createImageBitmap(file, as);
  const { width, height } = all, rows = Math.ceil(STRIP / width);
  const strips: ImageBitmap[] = [];
  for (let y = 0; y < height; y += rows) strips.push(await createImageBitmap(all, 0, y, width, Math.min(rows, height - y), as));
  all.close();
  return strips;
}
scope.onmessage = async ({ data: { id, file } }) => {
  const strips = await cut(file).catch(() => null);
  scope.postMessage({ id, strips }, strips ?? []);
};
