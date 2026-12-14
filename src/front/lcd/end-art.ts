/**
 * Pictures of the AT end screens (each one is a hint about the setting; ids and weights are in
 * M2_SHOW.endScreens). Original canvas illustrations in the mine motif.
 */
import { gem, type RubyTheme } from '../art-m2.ts';
import { RAINBOW } from './draw.ts';

export const END_ART_W = 640;
export const END_ART_H = 400;

type C3 = [string, string, string];

/** an uncut stone: a rough grey shell broken open on one side to show coloured crystal */
function rawStone(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, c: C3) {
  const pts: [number, number][] = [];
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2;
    const rr = r * (0.82 + 0.18 * Math.sin(k * 2.7 + 1.3));
    pts.push([cx + Math.cos(a) * rr * 1.15, cy + Math.sin(a) * rr * 0.85]);
  }
  const shell = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  shell.addColorStop(0, '#9a928c');
  shell.addColorStop(1, '#3a3532');
  g.fillStyle = shell;
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
  // broken face with crystal points
  g.save();
  g.beginPath();
  g.ellipse(cx + r * 0.1, cy - r * 0.05, r * 0.72, r * 0.5, -0.2, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = c[2];
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  for (let k = 0; k < 9; k++) {
    const x = cx - r * 0.5 + (k % 5) * r * 0.26;
    const y = cy - r * 0.2 + Math.floor(k / 5) * r * 0.32;
    const h = r * (0.35 + 0.15 * Math.sin(k * 1.7));
    const gr = g.createLinearGradient(x, y - h, x, y + h * 0.3);
    gr.addColorStop(0, c[0]);
    gr.addColorStop(0.6, c[1]);
    gr.addColorStop(1, c[2]);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - r * 0.1, y + h * 0.3);
    g.lineTo(x, y - h);
    g.lineTo(x + r * 0.1, y + h * 0.3);
    g.closePath();
    g.fill();
  }
  g.restore();
}

