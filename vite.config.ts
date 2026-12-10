/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// Base path for static hosting under a sub-path (GitHub Pages). Hash routing means
// only asset URLs depend on this.
const base = process.env.VITE_BASE ?? '/';

/**
 * Content Security Policy for optional cloud sync: when a Supabase project is configured
 * at build time, allow requests to that one origin (and nothing else). Without it the
 * policy stays connect-src 'self', and the app makes no network requests.
 */
function cspConnectSrc(origin: string | null): Plugin {
  const widen = (text: string) =>
    origin ? text.replace("connect-src 'self'", `connect-src 'self' ${origin}`) : text;
  return {
    name: 'csp-connect-src',
    transformIndexHtml: (html) => widen(html),
    writeBundle(options) {
      const headers = join(options.dir ?? 'dist', '_headers');
      if (origin && existsSync(headers)) writeFileSync(headers, widen(readFileSync(headers, 'utf8')));
    },
  };
}

function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}

/**
 * Local-only shutdown endpoint, so the in-app button can stop the server.
 *
 * A web page cannot end an OS process by itself; the dev/preview server therefore
 * accepts POST /__shutdown. Two guards keep it harmless:
 *   - a custom header is required, so a random web page cannot fire it as a simple
 *     cross-site request (that would need a CORS preflight, which this server never
 *     grants);
 *   - it only exists while a local server is running, so a static deployment has no
 *     such route at all.
 */
function localShutdown(): Plugin {
  const handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (((req.url ?? '').split('?')[0] ?? '') !== '/__shutdown') return next();
    if (req.method !== 'POST' || req.headers['x-local-shutdown'] !== '1') {
      res.statusCode = 403;
      res.end('{"ok":false}');
      return;
    }
    res.statusCode = 200;
    res.setHeader('content-type', 'application/json');
    res.end('{"ok":true}');
    // Let the response flush before the process disappears.
    setTimeout(() => process.exit(0), 300);
  };
  return {
    name: 'local-shutdown',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig(({ mode }) => ({
  base,
  // Pinned on purpose. Calibration profiles and session records live in browser
  // storage, which is isolated per origin: the app must always be reached at
  // http://127.0.0.1:5173. strictPort prevents Vite from silently falling back to
  // 5174 when 5173 is busy, which would make existing records look missing.
  server: { port: 5173, host: '127.0.0.1', strictPort: true },
  preview: { port: 5173, host: '127.0.0.1', strictPort: true },
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    cspConnectSrc(originOf({ ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }.VITE_SUPABASE_URL)),
    localShutdown(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'],
      manifest: {
        name: 'Binocular Vision Explorer',
        short_name: 'BinoVision',
        description:
          'For personal and educational use: explore how your two eyes work together with anaglyph glasses. Not a medical device; does not diagnose or treat.',
        display: 'standalone',
        start_url: base,
        scope: base,
        theme_color: '#111318',
        background_color: '#111318',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Vendor code in stable chunks that stay cached across app updates. A function (not
        // a name list) so sub-path imports such as react-dom/client land in the right chunk.
        // Module ids use forward slashes on every platform.
        manualChunks(id) {
          const pkg = /\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1];
          if (!pkg) return undefined;
          if (['react', 'react-dom', 'scheduler', 'react-router', 'react-router-dom'].includes(pkg))
            return 'react';
          if (['dexie', 'zod', 'zustand'].includes(pkg)) return 'data';
          if (['i18next', 'react-i18next'].includes(pkg)) return 'i18n';
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/unit/**/*.test.ts', 'tests/component/**/*.test.tsx', 'src/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    // `npm run test:coverage` (CI) fails if coverage drops below these floors. Safety logic
    // and the stimulus engine carry stricter floors than UI code; the canvas-driven parts
    // (TrainingCanvas, WebGL, the wizard's drawing) are covered by the Playwright suite.
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/main.tsx', 'src/vite-env.d.ts', 'src/**/types.ts'],
      reporter: ['text-summary', 'html', 'json-summary'],
      // Vitest 4 maps v8 coverage onto the AST, which counts branches more strictly than
      // Vitest 3 did (the same tests went from 82% to 62% branches), so the branch floors
      // were reset to the new baseline when upgrading.
      thresholds: {
        statements: 68,
        branches: 60,
        functions: 64,
        lines: 68,
        'src/safety/{caps,gating,symptomRules,sessionMachine,session}.ts': {
          statements: 95,
          branches: 80,
          functions: 95,
          lines: 95,
        },
        'src/engine/*.ts': { statements: 90, branches: 80, functions: 85, lines: 90 },
        'src/data/**': { statements: 80, branches: 70, functions: 65, lines: 80 },
      },
    },
  },
}));
