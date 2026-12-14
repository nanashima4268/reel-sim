import { paint } from './draw.ts';

type Ink = CanvasRenderingContext2D;
function alloy(g: Ink, height: number) {
  const gr = g.createLinearGradient(0, 0, 0, height);
  ['#85411b', '#fffce0', '#ffcf57', '#7b3509', '#fff6aa', '#ed9a2c', '#642409', '#ffdc75', '#fff9da'].forEach((c, i) =>
    gr.addColorStop(i / 8, c),
  );
  return gr;
}

/** Octagonal cut stone in a triple stepped setting. */
export function medallion(ruby: string) {
  return paint(240, 240, (g) => {
    const gold = alloy(g, 240);
    g.translate(120, 120);
    const vertex = (i: number, r: number) => {
      const a = (i * Math.PI) / 8;
      return [r * Math.cos(a), r * Math.sin(a)] as const;
    };
    for (const [r, ink] of [
      [119, '#190814'],
      [115, gold],
      [106, '#51190a'],
      [101, gold],
      [95, '#310216'],
      [89, ruby],
    ] as const) {
      g.beginPath();
      for (let j = 0; j < 8; j++) g.lineTo(...vertex(2 * j + 1, r));
      g.closePath();
      g.fillStyle = ink;
      g.fill();
    }
    for (let i = 0; i < 16; i++) {
      g.beginPath();
      g.moveTo(...vertex(i, i % 2 ? 89 : 82));
      g.lineTo(...vertex(i + 1, i % 2 ? 82 : 89));
      g.lineTo(...vertex(i + 1, 49));
      g.closePath();
      g.fillStyle = ['#ffbd9266', '#4d0026bb', '#fff9', '#29001c88'][i % 4];
      g.fill();
    }
  });
}

export function fascia(w: number, h: number, banner = false) {
  return paint(w, h, (g) => {
    const gold = alloy(g, h);
    const enamel = g.createLinearGradient(0, 0, 0, h);
    ['#140414', '#790b25', '#34071e', '#12081c', '#560819'].forEach((c, i) => enamel.addColorStop(i / 4, c));
    g.fillStyle = enamel;
    g.fillRect(0, 0, w, h);
    for (const flip of [1, -1]) {
      g.save();
      if (flip < 0) {
        g.translate(w, 0);
        g.scale(-1, 1);
      }
      for (let j = 0; j < 9; j++) {
        g.beginPath();
        const x = 18 * j;
        g.moveTo(x, 0);
        g.lineTo(x + 76, h / 2);
        g.lineTo(x, h);
        g.strokeStyle = j % 3 === 0 ? gold : '#ffb35655';
        g.lineWidth = j === 0 ? 10 : 2;
        g.stroke();
      }
      g.restore();
    }
    g.fillStyle = gold;
    for (const y of [0, h - 10]) g.fillRect(0, y, w, 10);
    g.fillStyle = '#fff4c2';
    for (const y of [14, h - 16]) g.fillRect(0, y, w, 2);
    if (!banner) {
      g.globalCompositeOperation = 'destination-in';
      const fade = g.createLinearGradient(0, 0, w, 0);
      fade.addColorStop(0, '#fff');
      fade.addColorStop(0.38, '#ffff');
      fade.addColorStop(0.5, '#fff8');
      fade.addColorStop(0.62, '#ffff');
      fade.addColorStop(1, '#fff');
      g.fillStyle = fade;
      g.fillRect(0, 0, w, h);
    }
  });
}

/** Specular spokes behind a win. Two meshes rotate in opposite directions. */
export function corona() {
  return paint(900, 900, (g) => {
    const beam = g.createRadialGradient(450, 450, 30, 450, 450, 448);
    beam.addColorStop(0, '#fff');
    beam.addColorStop(0.43, '#fff9');
    beam.addColorStop(1, '#fff0');
    g.fillStyle = beam;
    g.translate(450, 450);
    for (let i = 0; i < 72; i++) {
      g.rotate(Math.PI / 36);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(445, 0);
      g.lineTo(445, i % 3 ? 4 : 24);
      g.fill();
    }
  });
}
