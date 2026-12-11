// Medición: qué lotes se miran y cuántas personas contactan. Carga Google Analytics 4 y/o
// el píxel de Meta solo si están configurados en CONFIG.analitica; si no, no hace nada.
// Si el sitio ya trae Google Tag Manager, los eventos también van a su dataLayer.
import { CONFIG } from './config.js';

// eventos de este sitio → evento estándar de Meta (para campañas de anuncios)
const META = {
  contacto_whatsapp: 'Contact',
  contacto_correo: 'Contact',
  ver_lote: 'ViewContent',
  // el formulario es el único Lead: así los anuncios optimizan por personas que dejan sus datos
  enviar_contacto: 'Lead',
};

function cargarScript(src) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.append(s);
}

export function iniciarAnalitica() {
  const { ga4, metaPixel } = CONFIG.analitica ?? {};
  if (ga4) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', ga4);
    cargarScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
  }
  if (metaPixel) {
    const f = (window.fbq = function () {
      f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments);
    });
    if (!window._fbq) window._fbq = f;
    Object.assign(f, { push: f, loaded: true, version: '2.0', queue: [] });
    cargarScript('https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', metaPixel);
    window.fbq('track', 'PageView');
  }
}

// registrar('ver_lote', { lote: 'A1-05', estado: 'disponible', precio: 21000 })
export function registrar(evento, params = {}) {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', evento, params);
    else if (Array.isArray(window.dataLayer)) window.dataLayer.push({ event: evento, ...params });
    if (typeof window.fbq === 'function') {
      const estandar = META[evento];
      if (estandar) window.fbq('track', estandar, { content_name: params.lote ?? evento, value: params.precio, currency: 'USD' });
      else window.fbq('trackCustom', evento, params);
    }
    if (import.meta.env.DEV) console.debug('[analitica]', evento, params);
  } catch {
    /* la medición nunca debe romper el sitio */
  }
}
