// Ajustes del proyecto. Cambia estos valores sin tocar el resto del código.
export const CONFIG = {
  nombre: 'Desertia',
  lema: 'Tierra nueva',
  ubicacion: 'La Joya · Arequipa',

  // Número de WhatsApp de ventas, formato internacional sin "+" ni espacios.
  // EJEMPLO: reemplázalo por el número real.
  whatsapp: '51900000000',
  correo: 'ventas@ejemplo.com',

  // Dirección pública del sitio, con https y sin "/" final (p. ej. 'https://desertia.pe').
  // Se usa para la vista previa al compartir en WhatsApp/Facebook (og:image necesita URL completa).
  urlSitio: '',

  // Geometría del masterplan (sale del CAD, cambia poco).
  urlDatos: 'data/masterplan.json',
  // Inventario: estado y precio de cada lote (cambia a diario). CSV de Excel/Google Sheets o JSON.
  // Puede ser un archivo del hosting, un PHP ('api/inventario.php') o el enlace CSV de una hoja
  // de Google publicada en la web. null = el estado y el precio vienen dentro de urlDatos.
  urlInventario: 'data/inventario.csv',

  // Base de contactos: a dónde se envía el formulario "Quiero que me contacten".
  // - Google Sheets: la URL /exec del Apps Script (ver scripts/contactos-google-sheets.gs).
  // - Hosting con PHP: 'api/contactos.php' (viene en public/api/).
  // null = modo demostración: los contactos solo se guardan en el navegador de quien prueba.
  urlContactos: null,

  // Tipo de cambio para mostrar el precio en soles junto al de dólares (p. ej. 3.75).
  // null = solo dólares.
  tipoCambio: null,

  // Medición de visitas y contactos. Pon los identificadores y el sitio los carga solo.
  // ga4: 'G-XXXXXXXXXX' (Google Analytics 4) · metaPixel: '123456789012345' (Facebook/Instagram Ads)
  analitica: { ga4: null, metaPixel: null },

  // Imagen aérea opcional (render o dron) que se pinta sobre el terreno.
  // Debe estar "georreferenciada" en metros del plano: { url, xmin, xmax, zmin, zmax }.
  ortofoto: null,

  // Financiamiento directo (montos en USD). Si interesMensual es 0, cuotas sin interés.
  financiamiento: {
    inicialMinima: 5000,
    plazos: [12, 24, 36],
    plazoSugerido: 24,
    gastoSocial: 10,
    interesMensual: 0,
  },

  colores: {
    disponible: '#3e9468',
    separado: '#d9a536',
    vendido: '#c4584a',
    consultar: '#8c87c8',
    proximamente: '#cdbfa9',
    venta: '#3f75ad',
    filtrado: '#8d877d',
  },
};

export const ESTADOS = ['disponible', 'separado', 'vendido', 'consultar'];

export const NOMBRE_ESTADO = {
  disponible: 'Disponible',
  separado: 'Separado',
  vendido: 'Vendido',
  consultar: 'Consultar',
  proximamente: 'Próximamente',
};

export const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatoUSD = { format: (n) => usd.format(n).replace('$', 'US$ ') };
export const num = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const pen = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 });
// "≈ S/ 112,500" si hay tipo de cambio configurado; si no, cadena vacía
export const enSoles = (usdMonto) => (CONFIG.tipoCambio && usdMonto ? `≈ ${pen.format(usdMonto * CONFIG.tipoCambio)}` : '');

export function enlaceWhatsApp(texto) {
  return `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(texto)}`;
}

export function mensajeLote(lote, extra = '') {
  if (lote.estado === 'proximamente')
    return `Hola, me interesa la Etapa ${lote.etapa} de ${CONFIG.nombre} (lote ${lote.id}). ¿Me avisan cuando salga a la venta?`;
  if (lote.estado === 'vendido')
    return `Hola, vi que el lote ${lote.id} de ${CONFIG.nombre} está vendido. ¿Tienen lotes similares disponibles?`;
  const precio = lote.precio ? `, ${formatoUSD.format(lote.precio)}` : '';
  return `Hola, me interesa el lote ${lote.id} de ${CONFIG.nombre} (${num.format(lote.area)} m²${precio}).${extra} ¿Me pueden dar más información?`;
}
