import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Lets browsers keep the hashed files for a year (Cloudflare's `_headers`). Each file is named: a rule
 * for `/assets/*` would also cover the answer for a file that is missing while versions change over,
 * and browsers would keep that answer for a year (docs/research/pwa.md).
 */
function keepHashedFiles(): Plugin {
  return {
    name: 'keep-hashed-files',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = Object.keys(bundle).filter((f) => f.startsWith('assets/')).sort();
        if (files.length > 100) this.error(`${files.length} hashed files, but _headers holds 100 rules`);
        const source = files.map((f) => `/${f}\n  Cache-Control: public, max-age=31536000, immutable\n`).join('');
        this.emitFile({ type: 'asset', fileName: '_headers', source });
      },
    },
  };
}

// The React + Tailwind plugins serve only the HTML UI around the cabinet (src/ui, docs/specs/ui.md).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), keepHashedFiles()],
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
