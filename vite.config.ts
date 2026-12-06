import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The page is built from mostahub.com's shared frame: its CSS and scripts (scenes, world engine, display settings) are loaded
// at runtime from the site's /assets/ and marked vite-ignore, so the build leaves them as they are. In dev, this serves them
// read-only from the site folder beside Tools, so the dev pages look exactly like the site.
const SITE_ASSETS = resolve(__dirname, '../../mostahub.com/assets');
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const siteAssets = (): Plugin => ({
  name: 'site-assets',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/assets', (req, res, next) => {
      const file = resolve(SITE_ASSETS, '.' + decodeURIComponent((req.url || '/').split('?')[0]));
      if (!file.startsWith(SITE_ASSETS + sep) || !existsSync(file) || !statSync(file).isFile()) return next();
      res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
      createReadStream(file).pipe(res);
    });
  },
});

export default defineConfig({
  base: './', // relative asset paths: the site serves the build at /insights/load-securing-calculator/
  plugins: [react(), siteAssets()],
  server: {
    port: 3002,
    open: false,
  },
  build: {
    rollupOptions: {
      input: { en: resolve(__dirname, 'index.html'), fa: resolve(__dirname, 'fa/index.html'), ru: resolve(__dirname, 'ru/index.html') },
    },
  },
});
