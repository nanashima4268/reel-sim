import type { PayTable } from './art.ts';
import type { PanelArt, PanelSizes } from './skin.ts';

type Pen = CanvasRenderingContext2D;
type Finish = { ruby: boolean; variant: string; accent: string };
const gold = ['#fffbdd', '#ffd971', '#b56611', '#fff4a8', '#f7b534'];
const cache = new Map<string, Promise<HTMLImageElement>>();
function image(url: string) {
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
function gradient(g: Pen, y: number, h: number, colors: string[]) {
  const paint = g.createLinearGradient(0, y, 0, y + h);
  colors.forEach((c, i) => paint.addColorStop(i / (colors.length - 1), c));
  return paint;
}
function label(g: Pen, text: string, x: number, y: number, size: number, width: number, color = '#fff6d6') {
  g.font = `700 ${size}px Gauge, PanelUI, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, x, y, width);
}
function nameplate(g: Pen, ruby: boolean, x: number, y: number, size: number, width: number) {
  g.save();
  g.translate(x, y);
  if (!ruby) {
    g.rotate(-0.08);
    g.transform(1, 0, -0.16, 1, 0, 0);
  }
  const name = ruby ? '紅玉坑道' : 'ラッキースワロー';
  g.font = `400 ${size}px ${ruby ? 'Shaft' : 'Flight'}, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.scale(width / g.measureText(name).width, 1);
  g.lineJoin = 'round';
  const edge = (color: string | CanvasGradient, weight: number, lift = 0) => {
    g.strokeStyle = color;
    g.lineWidth = size * weight;
    g.strokeText(name, 0, size * lift);
  };
  edge('#08091c', 0.20, 0.07);
  edge(gradient(g, -size / 2, size, gold), 0.16);
  edge(ruby ? '#270312' : '#112455', 0.09);
  g.fillStyle = gradient(g, -size / 2, size, ruby
    ? ['#fffed0','#ffb73f','#fff5cc','#ff773e','#ff1638']
    : ['#ffffff','#fffbe5','#ffec81','#ff9d0b','#fa4422']);
  g.fillText(name, 0, 0);
  g.restore();
}
function band(g: Pen, x: number, y: number, w: number, h: number, color: string, trim: string) {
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
function table(g: Pen, pays: PayTable, icons: Map<string, HTMLImageElement>, f: Finish) {
  const { ruby } = f;
  const rows = Math.ceil(pays.rows.length / 2);
  const start = ruby ? 9 : 19;
  const step = ruby ? 21 : 22;
  band(g, 7, start - 2, 326, step * rows + 4, ruby ? '#210311ed' : '#051635ee', '#ffde88');
  pays.rows.forEach(([ids, text], i) => {
    const x = 10 + Math.floor(i / rows) * 161;
    const y = start + (i % rows) * step;
    g.fillStyle = i % rows % 2 ? '#ffffff05' : '#ffdeb01c';
    g.fillRect(x, y, 159, step - 1);
    ids.forEach((id, k) => {
      const left = x + 1 + k * 32;
      if (id) g.drawImage(icons.get(id)!, left, y + (step - 16) / 2, 32, 16);
      else label(g, 'ANY', left + 16, y + step / 2, 8, 28, '#b5bdd7');
    });
    label(g, text, x + 128, y + step / 2, text.length > 2 ? 11 : 15, 57,
      text.includes('BONUS') ? '#ffdc69' : '#fffbe4');
  });
  if (!ruby) label(g, 'P A Y O U T    •    L U C K Y   S W A L L O W', 170, 10, 9, 260);
  const noteY = ruby ? 81 : 114;
  band(g, 45, noteY - 6, 250, 12, '#080a1bee', '#be934a');
  label(g, pays.note, 170, noteY, 8, 238);
}
function windows(g: Pen, f: Finish, lines: number) {
  const { ruby, accent } = f;
  const dark = ruby ? '#210112' : '#031337';
  const trim = ruby ? '#ffbd74' : '#fff3c0';
  // Front coordinates in mm. Window centres are at (90,105), (170,105), (250,105).
  band(g, 47, 37, 246, 136, dark, trim);
  g.fillStyle = '#090a10';
  g.fillRect(52,42,236,126);
  g.fillStyle = gradient(g, 165, 65, [dark + '00', dark, '#060710']);
  g.fillRect(0, 165, 340, 65);
  band(g, 4, 49, 41, 97, '#050516', trim);
  const marks = lines === 1 ? [105] : [68, 105, 142];
  for (const y of marks) {
    g.beginPath();
    g.moveTo(289, y);
    g.lineTo(299, y - 5);
    g.lineTo(299, y + 5);
    g.closePath();
    g.fillStyle = '#fff2a4';
    g.fill();
    g.strokeStyle = dark;
    g.stroke();
  }
  band(g, 303, 84, 30, 42, dark + 'ed', trim);
  label(g, String(lines), 318, 100, 23, 25, '#ffdc75');
  label(g, lines === 1 ? 'LINE' : 'LINES', 318, 117, 8, 25);
  if (ruby) {
    nameplate(g, true, 69, 204, 19, 82);
    label(g, 'R U B Y   S H A F T', 69, 220, 6, 84);
  }
  for (const y of [181, 184]) {
    g.fillStyle = y === 181 ? trim : accent;
    g.fillRect(0, y, 340, y === 181 ? 1 : 0.5);
  }
}

// Paint in physical panel coordinates. Preserve the LCD opening and leave all
// gameplay information on its original, independent mesh.
export async function printPanels(s: PanelSizes, pays: PayTable, symbols: Record<string,string>, f: Finish): Promise<PanelArt> {
  const { ruby, variant } = f;
  const art = await image(ruby ? '/panels/mine.webp' : '/panels/flight.webp');
  const icons = new Map(await Promise.all(Object.entries(symbols).map(async ([id, svg]) =>
    [id, await image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))] as const)));
  const panel = ([w, h]: [number,number], paint: (g: Pen) => void) => {
    const c = document.createElement('canvas');
    c.width = w * 4;
    c.height = h * 4;
    const g = c.getContext('2d')!;
    g.scale(4,4);
    g.fillStyle = ruby ? '#2b0010' : '#041332';
    g.fillRect(0,0,w,h);
    paint(g);
    g.strokeStyle = gradient(g, 0, h, gold);
    g.lineWidth = 1;
    g.strokeRect(2, 2, w - 4, h - 4);
    return c;
  };
  const backdrop = (g: Pen, y: number, h: number, align: number) => {
    const w = Math.max(h * art.width / art.height, 340);
    const height = w * art.height / art.width;
    g.save();
    g.beginPath();
    g.rect(0,y,340,h);
    g.clip();
    g.drawImage(art, (340 - w) * align, y + (h - height) * 0.42, w, height);
    if (variant !== 'A') {
      g.globalCompositeOperation = ruby ? 'overlay' : 'source-atop';
      g.fillStyle = ruby ? (variant === 'B' ? '#ffb33499' : '#a740c1aa') :
        (variant === 'B' ? '#0c074b99' : '#ff8cd180');
      g.fillRect(0,y,340,h);
    }
    g.restore();
  };
  const top = panel(ruby ? [s.top[0], s.top[1] + s.pay[1] + 6] : s.top, g => {
    if (ruby) {
      backdrop(g,0,288,0.84);
      backdrop(g,0,49,0);
      nameplate(g,true,164,22,31,147);
      label(g,'R U B Y   S H A F T',170,277,9,170);
    } else {
      backdrop(g,0,160,0.24);
      nameplate(g,false,222,73,39,205);
      band(g,157,103,144,15,'#04143ee8','#ffe7a3');
      label(g,'L U C K Y   S W A L L O W',229,110,10,134);
    }
  });
  const reel = panel(s.reel, g => {
    backdrop(g,0,230,ruby ? 0.94 : 0.32);
    windows(g,f,pays.lines);
    if (ruby) nameplate(g,true,170,18,24,121);
    else {
      band(g,97,9,146,20,'#061844db','#ffedbc');
      label(g,'LUCKY  SWALLOW',170,19,17,133);
    }
  });
  const lower = panel(s.lower, g => {
    backdrop(g,0,s.lower[1],0.5);
    if (ruby) {
      g.save();
      g.scale(1, s.lower[1] / 93);
      table(g,pays,icons,f);
      g.restore();
    } else nameplate(g,false,223,s.lower[1]/2,31,194);
  });
  const pay = ruby ? undefined : panel(s.pay, g => {
    backdrop(g,0,s.pay[1],0.4);
    table(g,pays,icons,f);
  });
  return { top, pay, reel, lower };
}
