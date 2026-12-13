import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sync-vault-originals-to-public',
        buildStart() {
          const vaultOriginals = path.resolve(import.meta.dirname, 'vault/originals');
          const publicOriginals = path.resolve(import.meta.dirname, 'public/originals');
          if (fs.existsSync(vaultOriginals)) {
            fs.mkdirSync(publicOriginals, { recursive: true });
            fs.cpSync(vaultOriginals, publicOriginals, {
              recursive: true,
              force: true,
            });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
