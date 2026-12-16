import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // HTML na raiz; CSS/JS em /site-assets/ para não colidir com as rotas do jogo.
  base: '/',
  build: {
    target: 'es2022',
    assetsDir: 'site-assets',
    // acesso.html: molde das páginas de entrar/sair que o servidor preenche (apps/server/src/access-page.ts).
    rolldownOptions: { input: { index: resolve(import.meta.dirname, 'index.html'), acesso: resolve(import.meta.dirname, 'acesso.html') } },
  },
});
