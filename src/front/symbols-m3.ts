// Separate flat inks for the 78 mm reel strip. All lettering is cut as paths.
const ink = '#210f26';
const paper = '#fff9df';
const gold = '#ffc329';
const red = '#ef251a';
const crimson = '#a40929';
const green = '#0c954d';

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 209 100" width="418" height="200"><g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const path = (d: string, fill: string, width = 0, stroke = ink) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;

// The muzzle turns towards the descending stroke of the seven.
const mask =
  path('M126 49Q120 31 124 13Q138 18 149 30Q160 26 170 28Q184 15 201 12Q200 35 192 48Q193 68 165 81Q152 90 141 85Q134 82 130 69Z', paper, 5)
  + path('M128 20Q138 25 142 33L130 40ZM194 20Q193 33 187 40L176 32Z', red)
  + path('M149 60C151 45 169 51 182 37Q177 52 163 54Q154 55 149 60ZM129 45Q140 48 139 61Q130 56 129 45Z', ink)
  + path('M145 54Q145 46 140 41L147 44Q146 37 157 32L152 43L160 39Z', red)
  + path('M156 65C165 56 178 62 187 49C184 64 170 60 156 65ZM157 70Q166 65 179 64Q174 70 157 70ZM132 59L139 66L133 64Z', red)
  + path('M135 72Q137 68 146 71L142 76Q147 80 161 73Q155 81 141 79Z', ink);

const seven = svg(
  path('M16 12Q43 17 79 14L158 12L152 39Q113 57 97 87H40Q54 61 94 39Q54 36 29 47L8 55Z', red, 5)
  + path('M12 50L34 34Q58 26 111 34L95 37Q50 33 12 50ZM53 84Q89 77 130 31L150 27L149 38Q112 55 96 85Z', crimson)
  + path('M15 38L20 17Q51 22 117 17Q94 24 39 24ZM46 84Q59 62 103 38Q69 62 62 79Z', gold)
  + path('M19 30L22 18Q38 21 64 21L29 23Z', paper)
  + mask
);

// Hand-cut 狐 and 宵. Leave open counters between the short horizontal strokes.
const kitsune =
  path('M44 27Q57 29 62 44Q68 68 59 78L48 68L56 69Q61 43 44 27Z', paper)
  + path('M42 45Q55 37 60 21L69 26Q58 43 42 45ZM42 65Q50 57 55 43L61 51Q52 64 42 65Z', paper)
  + path('M69 31Q83 29 95 21L102 28L76 35Q76 65 62 76Q70 60 69 31Z', paper)
  + path('M79 35L86 34L83 66L91 63L90 69L77 76L74 69L77 65ZM87 58L95 68L90 75Z', paper)
  + path('M91 33Q97 56 108 68L101 76Q92 65 89 34Z', paper);
const yoi =
  path('M127 21L137 22L138 30L132 30ZM108 26L114 30L111 42L104 39Z', paper)
  + path('M110 30L154 27L158 25L165 32L154 42L154 34L111 36Z', paper)
  + path('M114 38L126 43L122 49ZM129 37L138 36L136 51L129 52ZM147 36L154 41L140 48Z', paper)
  + path('M114 48L123 51L121 75L114 79ZM120 50L148 48L152 46L158 51L155 74L150 80L140 72H147L149 54L120 55Z', paper)
  + path('M119 59L151 57L150 61L119 63ZM120 67L150 65L150 69L119 71Z', paper);

const cloud =
  path('M14 43Q19 29 33 33C45 37 40 52 30 49Q25 47 29 42Q32 47 35 43C37 36 24 35 23 46L15 48Z', gold)
  + path('M14 54L42 52Q35 58 24 59L39 62L14 66Z', gold);
const plaque = 'M21 16H188Q188 27 198 27V73Q188 73 188 84H21Q21 73 11 73V27Q21 27 21 16Z';
const bar = svg(
  path(plaque, ink, 9) + path(plaque, gold)
  + path('M24 20H185Q185 30 195 30V70Q185 70 185 80H24Q24 70 14 70V30Q24 30 24 20Z', ink)
  + path('M23 17H64L32 20L20 25ZM186 83H145L177 80L189 75Z', paper)
  + cloud + `<g transform="rotate(180 104.5 50)">${cloud}</g>`
  + `<g transform="translate(0 2) scale(1 .96)">${kitsune}${yoi}</g>`
);

