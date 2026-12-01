import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { Plugin } from 'vite';
import boardgamesHandler from './api/boardgames.ts';

function boardgamesDevApiPlugin(): Plugin {
  return {
    name: 'boardgames-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/boardgames', (req, res) => {
        void boardgamesHandler(req, res);
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), boardgamesDevApiPlugin()],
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
