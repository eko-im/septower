import { defineConfig } from 'vite';

// Servido pelo servidor em /arena/ (mesmo porto do /ws).
export default defineConfig({
  base: '/arena/',
  // await no topo (WebGPU init) pede ES2022.
  build: { target: 'es2022', chunkSizeWarningLimit: 8000 },
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true } } },
});
