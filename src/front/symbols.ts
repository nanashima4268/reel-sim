const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/**
 * Draw a reel tape as a vertical strip canvas: slot k occupies rows [k*cellH, (k+1)*cellH).
 * `strip` is in engine order; slots are drawn in reverse (see physics.slotToIndex).
 */
export async function drawTape(strip: string[], symbols: Record<string, string>, cellW = 360, cellH = 180): Promise<HTMLCanvasElement> {
  const n = strip.length;
  const c = document.createElement('canvas');
  c.width = cellW;
  c.height = cellH * n;
  const g = c.getContext('2d')!;
  // tape: slightly warm white film with faint fibre
  g.fillStyle = '#f7f4ec';
  g.fillRect(0, 0, c.width, c.height);
  const imgs = new Map<string, HTMLImageElement>();
  for (const id of new Set(strip)) {
    imgs.set(id, await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(symbols[id])}`));
  }
  for (let slot = 0; slot < n; slot++) {
    const id = strip[(n - slot) % n];
    const y = slot * cellH;
    // the tape's v axis runs upward on screen, so each cell is drawn upside down on the canvas
    g.save();
    g.translate(0, y + cellH);
    g.scale(1, -1);
    g.drawImage(imgs.get(id)!, 0, 0, cellW, cellH);
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.05)';
    g.fillRect(0, y, cellW, 1);
  }
  // printed edge bands
  g.fillStyle = 'rgba(0,0,0,0.08)';
  g.fillRect(0, 0, 6, c.height);
  g.fillRect(cellW - 6, 0, 6, c.height);
  return c;
}
