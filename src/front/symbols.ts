/** Original print separations for a 200 × 100 cell. Text is outlined so that
 * isolated SVG images never depend on external font loading. */
const colors = {
  gold: ['#844006','#fff082','#fffdd8','#ffb500','#9b4200','#ffe35e'],
  red: ['#ffb474','#ff373f','#f60032','#990020','#510938'],
  blue: ['#6efaff','#097bff','#1139a7','#131366'],
  green: ['#daff62','#48da52','#07803e','#034332'],
  plum: ['#ffc8fa','#cd65ff','#7921c1','#350b65'],
  ink: ['#434764','#161628','#080613','#2e2137'],
};
const defs = Object.entries(colors).map(([id, stops]) =>
  `<linearGradient id="${id}" x2="${id === 'gold' ? 1 : 0.35}" y2="${id === 'gold' ? 0.2 : 1}">${stops.map((s,i) =>
    `<stop offset="${i/(stops.length-1)}" stop-color="${s}"/>`).join('')}</linearGradient>`).join('');
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="400" height="200">
  <defs>${defs}</defs><g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const ink = '#200d2a';
const path = (d: string, fill: string, width = 0, stroke = ink) =>
  `<path d="${d}" fill="${fill in colors ? 'url(#'+fill+')' : fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const foil = (d: string, color: string) => path(d, ink, 10) + path(d, 'gold', 6, 'url(#gold)') + path(d, color, 2);
const shine = (x: number, y: number, s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" fill="white" d="M0 -13Q1 -1 11 0Q1 1 0 13Q-1 1 -11 0Q-1 -1 0 -13"/>`;

// Hand-lettered condensed capitals on the BAR and replay plates.
const letters: Record<string,string> = {
  B:'M0 0H15L19 4V12L16 15L19 18V26L15 30H0ZM6 5V12H13V5ZM6 18V25H13V18Z',
  A:'M0 30L5 0H16L21 30H14L13 24H8L7 30ZM9 18H12L10.5 6Z',
  R:'M0 0H15L19 4V15L15 19L20 30H13L8 19H6V30H0ZM6 6V13H13V6Z',
  E:'M0 0H18V6H6V12H16V18H6V24H18V30H0Z',
  P:'M0 0H15L19 4V16L15 20H6V30H0ZM6 6V14H13V6Z',
  L:'M0 0H7V24H18V30H0Z',
  Y:'M0 0H7L11 12L15 0H22L14 19V30H7V19Z',
};
function word(text: string, size: number, slant: number) {
  return `<g fill-rule="evenodd" fill="#fffbea" transform="translate(100 50) scale(${size}) skewX(${slant}) translate(${2 - text.length*12} -15)">
    ${[...text].map((c,i) => `<path transform="translate(${24*i})" d="${letters[c]}"/>`).join('')}</g>`;
}
function badges() {
  const wings = path('M9 19Q42 36 96 29L161 22L190 9Q178 37 150 41L175 40Q151 62 125 58L142 64L100 78L57 65L69 57Q37 57 24 39L49 42Q18 31 9 19Z', 'blue', 4)
    + path('M17 25L70 41L47 42ZM184 17L127 41L157 33ZM32 44L80 55L54 53ZM164 43L121 55L147 52Z','#d6ffff');
  const seven = 'M50 15Q78 5 103 13Q123 20 149 10L148 31Q118 56 112 89H73Q85 57 117 35Q79 26 53 44Z';
  return {
    '7': svg(wings
      + foil(seven,'red') + path('M56 21Q80 11 111 22L87 22L57 30ZM83 82Q94 59 124 37L97 69Z','#ffbca5')
      + shine(136,19) + shine(86,77,0.65)),
    BR: svg(foil('M16 48Q39 9 100 19Q166 10 184 48Q165 87 100 81Q35 88 16 48Z','ink')
      + path('M43 29L66 23H141L159 30H47ZM40 69H161L138 77H65Z','blue')
      + word('BAR',1.18,-12) + shine(35,46,0.6) + shine(165,50,0.6)),
    RP: svg(foil('M14 57Q18 24 56 23L169 17L184 43Q178 75 146 77L30 82Z','blue')
      + path('M41 27L162 23L148 31H44ZM40 72L135 67L159 71Z','#72faff')
      + word('REPLAY',0.93,-11)),
  };
}

