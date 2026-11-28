import { defineConfig } from 'vite';

// Servido pelo servidor em /arena/ (mesmo porto do /ws).
export default defineConfig({
  base: '/arena/',
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } } },
});
