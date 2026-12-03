import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { Plugin } from 'vite';
import boardgamesHandler from './api/boardgames.ts';
import steamCoverHandler from './api/steam-cover.ts';
import translateHandler from './api/translate.ts';

function devApiPlugin(): Plugin {
  return {
    name: 'hoardex-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/boardgames', (req, res) => {
        void boardgamesHandler(req, res);
      });
      server.middlewares.use('/api/steam-cover', (req, res) => {
        void steamCoverHandler(req, res);
      });
      server.middlewares.use('/api/translate', (req, res) => {
        void translateHandler(req, res);
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), devApiPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
  },
});
