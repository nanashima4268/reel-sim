/** Original symbol artwork as SVG (viewBox 200 x 100 = one symbol cell on the reel tape). */
const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="400" height="200">${body}</svg>`;

export const SYMBOL_SVG: Record<string, string> = {
  '7': svg(`
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff4a4a"/><stop offset="1" stop-color="#b0001c"/></linearGradient></defs>
    <path d="M70 14 H132 L132 27 C116 44 106 64 101 88 H80 C85 64 96 44 111 30 H70 Z" fill="none" stroke="#e8aa36" stroke-width="11" stroke-linejoin="round"/>
    <path d="M70 14 H132 L132 27 C116 44 106 64 101 88 H80 C85 64 96 44 111 30 H70 Z" fill="url(#g)" stroke="#3a0008" stroke-width="5" stroke-linejoin="round"/>
    <path d="M88 80 Q95 53 119 32" fill="none" stroke="#ff9573" stroke-width="4"/>
    <path d="M76 19 H126" stroke="#ffd0d0" stroke-width="3" stroke-linecap="round" opacity=".8"/>`),
  BR: svg(`
    <rect x="48" y="30" width="104" height="40" rx="6" fill="#151515" stroke="#000" stroke-width="3"/>
    <rect x="52" y="34" width="96" height="6" rx="3" fill="#555"/>
    <text x="100" y="63" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="28" fill="#fff" text-anchor="middle" letter-spacing="4">BAR</text>`),
  PL: svg(`
    <defs><radialGradient id="p" cx=".38" cy=".35" r=".7"><stop offset="0" stop-color="#c48ee6"/><stop offset=".55" stop-color="#6a2c91"/><stop offset="1" stop-color="#3a0f57"/></radialGradient></defs>
    <path d="M100 20 C104 12 112 8 122 10 C116 16 110 18 104 22 Z" fill="#3f8f2a"/>
    <path d="M100 24 L101 18" stroke="#5a3a1a" stroke-width="3"/>
    <ellipse cx="100" cy="56" rx="30" ry="33" fill="url(#p)" stroke="#2a0840" stroke-width="3"/>
    <path d="M100 26 C94 40 94 70 100 88" stroke="#4a1a6a" stroke-width="2" fill="none" opacity=".7"/>
    <ellipse cx="88" cy="44" rx="7" ry="10" fill="#fff" opacity=".35"/>`),
  CH: svg(`
    <defs><radialGradient id="ch" cx=".35" cy=".25" r=".8">
      <stop stop-color="#ff9995"/><stop offset=".28" stop-color="#ff2232"/>
      <stop offset=".8" stop-color="#ad001b"/><stop offset="1" stop-color="#52001d"/>
    </radialGradient></defs>
    <path d="M86 62 C90 40 100 24 116 14" stroke="#2f6b1f" stroke-width="4" fill="none"/>
    <path d="M116 62 C114 42 116 26 116 14" stroke="#2f6b1f" stroke-width="4" fill="none"/>
    <path d="M116 14 C126 10 136 14 140 22 C130 24 122 22 116 14 Z" fill="#46a034"/>
    <circle cx="84" cy="70" r="19" fill="url(#ch)" stroke="#5a0010" stroke-width="3"/>
    <circle cx="118" cy="70" r="19" fill="url(#ch)" stroke="#5a0010" stroke-width="3"/>
    <circle cx="78" cy="63" r="5" fill="#fff" opacity=".55"/><circle cx="112" cy="63" r="5" fill="#fff" opacity=".55"/>`),
  SU: svg(`
    <defs><clipPath id="c"><circle cx="100" cy="52" r="36"/></clipPath></defs>
    <circle cx="100" cy="52" r="36" fill="#2f9a3a" stroke="#0e4a18" stroke-width="3"/>
    <g clip-path="url(#c)" stroke="#0f5a1c" stroke-width="7" fill="none">
      <path d="M76 14 C66 40 66 64 76 92"/><path d="M100 14 C92 40 92 64 100 92"/><path d="M124 14 C134 40 134 64 124 92"/>
    </g>
    <ellipse cx="86" cy="38" rx="9" ry="6" fill="#fff" opacity=".3"/>`),
  BL: svg(`
    <defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c78a00"/><stop offset=".4" stop-color="#ffe066"/><stop offset="1" stop-color="#b37400"/></linearGradient></defs>
    <rect x="96" y="12" width="8" height="10" rx="3" fill="#8a5a00"/>
    <path d="M100 20 C80 20 74 36 72 56 C70 70 64 76 58 80 H142 C136 76 130 70 128 56 C126 36 120 20 100 20 Z" fill="url(#b)" stroke="#6b4300" stroke-width="3"/>
    <path d="M78 55 Q82 30 99 26" fill="none" stroke="#fffad9" stroke-width="5" stroke-linecap="round"/>
    <circle cx="100" cy="86" r="7" fill="#8a5a00"/>
    <rect x="56" y="72" width="88" height="10" rx="5" fill="url(#b)" stroke="#6b4300" stroke-width="3"/>
    <path d="M71 64 H129" stroke="#ab5d07" stroke-width="3"/>`),
  RP: svg(`
    <defs><linearGradient id="rp" x2="0" y2="1"><stop stop-color="#56c9ff"/><stop offset=".5" stop-color="#065dbb"/><stop offset=".55" stop-color="#073a91"/><stop offset="1" stop-color="#148bea"/></linearGradient></defs>
    <rect x="37" y="23" width="126" height="54" rx="27" fill="#f3bd56" stroke="#57380b" stroke-width="2"/>
    <rect x="40" y="26" width="120" height="48" rx="24" fill="url(#rp)" stroke="#0b2e66" stroke-width="3"/>
    <text x="100" y="58" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="20" fill="#fff" text-anchor="middle" letter-spacing="1">REPLAY</text>`),
};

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
