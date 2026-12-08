// Inventario comercial (estado y precio de cada lote), separado de la geometría del CAD.
// La geometría cambia pocas veces; el inventario cambia a diario. Así, actualizar precios o
// estados es subir un archivo pequeño, sin tocar los 400+ KB del masterplan.
//
// Formatos aceptados (los tres tienen las mismas columnas: id, estado, precio):
//   CSV con coma o punto y coma (Excel, Google Sheets "Publicar en la web" como CSV):
//       id;estado;precio
//       A1-01;vendido;30000
//   JSON: { "actualizado": "2026-12-08T10:00:00Z", "lotes": { "A1-01": ["vendido", 30000] } }
// Este archivo no usa el DOM: lo comparten el navegador y scripts/validar.mjs.

export const ESTADOS_VALIDOS = ['disponible', 'separado', 'vendido', 'consultar'];

// palabras que la gente escribe en la hoja y su estado equivalente
const SINONIMOS = {
  libre: 'disponible',
  'a la venta': 'disponible',
  reservado: 'separado',
  reserva: 'separado',
  apartado: 'separado',
  vendida: 'vendido',
  'por consultar': 'consultar',
};

const sinTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function normalizarEstado(valor) {
  const s = sinTildes(String(valor ?? '').trim().toLowerCase());
  if (ESTADOS_VALIDOS.includes(s)) return s;
  return SINONIMOS[s] ?? null;
}

// "US$ 30,000", "30000", "30 000,00", "30.000" → número; vacío → null
export function normalizarPrecio(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  let s = String(valor).replace(/[^\d.,]/g, '');
  if (!s) return null;
  // separador de miles: punto o coma seguidos de exactamente 3 cifras
  s = s.replace(/[.,](?=\d{3}(?:[.,]|$))/g, '');
  s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function separarLinea(linea, sep) {
  const celdas = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (c === '"') {
      if (comillas && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else comillas = !comillas;
    } else if (c === sep && !comillas) {
      celdas.push(actual);
      actual = '';
    } else actual += c;
  }
  celdas.push(actual);
  return celdas.map((x) => x.trim());
}

// Devuelve { filas: [{ id, estado, precio, linea }], actualizado, errores: [texto] }
export function parsearInventario(texto) {
  const t = texto.replace(/^﻿/, '').trim();
  const errores = [];
  if (t.startsWith('{')) {
    const j = JSON.parse(t);
    const filas = Object.entries(j.lotes ?? {}).map(([id, v], i) => {
      const [estado, precio] = Array.isArray(v) ? v : [v.estado, v.precio];
      return { id, estadoOriginal: estado, estado: normalizarEstado(estado), precio: normalizarPrecio(precio), linea: i + 1 };
    });
    return { filas, actualizado: j.actualizado ?? null, errores };
  }
  const lineas = t.split(/\r?\n/).filter((l) => l.trim());
  if (!lineas.length) return { filas: [], actualizado: null, errores: ['El inventario está vacío'] };
  const sep = (lineas[0].match(/;/g) ?? []).length > (lineas[0].match(/,/g) ?? []).length ? ';' : ',';
  const cab = separarLinea(lineas[0], sep).map((c) => sinTildes(c.toLowerCase()));
  const col = (nombres) => cab.findIndex((c) => nombres.includes(c));
  const iId = col(['id', 'lote', 'codigo']);
  const iEstado = col(['estado', 'status']);
  const iPrecio = col(['precio', 'precio contado', 'precio usd', 'price']);
  if (iId < 0 || iEstado < 0) {
    return { filas: [], actualizado: null, errores: ['La primera fila debe tener las columnas "id" y "estado" (y opcionalmente "precio")'] };
  }
  const filas = [];
  for (let n = 1; n < lineas.length; n++) {
    const c = separarLinea(lineas[n], sep);
    if (!c[iId]) continue;
    filas.push({
      id: c[iId],
      estadoOriginal: c[iEstado],
      estado: normalizarEstado(c[iEstado]),
      precio: iPrecio >= 0 ? normalizarPrecio(c[iPrecio]) : null,
      linea: n + 1,
    });
  }
  return { filas, actualizado: null, errores };
}

// Copia estado y precio sobre los lotes del masterplan. Los lotes de etapas que aún no están
// en venta quedan como "proximamente". Devuelve avisos para la consola o el validador.
export function aplicarInventario(datos, inv) {
  const avisos = [...inv.errores];
  const porId = new Map(datos.lotes.map((l) => [l.id, l]));
  const etapaVenta = new Set(datos.etapas.filter((e) => e.estado === 'venta').map((e) => e.id));
  const vistos = new Set();
  for (const f of inv.filas) {
    const l = porId.get(f.id);
    if (!l) {
      avisos.push(`Fila ${f.linea}: el lote "${f.id}" no existe en el masterplan`);
      continue;
    }
    if (vistos.has(f.id)) avisos.push(`Fila ${f.linea}: el lote "${f.id}" está repetido; vale la última fila`);
    vistos.add(f.id);
    if (!etapaVenta.has(l.etapa)) continue;
    if (!f.estado) avisos.push(`Fila ${f.linea}: estado "${f.estadoOriginal}" no reconocido en ${f.id}; se muestra como "consultar"`);
    l.estado = f.estado ?? 'consultar';
    l.precio = f.precio;
    if (l.estado !== 'vendido' && !l.precio) avisos.push(`Fila ${f.linea}: el lote ${f.id} está "${l.estado}" sin precio`);
  }
  for (const l of datos.lotes) {
    if (!etapaVenta.has(l.etapa)) {
      l.estado = 'proximamente';
      l.precio = null;
    } else if (!vistos.has(l.id)) {
      avisos.push(`El lote ${l.id} no está en el inventario; se muestra como "consultar"`);
      l.estado = 'consultar';
      l.precio ??= null;
    }
  }
  if (inv.actualizado) datos.proyecto.fechas.inventario = inv.actualizado;
  return avisos;
}

// Sin inventario (no cargó): nada se ofrece como disponible, todo pasa a "consultar".
export function sinInventario(datos) {
  const etapaVenta = new Set(datos.etapas.filter((e) => e.estado === 'venta').map((e) => e.id));
  for (const l of datos.lotes) {
    l.estado = etapaVenta.has(l.etapa) ? 'consultar' : 'proximamente';
    if (!etapaVenta.has(l.etapa)) l.precio = null;
  }
}
