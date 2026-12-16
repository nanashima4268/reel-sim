/**
 * What every tool that opens the game in a browser shares.
 * The browser: CHROME, or the newest headless shell Playwright has installed. Draws on the GPU where
 * there is one (macOS); SOFT=1 uses the software renderer, about ten times slower.
 * The page: the dev server on --port or PORT, or one started here on a free port for this run only.
 */
import { type Browser, chromium } from '@playwright/test';
import { existsSync, globSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer, type InlineConfig } from 'vite';

const soft = !!process.env.SOFT || process.platform !== 'darwin';

function installed(): string | undefined {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? homedir() + (process.platform === 'darwin' ? '/Library/Caches/ms-playwright' : '/.cache/ms-playwright');
  const revision = (path: string) => Number(/shell-(\d+)/.exec(path)![1]);
  return globSync(root + '/chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}').sort((a, b) => revision(b) - revision(a))[0];
}

export function launch(args: string[] = []): Promise<Browser> {
  // without a path Playwright uses its own revision, and says how to install it if it is missing
  const executablePath = process.env.CHROME || (existsSync(chromium.executablePath()) ? undefined : installed());
  return chromium.launch({
    executablePath,
    args: [...(soft ? ['--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']), ...args],
  });
}

export interface Server {
  /** such as http://localhost:5193, without a slash at the end */
  origin: string;
  close: () => Promise<void>;
}

/** starts a dev server that ignores later edits: a run shows one state of the code, whoever is editing */
export async function startServer(config: InlineConfig = {}): Promise<Server> {
  const server = await createServer({ logLevel: 'error', ...config, server: { host: 'localhost', port: 0, hmr: false, watch: null, ...config.server } });
  await server.listen();
  const { port } = server.httpServer!.address() as { port: number };
  return { origin: `http://localhost:${port}`, close: () => server.close() };
}

export async function devServer(): Promise<Server> {
  const i = process.argv.indexOf('--port');
  const port = i > 0 ? process.argv[i + 1] : process.env.PORT;
  return port ? { origin: `http://localhost:${port}`, close: async () => undefined } : startServer();
}
