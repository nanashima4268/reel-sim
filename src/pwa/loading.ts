/**
 * What the page fetches before a machine can be played, for vite.config.ts: index.html asks for it at once, together with
 * the scripts, instead of each script asking for it when it gets that far, and shows how much has arrived
 * (docs/specs/loading.md). tools/load-check.ts tells when a file is missing here or is not needed any more.
 */
import { FIRST, PHOTO } from '../front/pachi/photo-place.ts';
import { MACHINES, PACHI_MACHINES, shortName } from '../machines/registry.ts';

/** [address, how it is used, whether it is fetched as the scripts fetch it (CORS), bytes] */
export type Need = [url: string, as: 'font' | 'image' | 'fetch' | 'script', cors: 0 | 1, bytes: number];

const fonts = (...names: string[]) => names.map((n) => [`${n}.woff2`, 'font', 1] as const);
/** drawn on canvases (0) or fetched by three's loader (1) */
const pictures = (cors: 0 | 1, ...names: string[]) => names.map((n) => [`${n}.webp`, 'image', cors] as const);
const ALL = fonts('type/bizudpgothic', 'type/barlowcondensed', 'fonts/lend-400', 'fonts/lend-700', 'fonts/ctr-gothic-bold', 'fonts/ctr-round-black');
/** the picture on the counter's LCD, read with fetch() */
const view = (n: 1 | 2 | 3) => [`panels/hall-view-${n}.webp`, 'fetch', 1] as const;
const M2 = [view(2), ...fonts('type/shipporiminchob1', 'type/reggaeone'), ...pictures(0, 'panels/ruby-lower', 'panels/ruby-sign', 'lcd/title-glyphs', 'lcd/crew', 'lcd/treasures'), ...pictures(1, 'lcd/mine-rock')];
const FILES: Record<string, readonly (readonly [string, Need[1], 0 | 1])[]> = {
  m1: [...ALL, view(1), ...fonts('type/delagothicone', 'type/shrikhand'), ...pictures(0, 'panels/swallow-lower', 'panels/swallow-reel', 'panels/swallow-sign')],
  m2: [...ALL, ...M2],
  m3: [
    ...ALL,
    view(3),
    ...fonts('type/delagothicone', 'type/yujiboku', 'type/pottaone'),
    ...pictures(0, 'panels/fox-lower', 'panels/fox-reel', 'panels/fox-bay'),
    ...pictures(1, 'panels/fox-mask'),
    ...pictures(1, ...['street', 'mask-white', 'mask-black', 'dancer-white', 'dancer-black', 'sky', 'torii', 'fair', 'path', 'wood-far', 'wood-near', 'wood-mid', 'bark', 'wood-parts', 'frame', 'floor', 'back'].map((n) => `lcd/fox-${n}`)),
  ],
  '2a': [...ALL, ...M2],
  '2b': [...ALL, ...M2],
};
const PACHI_FILES: Record<string, (typeof FILES)[string]> = { p1: [...fonts('type/bizudpgothic', 'type/barlowcondensed', 'fonts/lend-400', 'fonts/lend-700'), ...pictures(0, 'panels/aurora-ice'), ...pictures(1, ...['far', 'ice', 'parts', 'ship-0', 'ship-1', 'ship-2', 'ship-3'].map((n) => `lcd/aurora-${n}`)), ...FIRST.map((n) => [`${PHOTO}${n}`, 'fetch', 1] as const)] };
/** the loading screen in the machine's own look: its lower panel (among the files above), the part of it to keep in view, the colour the picture ends in below, the machine's bright colour (--highlight in src/ui/theme.css) and the face of its name */
const M2_LOOK = { art: 'panels/ruby-lower.webp', at: '86% 40%', ground: '#2a0708', bright: '#f2c14e', face: 'Shaft' };
const LOOKS: Record<string, typeof M2_LOOK> = {
  m1: { art: 'panels/swallow-lower.webp', at: '50% 0%', ground: '#021450', bright: '#ffd400', face: 'Flight' },
  m2: M2_LOOK,
  m3: { art: 'panels/fox-lower.webp', at: '84% 30%', ground: '#1c0a26', bright: '#ff8a4a', face: 'Matsuri' },
  '2a': M2_LOOK,
  '2b': M2_LOOK,
  p1: { art: 'panels/aurora-ice.webp', at: '50% 100%', ground: '#0a1a33', bright: '#ff9a3c', face: 'PanelUI' },
};
/** the tray of the machines that pay medals out: a script of its own, with the physics */
export const TRAY_SCRIPTS = /^assets\/(medals|rapier)-.*\.(js|wasm)$/;

/** the page's own scripts by the kind of machine, and the tray's files */
export interface Built {
  slot: [string, number][];
  pachi: [string, number][];
  tray: [string, number][];
}
/** the data index.html reads: `size` tells the bytes of a file of public/; without `built` (the development server) only the names */
export function needs(size: (file: string) => number, built?: Built) {
  const script = ([url, bytes]: [string, number]): Need => [url, 'script', 1, bytes];
  const of = (key: string, m: { name: string }, files: Need[]) => [key, { name: shortName(m), kind: Object.hasOwn(PACHI_MACHINES, key) ? 'pachi' : 'slot', look: LOOKS[key], files: built ? files : [] }] as const;
  return Object.fromEntries([
    ...Object.entries(MACHINES).map(([key, m]) =>
      of(key, m, [
        ...(built?.slot ?? []).map(script),
        ...FILES[key].map(([url, as, cors]): Need => [url, as, cors, size(url)]),
        ...(key === 'm1' || key === 'm3' ? (built?.tray ?? []).map(([url, bytes]): Need => [url, url.endsWith('.wasm') ? 'fetch' : 'script', 1, bytes]) : []),
      ]),
    ),
    ...Object.entries(PACHI_MACHINES).map(([key, m]) => of(key, m, [...(built?.pachi ?? []).map(script), ...PACHI_FILES[key].map(([url, as, cors]): Need => [url, as, cors, size(url)])])),
  ]);
}
