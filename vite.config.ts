import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { needs, TRAY_SCRIPTS } from './src/pwa/loading.ts';
import { machineVersions } from './src/pwa/versions.ts';

/**
 * Set to false when a broken service worker was published: the build then puts one at the same address
 * that removes itself and everything it kept (docs/specs/offline.md).
 */
const SERVICE_WORKER = process.env.SW_OFF !== '1'; // the variable is for tools/offline-check.ts

/**
 * Lets browsers keep the hashed files for a year (Cloudflare's `_headers`). Each file is named: a rule
 * for `/assets/*` would also cover the answer for a file that is missing while versions change over,
 * and browsers would keep that answer for a year (docs/research/pwa.md).
 */
function delivery(): Plugin {
  return {
    name: 'delivery',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).sort();
        if (files.length > 100) this.error(`${files.length} hashed files, but _headers holds 100 rules`);
        const source = files.map((f) => `/${f}\n  Cache-Control: public, max-age=31536000, immutable\n`).join('');
        this.emitFile({ type: 'asset', fileName: '_headers', source });
        this.emitFile({ type: 'asset', fileName: 'versions.json', source: JSON.stringify(machineVersions()) });
      },
    },
  };
}

/** Writes into index.html what each machine fetches before it can be played. The development server names the machines only. */
function loading(): Plugin {
  const fill = (html: string, data: object) => html.replace('__NEEDS__', () => JSON.stringify(data));
  return {
    name: 'loading',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, chunk }) {
        if (!bundle || !chunk) return fill(html, needs(() => 0));
        const size = (f: string) => {
          const part = bundle[f];
          return part.type === 'chunk' ? Buffer.byteLength(part.code) : Buffer.byteLength(part.source);
        };
        // the entry, one kind's page, and everything the two import: main.ts would ask for the page only when it runs
        const scripts = (page: string) => {
          const at = Object.values(bundle).find((c) => c.type === 'chunk' && c.facadeModuleId?.endsWith(page));
          if (!at) return this.error(`no script of its own for ${page}`);
          const all = new Set<string>();
          const add = (f: string) => {
            const part = bundle[f];
            if (all.has(f) || part?.type !== 'chunk') return;
            all.add(f);
            part.imports.forEach(add);
          };
          [chunk.fileName, at.fileName].forEach(add);
          return [...all].map((f): [string, number] => [f, size(f)]);
        };
        const tray = Object.keys(bundle).filter((f) => TRAY_SCRIPTS.test(f)).map((f): [string, number] => [f, size(f)]);
        if (tray.length !== 3) this.error(`the tray's files have other names: ${tray.join()}`);
        return fill(html, needs((f) => statSync(new URL(`./public/${f}`, import.meta.url)).size, { slot: scripts('/src/front/slot.ts'), pachi: scripts('/src/front/pachi/page.ts'), tray }));
      },
    },
  };
}

/**
 * The physics comes with its WebAssembly written into the script as text: a third larger on the way, and decoded while the
 * page stands still. Published as a file of its own, the browser compiles it as it arrives.
 */
function physicsFile(): Plugin {
  return {
    name: 'physics-file',
    apply: 'build',
    transform(code, id) {
      if (!/rapier3d-compat\/rapier\.es\.js$/.test(id)) return;
      const wasm = readFileSync(new URL('./rapier_wasm3d_bg.wasm', `file://${id}`));
      const written = /\w+\.toByteArray\("([A-Za-z0-9+/=]+)"\)\.buffer/.exec(code);
      if (!written || !Buffer.from(written[1], 'base64').equals(wasm)) this.error('the physics is packed in another way now');
      const ref = this.emitFile({ type: 'asset', name: 'rapier.wasm', source: wasm });
      return { code: code.replace(written[0], () => `import.meta.ROLLUP_FILE_URL_${ref}`), map: null };
    },
  };
}

// The React + Tailwind plugins serve only the HTML UI around the cabinet (src/ui, docs/specs/ui.md).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    loading(),
    physicsFile(),
    delivery(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      injectRegister: false, // src/pwa/update.ts
      manifest: false, // public/manifest.webmanifest
      selfDestroying: !SERVICE_WORKER,
      injectManifest: {
        // everything play needs: the site's whole output but the 404 page, icons and install pictures
        globPatterns: ['index.html', 'favicon.svg', 'assets/*', 'fonts/*.woff2', 'type/*.woff2', 'lcd/*', 'panels/*', 'photo/**/*', 'sounds/**/*.mp3'],
        maximumFileSizeToCacheInBytes: 20_000_000, // the default would drop large files with only a warning
      },
    }),
  ],
  define: { __SERVICE_WORKER__: SERVICE_WORKER },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2100,
    rolldownOptions: {
      output: {
        // libraries rarely change: kept apart, an edit of our code does not make players download them again
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules\/three\// },
            { name: 'rapier', test: /node_modules\/@dimforge\// },
            { name: 'ui-libs', test: /node_modules\/(react|react-dom|scheduler|radix-ui|@radix-ui|@floating-ui|lucide-react|clsx|tailwind-merge|class-variance-authority)\// },
          ],
        },
      },
    },
  },
});
