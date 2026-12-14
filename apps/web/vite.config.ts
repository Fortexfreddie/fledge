import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: {
    '@fledge/contracts': fileURLToPath(new URL('../../packages/contracts/src/index.ts', import.meta.url)),
    '@fledge/simulation-core': fileURLToPath(new URL('../../packages/simulation-core/src/index.ts', import.meta.url))
  } },
  server: { port: 5173, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:3000' } } },
  preview: { port: 4173, strictPort: true, proxy: { '/api': { target: 'http://127.0.0.1:3000' } } },
  build: { target: 'es2023' }
});
