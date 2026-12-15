import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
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

// The React + Tailwind plugins serve only the HTML UI around the cabinet (src/ui, docs/specs/ui.md).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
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
        globPatterns: ['index.html', 'favicon.svg', 'assets/*', 'fonts/*.woff2', 'type/*.woff2', 'lcd/*', 'panels/*', 'sounds/**/*.mp3'],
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