/** a mine cart in the given metal, heaped with rubies */
function cart(g: CanvasRenderingContext2D, cx: number, cy: number, metal: C3, t: RubyTheme) {
  for (let i = 0; i < 9; i++) gem(g, cx - 120 + (i % 5) * 60 + (i >= 5 ? 30 : 0), cy - 70 - (i >= 5 ? 34 : 0), 30, t.ruby, i * 0.6);
  const body = g.createLinearGradient(0, cy - 60, 0, cy + 70);
  metal.forEach((col, i) => body.addColorStop(i / 2, col));
  g.fillStyle = body;
  g.strokeStyle = metal[2];
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(cx - 190, cy - 60);
  g.lineTo(cx + 190, cy - 60);
  g.lineTo(cx + 150, cy + 70);
  g.lineTo(cx - 150, cy + 70);
  g.closePath();
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 4;
  for (const y of [cy - 30, cy + 20]) {
    g.beginPath();
    g.moveTo(cx - 170, y);
    g.lineTo(cx + 170, y);
    g.stroke();
  }
  g.fillStyle = '#16120f';
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.arc(cx + sx * 100, cy + 84, 28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = metal[1];
    g.beginPath();
    g.arc(cx + sx * 100, cy + 84, 10, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#16120f';
  }
}

/** three miners seen from behind, helmet lamps lighting the rock face */
function miners(g: CanvasRenderingContext2D, cx: number, cy: number) {
  for (let i = -1; i <= 1; i++) {
    const x = cx + i * 150;
    const beam = g.createRadialGradient(x, cy - 120, 4, x, cy - 160, 160);
    beam.addColorStop(0, 'rgba(255,240,190,0.55)');
    beam.addColorStop(1, 'rgba(255,240,190,0)');
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(x, cy - 100);
    g.lineTo(x - 90, cy - 300);
    g.lineTo(x + 90, cy - 300);
    g.closePath();
    g.fill();
    g.fillStyle = '#1e1410';
    g.beginPath();
    g.ellipse(x, cy + 60, 62, 100, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(x, cy - 60, 40, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c89018';
    g.beginPath();
    g.ellipse(x, cy - 80, 50, 30, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#fff6c0';
    g.beginPath();
    g.arc(x, cy - 104, 10, 0, Math.PI * 2);
    g.fill();
  }
}

function crown(g: CanvasRenderingContext2D, cx: number, cy: number, t: RubyTheme) {
  const gold = g.createLinearGradient(0, cy - 120, 0, cy + 80);
  gold.addColorStop(0, '#fff4c4');
  gold.addColorStop(0.5, '#e0a82e');
  gold.addColorStop(1, '#7a4a00');
  g.fillStyle = gold;
  g.strokeStyle = '#5a3400';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(cx - 200, cy + 80);
  g.lineTo(cx - 220, cy - 60);
  g.lineTo(cx - 110, cy + 10);
  g.lineTo(cx, cy - 130);
  g.lineTo(cx + 110, cy + 10);
  g.lineTo(cx + 220, cy - 60);
  g.lineTo(cx + 200, cy + 80);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillRect(cx - 200, cy + 60, 400, 36);
  for (const [dx, dy, r] of [[0, -130, 34], [-220, -60, 22], [220, -60, 22], [0, 30, 40], [-110, 50, 22], [110, 50, 22]] as const) gem(g, cx + dx, cy + dy, r, t.ruby, 0);
}

function cluster(g: CanvasRenderingContext2D, cx: number, cy: number) {
  RAINBOW.forEach((h, i) => {
    const a = -Math.PI / 2 + (i - 2.5) * 0.32;
    const len = 150 + 40 * Math.sin(i * 1.9);
    g.save();
    g.translate(cx, cy + 90);
    g.rotate(a + Math.PI / 2);
    const gr = g.createLinearGradient(-30, 0, 30, 0);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.4, h);
    gr.addColorStop(1, '#202020');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-28, 0);
    g.lineTo(-28, -len);
    g.lineTo(0, -len - 44);
    g.lineTo(28, -len);
    g.lineTo(28, 0);
    g.closePath();
    g.fill();
    g.restore();
  });
}

/** draw the picture for an end screen id */
export function drawEndArt(g: CanvasRenderingContext2D, id: string, t: RubyTheme) {
  if (treasure(g,id)) return;
  const cx = END_ART_W / 2;
  const cy = END_ART_H / 2 + 20;
  if (id === 'odd') rawStone(g, cx, cy, 150, ['#cfe6ff', '#2f7fe0', '#0b2e66']);
  else if (id === 'even') rawStone(g, cx, cy, 150, ['#d6ffd0', '#2fbf4a', '#0b5a1c']);
  else if (id === 'high') rawStone(g, cx, cy, 150, ['#f0d6ff', '#9b3fe0', '#3e0b66']);
  else if (id === 'ge2') cart(g, cx, cy + 20, ['#ffffff', '#aeb4c0', '#4a505c'], t);
  else if (id === 'ge4') cart(g, cx, cy + 20, ['#fff4c4', '#e0a82e', '#7a4a00'], t);
  else if (id === 'ge5') cluster(g, cx, cy);
  else if (id === 'six') crown(g, cx, cy + 20, t);
  else miners(g, cx, cy + 40);
}

const crew = new Image();
const prizes = new Image();
export async function loadIllustrations() {
  crew.src = './lcd/crew.webp';
  prizes.src = './lcd/treasures.webp';
  await Promise.allSettled([crew.decode(), prizes.decode()]);
}

export function portrait(g: CanvasRenderingContext2D, index: number, w: number, h: number) {
  if (!crew.naturalWidth) return false;
  const x = crew.naturalWidth / 2, y = crew.naturalHeight / 2;
  g.drawImage(crew, index%2*x+4, Math.floor(index/2)*y+4, x-8, y-8, 0,0,w,h);
  g.strokeStyle='#ffde85';
  g.lineWidth=10;
  g.strokeRect(0,0,w,h);
  return true;
}

function treasure(g: CanvasRenderingContext2D, id: string) {
  if (id === 'default') return portrait(g,0,END_ART_W,END_ART_H);
  const i=['','odd','even','high','ge2','ge4','ge5','six'].indexOf(id);
  if (!prizes.naturalWidth || i<1) return false;
  const w=prizes.naturalWidth/4, h=prizes.naturalHeight/2;
  g.drawImage(prizes,i%4*w,Math.floor(i/4)*h,w,h,120,0,400,400);
  // Remove the black matte once per cached illustration, retaining fine sparkles.
  const pixels=g.getImageData(120,0,400,400);
  const d=pixels.data;
  for(let j=0;j<d.length;j+=4) d[j+3]=Math.min(255,Math.max(0,Math.max(d[j],d[j+1],d[j+2])-5)*15);
  g.putImageData(pixels,120,0);
  return true;
}
