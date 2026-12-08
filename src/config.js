// Ajustes del proyecto. Cambia estos valores sin tocar el resto del código.
export const CONFIG = {
  nombre: 'Desertia',
  lema: 'Tierra nueva',
  ubicacion: 'La Joya · Arequipa',

  // Número de WhatsApp de ventas, formato internacional sin "+" ni espacios.
  // EJEMPLO: reemplázalo por el número real.
  whatsapp: '51900000000',
  correo: 'ventas@ejemplo.com',

  // Datos del masterplan: JSON estático o un PHP del mismo hosting (p. ej. 'api/masterplan.php').
  urlDatos: 'data/masterplan.json',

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

export function enlaceWhatsApp(texto) {
  return `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(texto)}`;
}

export function mensajeLote(lote, extra = '') {
  if (lote.estado === 'proximamente')
    return `Hola, me interesa la Etapa ${lote.etapa} de ${CONFIG.nombre} (lote ${lote.id}). ¿Me avisan cuando salga a la venta?`;
  if (lote.estado === 'vendido')
    return `Hola, vi que el lote ${lote.id} de ${CONFIG.nombre} está vendido. ¿Tienen lotes similares disponibles?`;
  return `Hola, me interesa el lote ${lote.id} de ${CONFIG.nombre} (${num.format(lote.area)} m², ${formatoUSD.format(lote.precio)}).${extra} ¿Me pueden dar más información?`;
}
