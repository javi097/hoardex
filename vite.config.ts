import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { loadEnv, type Plugin } from 'vite';
import boardgamesHandler from './api/boardgames.ts';
import booksHandler from './api/books.ts';
import steamCoverHandler from './api/steam-cover.ts';
import translateHandler from './api/translate.ts';

function devApiPlugin(): Plugin {
  return {
    name: 'hoardex-dev-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      if (env.GOOGLE_BOOKS_API_KEY && !process.env.GOOGLE_BOOKS_API_KEY) {
        process.env.GOOGLE_BOOKS_API_KEY = env.GOOGLE_BOOKS_API_KEY;
      }
      if (
        env.VITE_GOOGLE_BOOKS_API_KEY &&
        !process.env.VITE_GOOGLE_BOOKS_API_KEY
      ) {
        process.env.VITE_GOOGLE_BOOKS_API_KEY = env.VITE_GOOGLE_BOOKS_API_KEY;
      }

      server.middlewares.use('/api/boardgames', (req, res) => {
        void boardgamesHandler(req, res);
      });
      server.middlewares.use('/api/books', (req, res) => {
        void booksHandler(req, res);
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
