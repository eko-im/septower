import { defineConfig } from 'vite';

export default defineConfig({
  // HTML na raiz; CSS/JS em /site-assets/ para não colidir com as rotas do jogo.
  base: '/',
  build: { target: 'es2022', assetsDir: 'site-assets' },
});
