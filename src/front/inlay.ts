import type { PanelArt } from './skin.ts';
import { swallowPath } from './art.ts';

// Original foil artwork in panel millimetres, with the origin at top centre.
// Draw on the freshly generated skin canvases, never on the LCD or reel tape.
export function finishPanels(art: PanelArt, ruby: boolean, accent: string) {
  const enamel = ruby ? '#3a0015' : '#071a49';
  const navy = '#070816';
  for (const [part, canvas] of Object.entries(art) as [keyof PanelArt, HTMLCanvasElement][]) {
    if (!canvas) continue;
    const g = canvas.getContext('2d')!;
    const scale = canvas.width / 340;
    const h = canvas.height / scale;
    g.save();
    g.scale(scale, scale);
    g.translate(170, 0);
    const metal = g.createLinearGradient(-160, 0, 160, 22);
    ['#76411f','#fff2bc','#bd792e','#fff3c1','#efac44','#fffbd6','#a15119','#fff3c8','#b86d29']
      .forEach((color, i) => metal.addColorStop(i / 8, color));
    const path = (d: string, fill: string | CanvasGradient, width = 0) => {
      const p = new Path2D(d);
      g.fillStyle = fill;
      g.fill(p);
      if (width) {
        g.strokeStyle = metal;
        g.lineWidth = width;
        g.stroke(p);
      }
    };
    const paired = (draw: () => void) => {
      for (const side of [-1, 1]) {
        g.save();
        g.scale(side, 1);
        draw();
        g.restore();
      }
    };
    const jewel = (x: number, y: number, size: number) => {
      g.save();
      g.translate(x, y);
      g.scale(size, size);
      path('M-1 0 L0 -1.25 1 0 0 1.25Z', enamel, 0.12);
      path('M-.88 0 L0 -1.1 .88 0 0 .45Z', ruby ? '#ff284d' : '#3bcbff');
      path('M0 -.95 L.7 0 0 .45Z', ruby ? '#8d0029' : '#2045be');
      path('M-.72 0 L0 -.95 -.25 -.06Z', '#fff2dc');
      path('M-.7 .15 L0 .5 .7 .15 0 1.06Z', accent);
      g.restore();
    };
    const crest = (y: number) => {
      g.save();
      g.translate(0, y);
      paired(() => {
        path('M5 -4 L44 -7 77 -4 127 -11 101 2 57 4 40 8 7 6Z', enamel, 0.9);
        for (let i = 0; i < 3; i++) {
          g.save();
          g.translate(14, -3 + 4 * i);
          g.scale(1 - i * 0.19, 1);
          path(ruby ? 'M0 0 L37 -2 57 0 103 -5 81 0 33 1Z' : 'M0 0 Q43 4 103 -5 Q56 5 0 2Z', metal);
          g.restore();
        }
      });
      if (ruby) jewel(0, 0, 12);
      else {
        g.scale(14, -13);
        g.beginPath();
        swallowPath(g);
        g.fillStyle = metal;
        g.fill();
        g.strokeStyle = navy;
        g.lineWidth = 0.09;
        g.stroke();
      }
      g.restore();
    };
    if (part === 'reel') {
      const shade = g.createLinearGradient(0, 0, 0, h);
      shade.addColorStop(0, enamel);
      shade.addColorStop(0.45, ruby ? '#50081e77' : '#0c276042');
      shade.addColorStop(0.79, enamel);
      shade.addColorStop(0.8, navy);
      shade.addColorStop(1, '#121321');
      g.fillStyle = shade;
      g.fillRect(-170, 0, 340, h);
      paired(() => {
        path('M0 33 H106 L145 6 H170 V24 L128 40 V170 L164 182 H117 L100 177 H0Z', enamel, 1);
        for (let i = 0; i < 6; i++) {
          g.save();
          g.translate(0, i * 3);
          path('M94 29 L149 -3 H154 L110 27Z', i % 2 ? enamel : metal);
          g.restore();
        }
        path('M122 40 L164 25 V168 L122 176Z', navy, 1.1);
        path('M0 180 H107 L157 186 H0Z', metal);
        path('M119 101 L126 105 119 109Z', '#ffe493');
      });
      // The left column carries the six live lamps. Only the right is ornamental.
      for (let i = -2; i <= 2; i++) jewel(145, 105 + 24 * i, i === 0 ? 10 : 6);
      crest(18);
      if (ruby) {
        for (let i = -1; i <= 1; i++) jewel(-101 + i * 17, 207, i ? 5 : 10);
      }
    }
    if (part === 'top' && ruby) crest(19);
    if (!ruby && (part === 'top' || part === 'lower')) {
      paired(() => {
        g.scale(1, h / 160);
        path('M48 160 Q145 141 170 60 V160Z', enamel, 1.5);
        path('M0 160 Q141 148 170 86 V160Z', metal);
        path('M24 160 Q136 152 170 108 V160Z', enamel);
        path('M103 0 H170 V47 Q155 12 103 0Z', enamel, 1.6);
        jewel(151, 136, 8);
      });
    }
    g.strokeStyle = metal;
    for (const inset of [2, 4]) {
      g.lineWidth = inset === 2 ? 1.6 : 0.5;
      g.strokeRect(-170 + inset, inset, 340 - 2 * inset, h - 2 * inset);
    }
    g.restore();
  }
}
