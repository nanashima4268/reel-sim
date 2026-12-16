import type { PayTable } from './art.ts';
import type { PanelArt, PanelSizes, Skin, SkinTheme } from './skin.ts';
import { MINE_SYMBOLS, SYMBOL_SVG } from './symbols.ts';

/**
 * Machine #3「狐宵祭」: PLACEHOLDER panels (flat dusk sky, lantern rows, lettering) so the machine can be
 * played while its real artwork, LCD and 役モノ are designed (docs/specs/machines.md). Symbols are machine #1's, the blank is machine #2's.
 */
const SYMBOLS = { ...SYMBOL_SVG, XX: MINE_SYMBOLS.XX };
const THEMES: SkinTheme[] = [
  { id: 'A', name: '宵の紫＋朱', frame: { color: '#5b3a86', metalness: 0.9, roughness: 0.28 }, deck: { color: '#3a2458', metalness: 0.85, roughness: 0.32 }, gem: '#ff5a2a', glow: 0.5 },
];
const FONT = '"Hiragino Mincho ProN","Yu Mincho",serif';

export const M3_SKIN: Skin = {
  id: 'm3',
  layout: 'normal',
  themes: THEMES,
  symbols: SYMBOLS,
  lamp: 'lantern',
  async panels(_i, pays: PayTable, s: PanelSizes): Promise<PanelArt> {
    const icons = new Map(
      await Promise.all(
        Object.entries(SYMBOLS).map(async ([id, svg]) => {
          const img = new Image();
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
          await img.decode();
          return [id, img] as const;
        }),
      ),
    );
    const panel = ([w, h]: [number, number], paint: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas');
      c.width = w * 4;
      c.height = h * 4;
      const g = c.getContext('2d')!;
      g.scale(4, 4);
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#241045');
      sky.addColorStop(0.65, '#6b2a7d');
      sky.addColorStop(1, '#d4472c');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      paint(g);
      return c;
    };
    const lanterns = (g: CanvasRenderingContext2D, y: number, n: number, r: number) => {
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * 340) / n;
        g.fillStyle = '#ff7a3a';
        g.beginPath();
        g.ellipse(x, y, r * 0.8, r, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1a0a2e';
        g.fillRect(x - r * 0.45, y - r - 1, r * 0.9, 2);
        g.fillRect(x - r * 0.45, y + r - 1, r * 0.9, 2);
      }
    };
    const title = (g: CanvasRenderingContext2D, x: number, y: number, size: number) => {
      g.font = `800 ${size}px ${FONT}`;
      g.lineJoin = 'round';
      g.strokeStyle = '#1a0a2e';
      g.lineWidth = size * 0.18;
      g.strokeText('狐宵祭', x, y);
      g.fillStyle = '#ffe9c2';
      g.fillText('狐宵祭', x, y);
    };
    const pay = (g: CanvasRenderingContext2D) => {
      const rows = Math.ceil(pays.rows.length / 2);
      const step = (s.pay[1] - 18) / rows;
      g.fillStyle = '#140826e6';
      g.fillRect(6, 4, 328, s.pay[1] - 8);
      pays.rows.forEach(([ids, text], i) => {
        const x = 10 + Math.floor(i / rows) * 162;
        const y = 6 + (i % rows) * step;
        ids.forEach((id, k) => {
          if (id) g.drawImage(icons.get(id)!, x + k * 32, y + (step - 16) / 2, 32, 16);
        });
        g.font = '700 11px Gauge,sans-serif';
        g.fillStyle = '#fff3d8';
        g.fillText(text, x + 128, y + step / 2, 58);
      });
      g.font = '8px PanelUI,sans-serif';
      g.fillText(pays.note, 170, s.pay[1] - 9, 300);
    };
    return {
      top: panel(s.top, (g) => (lanterns(g, 18, 9, 9), title(g, 170, s.top[1] * 0.55, 56))),
      pay: panel(s.pay, pay),
      reel: panel(s.reel, (g) => {
        lanterns(g, 18, 11, 8);
        g.fillStyle = '#0c0716';
        g.fillRect(47, 37, 246, 136);
        // active lines: one mark per row of the window (rows at y 68, 105, 142)
        g.fillStyle = '#ffe9c2';
        for (const y of pays.lines === 1 ? [105] : [68, 105, 142]) {
          g.beginPath();
          g.moveTo(297, y);
          g.lineTo(306, y - 5);
          g.lineTo(306, y + 5);
          g.fill();
        }
        g.font = '800 20px Gauge,sans-serif';
        g.fillText(String(pays.lines), 322, 100);
        g.font = '700 7px Gauge,sans-serif';
        g.fillText(pays.lines === 1 ? 'LINE' : 'LINES', 322, 115);
      }),
      lower: panel(s.lower, (g) => title(g, 170, s.lower[1] / 2, 38)),
    };
  },
};
