import { defineConfig } from 'vite';

// Build de producao do servidor: um main.js em dist/, sem tsx no runtime.
// @septower/* entra no bundle (exporta .ts); ws e Rapier ficam em node_modules.
export default defineConfig({
  build: {
    ssr: 'src/main.ts',
    outDir: 'dist',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
  },
  ssr: { noExternal: [/^@septower\//], external: ['ws', '@dimforge/rapier3d-deterministic-compat'] },
});
