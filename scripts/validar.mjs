// Revisa el masterplan y el inventario antes de publicarlos:  npm run validar
// Errores (el visor fallaría o mostraría datos equivocados) → termina con código 1.
// Avisos (conviene revisarlos, pero el visor funciona) → solo se listan.
//
// Uso: node scripts/validar.mjs [masterplan.json] [inventario.csv|json]
// Sin argumentos revisa public/data/ con las rutas de src/config.js.
import { readFileSync, existsSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { area, lado } from '../src/geo.js';
import { parsearInventario, aplicarInventario, ESTADOS_VALIDOS } from '../src/inventario.js';

const publico = (u) => new URL(`../public/${u}`, import.meta.url);
const rutaDatos = process.argv[2] ?? publico(CONFIG.urlDatos);
const rutaInv = process.argv[3] ?? (CONFIG.urlInventario && !/^https?:/.test(CONFIG.urlInventario) ? publico(CONFIG.urlInventario) : null);

const errores = [];
const avisos = [];
const error = (m) => errores.push(m);
const aviso = (m) => avisos.push(m);
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const punto = (p) => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]);
const poligonoValido = (p) => Array.isArray(p) && p.length >= 3 && p.every(punto) && area(p) > 0;

let datos;
try {
  datos = JSON.parse(readFileSync(rutaDatos, 'utf8'));
} catch (err) {
  console.error(`No se pudo leer ${rutaDatos}: ${err.message}`);
  process.exit(1);
}

for (const k of ['proyecto', 'limites', 'etapas', 'zonas', 'lotes', 'vias', 'parques', 'vistas']) {
  if (!(k in datos)) error(`Falta la clave "${k}" en el masterplan`);
}
if (errores.length) terminar();

// ---------- etapas y zonas ----------
const etapas = new Map();
for (const e of datos.etapas) {
  if (etapas.has(e.id)) error(`Etapa ${e.id} repetida`);
  etapas.set(e.id, e);
  if (!['venta', 'proximamente'].includes(e.estado)) error(`Etapa ${e.id}: estado "${e.estado}" (debe ser "venta" o "proximamente")`);
  if (!poligonoValido(e.poligono)) error(`Etapa ${e.id}: polígono inválido`);
  if (!punto(e.etiqueta)) error(`Etapa ${e.id}: falta "etiqueta" [x, z]`);
}
if (![...etapas.values()].some((e) => e.estado === 'venta')) aviso('Ninguna etapa está en venta');

const zonas = new Map();
for (const z of datos.zonas) {
  if (zonas.has(z.id)) error(`Zona ${z.id} repetida`);
  zonas.set(z.id, z);
  if (!etapas.has(z.etapa)) error(`Zona ${z.id}: la etapa ${z.etapa} no existe`);
  if (!poligonoValido(z.poligono)) error(`Zona ${z.id}: polígono inválido`);
  if (!punto(z.etiqueta)) error(`Zona ${z.id}: falta "etiqueta" [x, z]`);
  if (!Array.isArray(z.manzanas) || !z.manzanas.length) error(`Zona ${z.id}: no tiene manzanas`);
}

// ---------- lotes ----------
const ids = new Set();
const numeros = new Set();
for (const l of datos.lotes) {
  const quien = `Lote ${l.id ?? '(sin id)'}`;
  if (!l.id) error(`${quien}: falta id`);
  else if (ids.has(l.id)) error(`${quien}: id repetido`);
  ids.add(l.id);
  const clave = `${l.manzana}#${l.numero}`;
  if (numeros.has(clave)) error(`${quien}: la manzana ${l.manzana} ya tiene un lote ${l.numero}`);
  numeros.add(clave);
  if (!l.manzana) error(`${quien}: falta manzana`);
  if (!Number.isInteger(l.numero) || l.numero < 1) error(`${quien}: "numero" debe ser un entero positivo`);
  if (!etapas.has(l.etapa)) error(`${quien}: la etapa ${l.etapa} no existe`);
  if (l.zona !== null && l.zona !== undefined) {
    const z = zonas.get(l.zona);
    if (!z) error(`${quien}: la zona ${l.zona} no existe`);
    else {
      if (z.etapa !== l.etapa) error(`${quien}: es de la etapa ${l.etapa} pero su zona ${z.id} es de la etapa ${z.etapa}`);
      if (!z.manzanas.includes(l.manzana)) aviso(`${quien}: la manzana ${l.manzana} no figura en la zona ${z.id}`);
    }
  }
  if (!poligonoValido(l.poligono)) {
    error(`${quien}: polígono inválido (mínimo 3 vértices [x, z] y área mayor que 0)`);
    continue;
  }
  for (const k of ['area', 'frente', 'fondo']) if (!num(l[k]) || l[k] <= 0) error(`${quien}: "${k}" debe ser un número mayor que 0`);
  const real = area(l.poligono);
  if (num(l.area) && Math.abs(real - l.area) / real > 0.02) {
    aviso(`${quien}: el área declarada (${l.area} m²) difiere ${(((l.area - real) / real) * 100).toFixed(1)}% de la del polígono (${real.toFixed(2)} m²)`);
  }
  if (num(l.frente) && Math.abs(lado(l.poligono, 0) - l.frente) > 0.05) {
    aviso(`${quien}: "frente" (${l.frente} m) no coincide con el primer lado del polígono (${lado(l.poligono, 0).toFixed(2)} m); el primer lado debe ser el que da a la calle`);
  }
  if (num(l.area) && (l.area < 40 || l.area > 20000)) aviso(`${quien}: área poco común (${l.area} m²); ¿unidades correctas?`);
  if ('estado' in l && l.estado !== 'proximamente' && !ESTADOS_VALIDOS.includes(l.estado)) error(`${quien}: estado "${l.estado}" no válido`);
}

