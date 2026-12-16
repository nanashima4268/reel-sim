/** Hand-drawn reel artwork for Lucky Swallow's 78 mm × 31.7 mm cell. */
const ink = '#21172f';
const cream = '#fff3cf';

const inks = {
  gold: ['#fff0a0', '#ffc935', '#e98a12'],
  red: ['#ff5156', '#ee153b', '#b30932'],
  melon: ['#ff6b55', '#f33248', '#cc113b'],
  blue: ['#45ddff', '#127ae2', '#2344b4'],
  green: ['#a6e838', '#32b956', '#087857'],
  purple: ['#c172ff', '#8e36d4', '#561993'],
  charcoal: ['#433452', '#292139', '#17172b'],
};

function svg(body: string, gradients: (keyof typeof inks)[], extraDefs = '') {
  const defs = gradients.map((id) => {
    const [light, mid, dark] = inks[id];
    return `<linearGradient id="${id}" x1="0" y1="0" x2=".3" y2="1">
      <stop stop-color="${light}"/><stop offset=".51" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/>
    </linearGradient>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 246 100" width="492" height="200">
    <defs>${defs}${extraDefs}</defs>
    <g stroke-linejoin="round" stroke-linecap="round">${body}</g>
  </svg>`;
}

function path(d: string, fill: string, width = 0, stroke = ink) {
  const color = Object.hasOwn(inks, fill) ? `url(#${fill})` : fill;
  const outline = width ? ` stroke="${stroke}" stroke-width="${width}"` : '';
  return `<path d="${d}" fill="${color}"${outline}/>`;
}

// Cut the blue feathers from the same profile as the red seven.
function seven() {
  const silhouette = 'M11 14Q31 17 57 9Q72 6 95 6H222Q233 6 235 16L233 29Q231 37 220 44L180 69Q160 82 148 94H78Q89 79 112 64L168 32H59Q37 32 14 42L30 26Z';
  const face = 'M17 16Q36 18 59 12Q73 9 95 9H222Q230 9 232 16L230 28Q228 35 218 41L178 67Q158 80 147 91H84Q96 78 114 67L179 30H59Q40 30 20 37L34 25Z';

  return svg(
    path(silhouette, ink, 6)
    + path(face, 'red')
    + `<g clip-path="url(#seven-face)">${
      path('M6 8H100Q79 13 62 25Q49 34 26 47H6Z', 'blue')
      + path('M24 19Q50 20 79 14Q55 24 34 24Z', '#c4f5ff')
    }</g>`
    + path(face, 'none', 2.6, '#ffcd56')
    + path('M99 12H220Q226 12 227 17M181 34L117 71Q101 80 94 87', 'none', 1.7, '#fff6e5')
    + path('M102 17H208L188 23H86Z', '#ff8581'),
    ['red', 'blue'],
    `<clipPath id="seven-face">${path(face, '#fff')}</clipPath>`,
  );
}

// Hand-lettered capitals, shared with the original marks.
const letters: Record<string, string> = {
  B: 'M0 0H15L19 4V12L16 15L19 18V26L15 30H0ZM6 5V12H13V5ZM6 18V25H13V18Z',
  A: 'M0 30L5 0H16L21 30H14L13 24H8L7 30ZM9 18H12L10.5 6Z',
  R: 'M0 0H15L19 4V15L15 19L20 30H13L8 19H6V30H0ZM6 6V13H13V6Z',
  E: 'M0 0H18V6H6V12H16V18H6V24H18V30H0Z',
  P: 'M0 0H15L19 4V16L15 20H6V30H0ZM6 6V14H13V6Z',
  L: 'M0 0H7V24H18V30H0Z',
  Y: 'M0 0H7L11 12L15 0H22L14 19V30H7V19Z',
};

function word(text: string, centerX: number, widthScale: number, heightScale: number, slant: number) {
  const glyphs = [...text].map((letter, i) =>
    `<path transform="translate(${24 * i})" d="${letters[letter]}"/>`).join('');
  return `<g fill-rule="evenodd" fill="${cream}"
    transform="translate(${centerX} 50) scale(${widthScale} ${heightScale}) skewX(${slant}) translate(${2 - text.length * 12} -15)">${glyphs}</g>`;
}

function bar() {
  const plate = 'M18 56L34 25Q41 14 57 14H208Q222 14 228 33L212 70Q205 86 185 86H42Q23 86 18 56Z';
  return svg(
    path(plate, 'charcoal', 6)
    + path(plate, 'none', 2.8, '#f5ba49')
    + path('M40 30Q47 18 60 18H197L180 22H63Q50 22 40 30Z', '#fff2ad')
    + path('M28 59Q43 55 54 45L49 56L58 56Q47 64 31 68Z', 'blue')
    + word('BAR', 126, 1.81, 1.62, -11),
    ['charcoal', 'blue'],
  );
}

function replay() {
  const plate = 'M33 53L54 26Q61 17 77 17H199Q211 17 213 29L209 47L188 74Q181 83 166 83H44Q34 83 33 71Z';
  return svg(
    path(plate, 'blue', 5)
    + path('M62 32Q69 22 81 22H196L181 27H81Q70 27 62 32Z', '#b7f5ff')
    + path('M49 74H183Q176 79 165 79H47Z', '#1946ac')
    + word('REPLAY', 123, 1.04, 1.09, -12),
    ['blue'],
  );
}

function bell() {
  return svg(
    path('M104 22C100 14 104 11 112 11C121 11 125 15 124 21Z', 'gold', 4.5)
    + path('M101 72C101 84 111 90 124 90Q139 88 144 72Z', 'gold', 5)
    + path('M51 69Q68 65 77 44Q90 18 115 19Q145 17 161 41Q174 60 193 64L196 70Q159 82 122 79Q77 81 51 74Z', 'gold', 5)
    + path('M54 70Q112 77 193 67L195 70Q160 82 122 79Q77 81 53 74Z', '#a75620')
    + path('M69 65Q89 59 103 32Q114 22 128 25Q110 17 94 30Q86 41 79 54Z', '#fff8cb')
    + path('M87 61Q117 53 148 53L156 59Q125 60 84 67Z', 'blue', 2.2),
    ['gold', 'blue'],
  );
}

function watermelon() {
  const rind = 'M51 24L187 11Q192 11 194 18Q198 43 177 65Q158 87 128 89Q77 94 51 24Z';
  return svg(
    path(rind, 'green', 5)
    + path('M56 26L186 15Q187 40 169 58Q151 77 125 79Q84 84 56 26Z', '#dcf48f')
    + path('M58 26L183 15Q183 39 166 56Q149 74 123 75Q86 78 58 26Z', 'melon')
    + path('M63 27L171 17Q119 32 78 32Z', '#ffad97')
    + path('M83 38Q92 40 94 47Q89 53 83 38ZM108 48Q116 53 116 61Q109 68 108 48ZM132 44Q139 48 135 57Q128 62 132 44ZM157 31Q165 36 159 44Q151 46 157 31Z', ink),
    ['green', 'melon'],
  );
}

function cherries() {
  const stem = 'M84 48Q106 21 145 15Q133 30 156 45';
  return svg(
    path(stem, 'none', 6)
    + path(stem, 'none', 2.5, '#8ad445')
    + path('M139 15Q160 5 185 17Q168 34 139 15Z', 'green', 4)
    + path('M148 15Q169 11 178 17L162 16Z', '#d7f588')
    + path('M151 41C169 31 185 38 192 49C204 69 183 83 162 83C142 82 128 70 131 57Q134 42 151 41Z', 'red', 5)
    + path('M83 48C98 38 119 43 124 59C132 78 113 90 88 90C62 90 48 78 51 65C54 51 68 44 83 48Z', 'red', 5)
    + path('M61 66Q65 54 83 55Q74 65 61 66ZM143 56Q150 44 166 46Q157 55 143 56Z', '#ffc8b0'),
    ['red', 'green'],
  );
}

function plum() {
  return svg(
    path('M143 31Q151 21 151 13', 'none', 5)
    + path('M150 23Q171 7 195 15Q180 32 150 23Z', 'green', 4)
    + path('M159 21Q178 13 187 16L176 19Z', '#d7f588')
    + path('M142 28C163 20 184 26 188 44C195 67 163 87 120 90C85 93 55 82 51 65C46 45 75 31 101 29Q125 27 142 28Z', 'purple', 5)
    + path('M146 31Q128 45 135 57Q142 71 114 86Q149 75 141 56Q136 44 146 31Z', '#6825a6')
    + path('M61 60Q79 37 117 35Q85 45 78 54Z', '#f8d5ff'),
    ['purple', 'green'],
  );
}

export const M1_SYMBOLS: Record<string, string> = {
  '7': seven(),
  BR: bar(),
  RP: replay(),
  BL: bell(),
  SU: watermelon(),
  CH: cherries(),
  PL: plum(),
};
