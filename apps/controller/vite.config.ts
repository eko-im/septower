import { defineConfig } from 'vite';

// Servido pelo servidor em /play/ (mesmo porto do /ws).
export default defineConfig({
  base: '/play/',
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } } },
});