// ---------- vías y vistas ----------
const TIPOS_VIA = ['calle', 'avenida', 'acceso', 'carretera', 'rotonda'];
for (const [i, v] of datos.vias.entries()) {
  const quien = `Vía ${v.nombre ?? i}`;
  if (!TIPOS_VIA.includes(v.tipo)) error(`${quien}: tipo "${v.tipo}" (válidos: ${TIPOS_VIA.join(', ')})`);
  if (!num(v.ancho) || v.ancho <= 0) error(`${quien}: falta "ancho"`);
  if (!Array.isArray(v.puntos) || !v.puntos.length || !v.puntos.every(punto)) error(`${quien}: puntos inválidos`);
}
const idsVista = new Set();
for (const v of datos.vistas) {
  if (idsVista.has(v.id)) error(`Vista ${v.id} repetida`);
  idsVista.add(v.id);
  if (v.etapa !== null && !etapas.has(v.etapa)) error(`Vista ${v.id}: la etapa ${v.etapa} no existe`);
  if (!punto(v.pos)) error(`Vista ${v.id}: "pos" inválida`);
  if (!punto(v.dir) || Math.hypot(...v.dir) < 1e-6) error(`Vista ${v.id}: "dir" inválida`);
}

// ---------- inventario ----------
if (rutaInv) {
  if (!existsSync(rutaInv)) error(`No existe el inventario ${rutaInv}`);
  else {
    const inv = parsearInventario(readFileSync(rutaInv, 'utf8'));
    const lista = aplicarInventario(datos, inv);
    for (const m of lista) (/no reconocido|no existe|columnas|vacío/.test(m) ? error : aviso)(m);
    const cuenta = {};
    for (const l of datos.lotes) cuenta[l.estado] = (cuenta[l.estado] ?? 0) + 1;
    console.log(`Inventario: ${inv.filas.length} filas · ${Object.entries(cuenta).map(([k, v]) => `${v} ${k}`).join(' · ')}`);
  }
} else if (CONFIG.urlInventario) {
  console.log(`Inventario remoto (${CONFIG.urlInventario}): pásalo descargado como segundo argumento para revisarlo.`);
}

// ---------- configuración ----------
if (/^519?0{6,}$/.test(CONFIG.whatsapp)) aviso('config.js: el número de WhatsApp es el de ejemplo');
if (/ejemplo\./.test(CONFIG.correo)) aviso('config.js: el correo es el de ejemplo');
if (!CONFIG.urlSitio) aviso('config.js: falta urlSitio (sin ella no hay imagen al compartir en WhatsApp)');

terminar();

function terminar() {
  console.log(`Masterplan: ${datos?.lotes?.length ?? 0} lotes · ${datos?.etapas?.length ?? 0} etapas · ${datos?.zonas?.length ?? 0} zonas`);
  const mostrar = (titulo, lista) => {
    if (!lista.length) return;
    console.log(`\n${titulo} (${lista.length}):`);
    for (const m of lista.slice(0, 50)) console.log(`  · ${m}`);
    if (lista.length > 50) console.log(`  … y ${lista.length - 50} más`);
  };
  mostrar('ERRORES', errores);
  mostrar('Avisos', avisos);
  console.log(errores.length ? '\nHay errores: corrígelos antes de publicar.' : '\nTodo en orden para publicar.');
  process.exit(errores.length ? 1 : 0);
}
