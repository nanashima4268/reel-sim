// Standalone reel prints. Coordinates include space for the outside keyline.
const ink = '#251323';
const gold = '#ffca32';
const light = '#fff9d6';
const ruby = '#eb0739';
const garnet = '#89072f';

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 100" width="480" height="200"><g stroke-linejoin="round">${body}</g></svg>`;
const path = (d: string, fill: string, width = 0, stroke = ink) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const mount = (d: string, fill: string) =>
  path(d, ink, 18) + path(d, fill, 10, gold) + path(d, fill, 2);

const seven = svg(
  mount('M24 12H211L223 25L207 39Q150 63 139 88H66Q85 60 137 39H17Z', ruby)
  + path('M25 14H209L186 23H38L19 37Z', '#ff7881')
  + path('M19 37L38 23L53 30H168L140 38ZM186 23L220 25L206 38Q150 62 138 87L126 76Z', garnet)
  + path('M68 87Q91 59 141 39L168 30L102 76Z', '#ff5368')
  + path('M68 87L102 76H126L138 87Z', garnet)
  + path('M32 16H100L82 21H39L24 30ZM177 26L159 44L133 55Z', light)
);

// Each cut capital occupies a 20 by 30 box.
const cuts: Record<string, string> = {
  B: 'M0 0H15L20 5V12L17 15L20 18V25L15 30H0ZM7 6V12H13V6ZM7 18V24H13V18Z',
  A: 'M0 30L5 0H15L20 30H13L12 24H8L7 30ZM7.5 18H12.5L11 6H9Z',
  R: 'M0 0H15L20 5V15L16 19L21 30H13L9 20H7V30H0ZM7 6V14H13V6Z',
  E: 'M0 0H19V6H7V12H17V18H7V24H19V30H0Z',
  P: 'M0 0H15L20 5V16L15 21H7V30H0ZM7 6V15H13V6Z',
  L: 'M0 0H7V24H18V30H0Z',
  Y: 'M0 0H7L10 11L14 0H21L14 18V30H7V18Z',
};

function inscription(word: string, sx: number, sy: number) {
  const start = 2 - word.length * 12;
  return `<g fill-rule="evenodd" transform="translate(120 50) scale(${sx} ${sy}) skewX(-6)">
    ${[...word].map((c, i) => `<g transform="translate(${start + 24 * i} -15)">${path(cuts[c], light)}</g>`).join('')}
  </g>`;
}

const stud = (x: number) => `<g transform="translate(${x} 50)">
  ${path('M0 -17L11 0L0 17L-11 0Z', ruby, 3, gold)}
  ${path('M-9 0L0 -14V0Z', '#ffa1a4') + path('M0 14V0H9Z', garnet)}
</g>`;

const bar = svg(
  mount('M17 28L33 12H207L223 28V72L207 88H33L17 72Z', '#10101c')
  + path('M19 29L34 14H206L221 29V37L19 47Z', '#353746')
  + path('M34 85L51 79H189L206 85Z', '#535364')
  + stud(34) + stud(206) + inscription('BAR', 2, 1.7)
);

const replay = svg(
  path('M32 39L55 10H185L208 39V61L185 90H55L32 61Z', '#08268a', 4.5, '#101735')
  + path('M34 39L56 12H184L206 39L190 30H50Z', '#51dfff')
  + path('M34 61L56 88L70 72H170L184 88L206 61L190 70H50Z', '#1965e8')
  + path('M50 30L70 13H170L190 30Z M34 39L46 33V68L34 61ZM206 39L194 33V68L206 61Z', '#027af5')
  + path('M52 29L69 15H107L78 21ZM159 75H181L184 86Z', '#aeffff')
  + inscription('REPLAY', 1.01, 1.25)
);

const bell = svg(
  path('M107 26V18C107 7 133 7 133 18V26ZM105 74C105 95 135 95 135 74Z', '#e58a09', 4.5)
  + path('M55 68C85 54 65 20 120 20S155 54 185 68Z', gold, 4.5)
  + path('M133 24Q152 29 157 44L173 64H143Z', '#cb6306')
  + path('M78 58Q85 27 112 25Q98 34 94 56Z', light)
  + path('M53 65Q120 54 187 65L190 78Q120 71 50 78Z', gold, 4.5)
  + path('M55 67Q98 61 133 63L65 71Z', light)
  + path('M107 45L120 32L133 45L120 58Z', ruby, 3.5)
);

const melon = svg(
  path('M50 25L183 10L190 20C187 103 76 120 50 25Z', '#078341', 4.5)
  + path('M54 27L186 18C176 91 83 105 54 27Z', '#baf070')
  + path('M54 27L182 13C173 83 85 93 54 27Z', '#ff3546')
  + path('M54 27L182 13L156 24L79 33Z', '#ff9790')
  + path('M64 27L121 21L78 30Z', light)
  + path('M91 34C92 50 77 44 91 34ZM106 46C113 62 95 60 106 46ZM121 30C132 45 113 47 121 30ZM137 42C151 54 133 60 137 42ZM153 27C169 36 153 46 153 27Z', ink)
);

const fruit = (x: number, y: number) => `<g transform="translate(${x} ${y})">
  ${path('M0 -22C37 -36 46 16 12 26Q0 30 -14 25C-47 12 -34 -36 0 -22Z', ruby, 4.5)}
  ${path('M-28 7L-8 18L14 10L29 -4Q29 20 5 25L-11 23Z', garnet)}
  ${path('M-25 -5Q-21 -21 -7 -16L-16 -6Z', light)}
</g>`;

const cherries = svg(
  path('M80 48Q91 23 137 11L144 15Q127 26 158 45L153 51Q129 38 128 22Q98 32 89 51Z', '#b5d83d', 4)
  + path('M137 15Q167 1 189 26Q155 36 137 15Z', '#17a749', 4)
  + path('M146 16Q165 10 180 23Z', '#cafa50')
  + fruit(83, 62) + fruit(157, 59)
);

const stone = svg(
  path('M54 60L67 34L106 16L151 22L178 44L186 68L156 84H85Z', '#9ca0a4', 4, '#555960')
  + path('M68 35L106 18L149 24L121 43L88 51Z', '#c1c4c5')
  + path('M56 59L88 51L103 82H86ZM121 43L176 45L155 82H103Z', '#797e85')
  + path('M155 82L176 45L184 67Z', '#676c73')
);

export const RUBY_SYMBOLS: Record<string, string> = {
  '7': seven, BR: bar, RP: replay, BL: bell, SU: melon, CH: cherries, XX: stone,
};
