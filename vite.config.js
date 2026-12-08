import { defineConfig } from 'vite';

export default defineConfig({
  // rutas relativas: el sitio funciona en la raíz del dominio o en una subcarpeta del hosting
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
  },
});
