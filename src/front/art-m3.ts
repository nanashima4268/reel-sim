import type { PayTable } from './art.ts';
import type { PanelArt, PanelSizes, Skin, SkinTheme } from './skin.ts';
import { ART_CHASSIS } from './chassis.ts';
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
  chassis: ART_CHASSIS,
  mask: true,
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
    const [, reelH] = s.reel;
    const [, lowerH] = s.lower;
    /** pay table strip along the foot of the lower panel */
    const pay = (g: CanvasRenderingContext2D, y0: number, h: number) => {
      const rows = Math.ceil(pays.rows.length / 3);
      const step = (h - 10) / rows;
      g.fillStyle = '#140826e6';
      g.fillRect(6, y0, 328, h);
      pays.rows.forEach(([ids, text], i) => {
        const x = 10 + Math.floor(i / rows) * 109;
        const y = y0 + 1 + (i % rows) * step;
        ids.forEach((id, k) => {
          if (id) g.drawImage(icons.get(id)!, x + k * 20, y + (step - 11) / 2, 22, 11);
        });
        g.font = '700 8px Gauge,sans-serif';
        g.fillStyle = '#fff3d8';
        g.fillText(text, x + 83, y + step / 2, 42);
      });
      g.font = '6.5px PanelUI,sans-serif';
      g.fillText(pays.note, 170, y0 + h - 5, 300);
    };
    return {
      // the dark bay around the LCD, where the halves of the mask wait
      top: panel(s.top, (g) => {
        g.fillStyle = '#0d0618';
        g.fillRect(0, 0, 340, s.top[1]);
        g.strokeStyle = '#8a5a2a';
        g.lineWidth = 1.5;
        g.strokeRect(3, 3, 334, s.top[1] - 6);
      }),
      reel: panel(s.reel, (g) => {
        // the windows' centre, measured from the panel's top edge
        const cy = ART_CHASSIS.panels.reel[1];
        const row = ART_CHASSIS.windowH * 0.303;
        lanterns(g, 11, 15, 6);
        g.fillStyle = '#0c0716';
        g.fillRect(26, cy - 68, 288, 136);
        // active lines: one mark per row of the window
        g.fillStyle = '#ffe9c2';
        for (const y of pays.lines === 1 ? [cy] : [cy - row, cy, cy + row]) {
          g.beginPath();
          g.moveTo(316, y);
          g.lineTo(324, y - 5);
          g.lineTo(324, y + 5);
          g.fill();
        }
        g.font = '800 11px Gauge,sans-serif';
        g.fillText(String(pays.lines), 331, cy - 4);
        g.font = '700 4.5px Gauge,sans-serif';
        g.fillText(pays.lines === 1 ? 'LINE' : 'LINES', 331, cy + 5);
        g.fillStyle = '#1a0a2e99';
        g.fillRect(0, cy + 70, 340, reelH - cy - 70);
      }),
      lower: panel(s.lower, (g) => (title(g, 170, (lowerH - 52) / 2, 74), pay(g, lowerH - 56, 52))),
    };
  },
};