function cherries() {
  const stem = path('M63 59Q74 14 126 9Q117 26 135 57','none',7,'#162222')
    + path('M63 59Q74 14 126 9Q117 26 135 57','none',3,'#c4ed45')
    + path('M119 11Q151 2 166 26Q139 37 119 11Z','green',3)
    + path('M125 12L160 24L135 14Z','#f0ff87');
  return svg(stem + [70,127].map((x,i) => `<g transform="translate(${x} ${64-i*6})">
    ${path('M0 -23C35 -39 43 7 17 25Q0 37 -22 21C-45 -1 -23 -37 0 -23Z','red',4)
      + path('M-21 6Q-26 -19 -4 -16Q-16 -10 -21 6Z','#fffad4')
      + path('M-10 21Q10 27 24 6Q12 30 -10 21Z','#ff5b63')}
    ${shine(-13,-10,0.75)}</g>`).join(''));
}
function bell() {
  return svg(path('M89 18Q100 -7 111 18L105 29H95Z','gold',4)
    + path('M86 76Q97 111 115 76Z','gold',4)
    + path('M45 75C75 52 52 20 100 15C148 20 125 52 155 75Z','gold',4)
    + path('M70 59Q73 24 99 22Q84 32 81 57Z','#fffdd5')
    + path('M65 54Q100 45 135 54L139 63Q100 56 61 63Z','blue',2)
    + foil('M83 51L96 50L107 39L105 49L118 51L100 60Z','blue')
    + path('M46 69Q100 61 154 69L160 82Q100 75 40 82Z','gold',4) + shine(78,32));
}
const melon = svg(path('M29 32L162 11Q175 75 107 86Q46 94 29 32Z','green',4)
  + path('M36 34L157 16Q155 67 105 72Q58 79 36 34Z','red',5,'#edffa6')
  + [61,81,101,121,141].map((x,i)=>`<ellipse cx="${x}" cy="${[41,53,42,45,29][i]}" rx="3" ry="6" fill="#270721" transform="rotate(${(i-2)*18} ${x} 40)"/>`).join('') + shine(52,32,0.7));

export const SYMBOL_SVG: Record<string, string> = {
  ...badges(), BL: bell(), SU: melon, CH: cherries(),
  PL: svg(path('M97 25Q125 -10 150 16Q134 31 97 25Z','green',3)
    + path('M98 27L89 9','none',6,'#57351a')
    + path('M98 24C134 11 162 53 128 81C96 109 43 76 58 41Q66 18 98 24Z','plum',4)
    + path('M98 26Q80 39 101 88Q88 48 104 27Z','#4a0660')
    + path('M66 54Q63 32 86 30Q74 37 66 54Z','#fff8ff') + shine(77,37)),
};
/** #2's blank: a quiet lump of grey rock, so that it never competes with a paying symbol */
const rock = svg(path('M43 63L55 35L86 20L121 24L151 43L158 66L135 81L74 83Z','#8d93a0',4,'#4b505d')
  + path('M55 35L86 20L92 45L70 58ZM121 24L151 43L124 52Z','#b9bec8') + path('M70 58L92 45L124 52L112 78L74 83Z','#767c8a')
  + path('M92 45L99 25M112 78L124 52L158 66M70 58L43 63','none',2.5,'#555b69'));
/** machine #3 borrows the blank until it has its own artwork */
export const BLANK = rock;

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
export async function drawTape(strip: string[], symbols: Record<string, string> = SYMBOL_SVG, cellW = 360, cellH = 180): Promise<HTMLCanvasElement> {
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
