/** Decodes a picture off the main thread, which would stand still for up to 30 ms while something is played. */
const scope = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; file: Blob }>) => void) | null; postMessage(m: unknown, transfer: Transferable[]): void };
scope.onmessage = async ({ data: { id, file } }) => {
  const picture = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => null);
  scope.postMessage({ id, picture }, picture ? [picture] : []);
};
