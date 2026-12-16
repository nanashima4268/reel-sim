export type Pen = CanvasRenderingContext2D;
export const gold = ['#fffbdd', '#ffd971', '#b56611', '#fff4a8', '#f7b534'];
const cache = new Map<string, Promise<HTMLImageElement>>();
export function image(url: string) {
  const prior = cache.get(url);
  if (prior) return prior;
  const loading = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Panel texture failed to load'));
    img.src = url;
  });
  cache.set(url, loading);
  return loading;
}
export function gradient(g: Pen, y: number, h: number, colors: string[]) {
  const paint = g.createLinearGradient(0, y, 0, y + h);
  colors.forEach((c, i) => paint.addColorStop(i / (colors.length - 1), c));
  return paint;
}
export function label(g: Pen, text: string, x: number, y: number, size: number, width: number, color = '#fff6d6') {
  g.font = `700 ${size}px Gauge, PanelUI, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, x, y, width);
}
export function band(g: Pen, x: number, y: number, w: number, h: number, color: string, trim: string) {
  const cut = Math.min(6, h * 0.23);
  g.beginPath();
  g.moveTo(x + cut, y);
  g.lineTo(x + w - cut, y);
  g.lineTo(x + w, y + cut);
  g.lineTo(x + w, y + h - cut);
  g.lineTo(x + w - cut, y + h);
  g.lineTo(x + cut, y + h);
  g.lineTo(x, y + h - cut);
  g.lineTo(x, y + cut);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = trim;
  g.lineWidth = 0.65;
  g.stroke();
}