const bell = svg(
  path('M103 26C77 1 58 31 91 34L115 33C151 30 131 1 106 25Z', red, 5)
  + path('M82 24Q85 19 94 25ZM117 25Q123 19 127 23Z', ink)
  + path('M58 57C58 17 151 17 151 57C151 93 58 93 58 57Z', gold, 5)
  + path('M64 61Q122 92 142 42Q164 74 111 80Q76 82 64 61Z', '#ed8109')
  + path('M94 27Q99 13 111 20L116 29L99 35Z', red, 4)
  + path('M71 46Q78 36 95 35L84 44ZM101 24Q105 20 110 24L101 27Z', paper)
  + path('M53 46Q105 55 156 46L156 54Q104 65 53 54Z', gold, 4)
  + path('M56 48Q85 53 118 51Q85 56 56 51Z', paper)
  + path('M89 68Q105 75 120 68C119 59 134 59 132 68Q130 75 122 72Q105 80 86 72C75 75 73 62 82 62Q89 61 89 68Z', ink)
);

const blue = '#115ee1';
const ice = '#71f5ff';
const replay = svg(
  path('M57 55C58 42 73 38 70 25Q77 28 77 35C95 19 115 35 133 18Q134 28 129 32Q144 29 152 21Q151 36 141 44Q148 42 152 38C155 63 134 80 102 80Q57 80 57 55Z', blue, 5)
  + path('M82 73C56 68 57 50 73 39C62 58 75 61 71 49Q80 54 73 62Q71 68 82 73ZM124 70C147 55 125 53 146 35Q138 51 148 44Q147 62 124 70ZM105 30Q118 30 127 25Q124 31 105 30Z', ice)
  + '<g transform="translate(10 3) scale(.9 .94)">'
  + path('M76 35L126 33L129 38L106 39V44L118 43L121 41L126 45L124 70L119 74L111 68H117L118 49L106 50V61L132 60V65L73 67V62L99 61V50L89 51L88 73L81 71L82 44L90 45L99 44V39L78 40Z', paper)
  + path('M87 54L121 52V57L87 59Z', paper)
  + '</g>'
);

const melon = svg(
  path('M51 33L148 16L158 26C156 96 70 105 51 33Z', green, 5)
  + path('M54 35L148 19C144 79 77 86 54 35Z', '#c6ed73')
  + path('M54 35L147 19C140 68 81 79 54 35Z', red)
  + path('M59 36L134 23L70 41Z', paper)
  + path('M79 42C91 42 86 57 79 42ZM96 36C106 49 90 50 96 36ZM112 46C119 58 101 61 112 46ZM127 31C134 49 114 44 127 31Z', ink)
  + path('M78 64L89 70L91 76ZM103 72L110 72L105 81ZM126 68L135 62L133 70ZM146 48L154 37L153 46Z', ink)
);

const fruit = (x: number, y: number) => `<g transform="translate(${x} ${y})">
  ${path('M0 -18C34 -28 32 22 1 22C-31 22 -33 -26 0 -18Z', red, 5)}
  ${path('M-18 8Q8 25 20 -7Q24 13 5 19Q-10 21 -18 8Z', crimson)}
  ${path('M-16 2Q-16 -13 -3 -12Q-7 -4 -16 2Z', paper)}
</g>`;
const cherries = svg(
  path('M75 49Q86 26 118 15L125 19Q118 30 133 43L129 50Q114 39 114 25Q94 32 82 52Z', green, 4)
  + path('M113 19Q134 5 153 28Q131 36 113 19Z', green, 4)
  + path('M120 19Q130 16 145 26Z', paper)
  + fruit(130, 57) + fruit(79, 62)
);

const leaf = svg(
  path('M47 83Q67 75 76 61L65 63Q76 33 101 29L96 36Q122 17 162 17Q146 26 141 46L136 41Q128 64 106 69L108 62Q94 74 70 69M71 68Q95 46 136 30M93 51L89 39M111 41L108 33M87 56L104 55M110 42L127 46', 'none', 3, '#b9b3a8')
);

export const M3_SYMBOLS: Record<string, string> = {
  '7': seven, BR: bar, BL: bell, RP: replay, SU: melon, CH: cherries, XX: leaf,
};
