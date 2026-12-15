/**
 * Checks how a published (or locally served) build is delivered: what browsers may keep, and what a
 * missing file answers (docs/research/pwa.md). Prints one line per check.
 *   node tools/delivery-check.ts [url]      default: the local `npx wrangler dev`, http://localhost:8787
 */
export {}; // top-level await needs a module

const base = new URL(process.argv[2] ?? 'http://localhost:8787');
let failed = 0;
const check = (name: string, ok: boolean, got = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${got}`}`);
};
const get = async (path: string) => {
  const r = await fetch(new URL(path, base));
  return { status: r.status, type: r.headers.get('content-type') ?? '', cache: r.headers.get('cache-control') ?? '', text: await r.text() };
};
const show = (r: Awaited<ReturnType<typeof get>>) => `${r.status} ${r.type} "${r.cache}"`;
const rechecked = (cache: string) => /max-age=0/.test(cache) && !/immutable/.test(cache);

const home = await get('/');
check('/ is the page, checked for changes every time', home.status === 200 && home.text.includes('id="view"') && rechecked(home.cache), show(home));
const query = await get('/?m=m2&seed=1');
check('parameters do not change the page', query.status === 200 && query.text === home.text, show(query));

// every hashed file that the page reaches, through the scripts too
const seen = new Set([...home.text.matchAll(/assets\/[\w.-]+\.(?:js|css)/g)].map((m) => m[0]));
check('the page names hashed files', seen.size > 0);
for (const f of seen) {
  const r = await get(`/${f}`);
  const type = f.endsWith('.css') ? 'text/css' : 'javascript';
  check(`/${f} is kept for a year`, r.status === 200 && r.type.includes(type) && r.cache.includes('max-age=31536000') && r.cache.includes('immutable'), show(r));
  if (f.endsWith('.js')) for (const m of r.text.matchAll(/["'`](?:\.\/|assets\/)([\w-]+-[\w-]{8}\.(?:js|css))["'`]/g)) seen.add(`assets/${m[1]}`);
}
for (const f of ['/sounds/mech-lever.mp3', '/type/bizudpgothic.woff2', '/panels/flight.webp', '/favicon.svg']) {
  const r = await get(f);
  check(`${f} is checked for changes every time`, r.status === 200 && !r.type.includes('html') && rechecked(r.cache), show(r));
}
for (const f of ['/assets/gone-00000000.js', '/no-such-page', '/_headers']) {
  const r = await get(f);
  check(`${f} is a 404 that is not kept`, r.status === 404 && (r.cache === '' || rechecked(r.cache)), show(r));
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
