import { existsSync } from 'node:fs';
import { defineConfig } from 'vite';
import { CONFIG } from './src/config.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Título, descripción y vista previa al compartir (Open Graph) desde src/config.js.
// WhatsApp y Facebook leen estas etiquetas del HTML sin ejecutar JavaScript, por eso van aquí.
function metaDesdeConfig() {
  return {
    name: 'meta-desde-config',
    transformIndexHtml(html) {
      const titulo = `${CONFIG.nombre} · Masterplan`;
      const descripcion = `${CONFIG.lema} · ${CONFIG.ubicacion}. Recorre el masterplan en 3D: lotes disponibles, precios, financiamiento y vistas de calle.`;
      const sitio = CONFIG.urlSitio?.replace(/\/$/, '');
      const imagen = sitio && existsSync(new URL('./public/img/og.jpg', import.meta.url)) ? `${sitio}/img/og.jpg` : null;
      const meta = [
        ['description', descripcion, 'name'],
        ['og:type', 'website'],
        ['og:locale', 'es_PE'],
        ['og:site_name', CONFIG.nombre],
        ['og:title', titulo],
        ['og:description', descripcion],
        sitio && ['og:url', `${sitio}/`],
        imagen && ['og:image', imagen],
        imagen && ['og:image:width', '1200'],
        imagen && ['og:image:height', '630'],
        ['twitter:card', imagen ? 'summary_large_image' : 'summary', 'name'],
      ]
        .filter(Boolean)
        .map(([k, v, attr = 'property']) => `<meta ${attr}="${k}" content="${esc(v)}" />`)
        .join('\n    ');
      return html
        .replace(/<title>.*?<\/title>/, `<title>${esc(titulo)}</title>`)
        .replace(/\s*<meta name="description"[^>]*>/, '')
        .replace('</head>', `  ${meta}\n  </head>`);
    },
  };
}

export default defineConfig({
  // rutas relativas: el sitio funciona en la raíz del dominio o en una subcarpeta del hosting
  base: './',
  plugins: [metaDesdeConfig()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
  },
});
