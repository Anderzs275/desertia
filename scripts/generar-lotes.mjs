// Genera public/data/masterplan.json (geometría) e inventario.csv (estado y precio): un masterplan de EJEMPLO con 6 etapas.
//
//   npm run lotes
//
// En el proyecto real esta información sale del DXF (lotes, manzanas, ejes de vías,
// linderos de etapas) y del inventario comercial (estado y precio de cada lote).
// El visor solo lee el JSON, así que el reemplazo no toca el código del visor.
//
// Coordenadas en metros. Eje X = este, eje Z = sur. Cada lote empieza por su lado
// de FRENTE (los dos primeros vértices), que es el que da a la calle.

import { mkdirSync, writeFileSync } from 'node:fs';
import { area, centroide, curva, desplazar, dentro, recortar, limites, lado } from '../src/geo.js';

let semilla = 20261207;
const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const r2 = (n) => Math.round(n * 100) / 100;
const R = (p) => p.map(([x, z]) => [r2(x), r2(z)]);
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const unitario = ([x, z]) => {
  const l = Math.hypot(x, z);
  return [r2(x / l), r2(z / l)];
};

const VEREDA = 2.5;
const lotes = [];
const manzanas = [];
const vias = [];
const parques = [];
const bosques = [];
const vistas = [];
const hitos = [];

const via = (nombre, tipo, ancho, puntos) => vias.push({ nombre, tipo, ancho, puntos: R(puntos) });

// ---------- inventario de ejemplo ----------
const PERFILES = {
  Z1: { pm2: 68, pesos: [['vendido', 0.55], ['separado', 0.15], ['disponible', 0.27], ['consultar', 0.03]] },
  Z2: { pm2: 66, pesos: [['vendido', 0.5], ['separado', 0.14], ['disponible', 0.3], ['consultar', 0.06]] },
  Z3: { pm2: 67, pesos: [['vendido', 0.3], ['separado', 0.2], ['disponible', 0.45], ['consultar', 0.05]] },
};
function elegir(pesos) {
  let p = azar();
  for (const [e, w] of pesos) if ((p -= w) < 0) return e;
  return pesos[0][0];
}

function agregarLote({ manzana, numero, poligono, etapa, zona, frenteA, esquina }) {
  // medidas tomadas del polígono ya redondeado: la ficha y el plano dicen lo mismo
  const pr = R(poligono);
  const a = area(pr);
  const f = lado(pr, 0);
  const lote = {
    id: `${manzana}-${String(numero).padStart(2, '0')}`,
    manzana,
    numero,
    etapa,
    zona: zona ?? null,
    area: r2(a),
    frente: r2(f),
    fondo: r2(a / f),
    esquina,
    frenteA,
    poligono: pr,
  };
  if (etapa === 1) {
    const perfil = PERFILES[zona];
    let pm2 = perfil.pm2 + azar() * 4;
    if (frenteA === 'Avenida' || frenteA === 'Vía principal') pm2 += 5;
    if (frenteA === 'Parque') pm2 += 4;
    if (esquina) pm2 *= 1.06;
    lote.precio = Math.max(13000, Math.round((a * pm2) / 500) * 500);
    lote.estado = elegir(perfil.pesos);
    lote.construida = lote.estado === 'vendido' && azar() < 0.6;
  } else {
    lote.precio = null;
    lote.estado = 'proximamente';
    lote.construida = azar() < 0.32;
  }
  lotes.push(lote);
}

// Manzana rectangular de una o dos filas de lotes.
// eje 'x': lotes alineados a lo largo de x; filas 'ambas' | 'norte' | 'sur'.
// eje 'z': lotes alineados a lo largo de z; filas 'ambas' | 'oeste' | 'este'.
function manzanaRecta({ id, etapa, zona, x0, x1, z0, z1, eje, filas = 'ambas', frente, frentes = {} }) {
  manzanas.push({ id, etapa, zona: zona ?? null, poligono: R(rect(x0, x1, z0, z1)) });
  let numero = 1;
  const base = { manzana: id, etapa, zona };
  if (eje === 'x') {
    const n = Math.max(1, Math.round((x1 - x0) / frente));
    const f = (x1 - x0) / n;
    const zm = filas === 'ambas' ? (z0 + z1) / 2 : filas === 'norte' ? z1 : z0;
    if (filas !== 'sur')
      for (let i = 0; i < n; i++) {
        const a = x0 + i * f;
        const b = a + f;
        agregarLote({ ...base, numero: numero++, poligono: [[a, z0], [b, z0], [b, zm], [a, zm]], frenteA: frentes.norte ?? 'Calle', esquina: i === 0 || i === n - 1 });
      }
    if (filas !== 'norte')
      for (let i = n - 1; i >= 0; i--) {
        const a = x0 + i * f;
        const b = a + f;
        agregarLote({ ...base, numero: numero++, poligono: [[b, z1], [a, z1], [a, zm], [b, zm]], frenteA: frentes.sur ?? 'Calle', esquina: i === 0 || i === n - 1 });
      }
  } else {
    const n = Math.max(1, Math.round((z1 - z0) / frente));
    const f = (z1 - z0) / n;
    const xm = filas === 'ambas' ? (x0 + x1) / 2 : filas === 'oeste' ? x1 : x0;
    if (filas !== 'oeste')
      for (let i = 0; i < n; i++) {
        const a = z0 + i * f;
        const b = a + f;
        agregarLote({ ...base, numero: numero++, poligono: [[x1, a], [x1, b], [xm, b], [xm, a]], frenteA: frentes.este ?? 'Calle', esquina: i === 0 || i === n - 1 });
      }
    if (filas !== 'este')
      for (let i = n - 1; i >= 0; i--) {
        const a = z0 + i * f;
        const b = a + f;
        agregarLote({ ...base, numero: numero++, poligono: [[x0, b], [x0, a], [xm, a], [xm, b]], frenteA: frentes.oeste ?? 'Calle', esquina: i === 0 || i === n - 1 });
      }
  }
}

const contadores = {};
const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function siguienteManzana(etapa) {
  const n = (contadores[etapa] = (contadores[etapa] ?? 0) + 1) - 1;
  return `${etapa}${n < 26 ? LETRAS[n] : LETRAS[Math.floor(n / 26) - 1] + LETRAS[n % 26]}`;
}

// =====================================================================
// Vías principales
// =====================================================================
const AV = 22;
via('Av. Principal', 'avenida', AV, [[-561, 0], [470, 0]]);
via('Vía Oeste', 'calle', 12, [[-555, -612], [-555, 401]]);

// =====================================================================
// ETAPA 1 (en venta): zonas 1, 2 y 3, parque del anfiteatro
// =====================================================================
via('Calle 1', 'calle', 10, [[-498, -602], [-498, -11]]);
for (const z of [-597, -445, -295, -165]) via('', 'calle', 10, [[-561, z], [-493, z]]);

// Zona 1: columna de lotes de 20 × 20 m junto a la Vía Oeste
const columna = { x0: -546.5, x1: -505.5, eje: 'z', frentes: { oeste: 'Vía principal', este: 'Calle' } };
manzanaRecta({ ...columna, id: 'A1', etapa: 1, zona: 'Z1', z0: -589.5, z1: -452.5, frente: 20 });
manzanaRecta({ ...columna, id: 'B1', etapa: 1, zona: 'Z1', z0: -437.5, z1: -302.5, frente: 20 });
manzanaRecta({ ...columna, id: 'C1', etapa: 1, zona: 'Z1', z0: -287.5, z1: -172.5, frente: 20 });
// Zona 3: continuación de la columna hacia la avenida, lotes más angostos
manzanaRecta({ ...columna, id: 'A3', etapa: 1, zona: 'Z3', z0: -157.5, z1: -13.5, frente: 10 });

// Zona 2: manzanas con plazas circulares y una calle que remata en rotonda
for (const z of [-390, -340, -290]) via('', 'calle', 10, [[-503, z], [-150, z]]);
via('', 'calle', 10, [[-228, -395], [-228, -285]]);
vias.push({ nombre: 'Remate', tipo: 'rotonda', ancho: 30, puntos: [[-138, -340]] });

manzanaRecta({ id: 'A2', etapa: 1, zona: 'Z2', x0: -490.5, x1: -153, z0: -422.5, z1: -397.5, eje: 'x', filas: 'sur', frente: 12, frentes: { sur: 'Calle' } });
for (const [[oeste, centro, este], z0, z1] of [[['B', 'C', 'D'], -382.5, -347.5], [['E', 'F', 'G'], -332.5, -297.5]]) {
  manzanaRecta({ id: `${oeste}2`, etapa: 1, zona: 'Z2', x0: -490.5, x1: -382.5, z0, z1, eje: 'x', frente: 9 });
  parques.push({ id: `plaza-${oeste}2`, nombre: 'Plaza', tipo: 'plaza', poligono: R(rect(-382.5, -342.5, z0, z1)) });
  manzanaRecta({ id: `${centro}2`, etapa: 1, zona: 'Z2', x0: -342.5, x1: -235.5, z0, z1, eje: 'x', frente: 9 });
  manzanaRecta({ id: `${este}2`, etapa: 1, zona: 'Z2', x0: -220.5, x1: -158, z0, z1, eje: 'x', frente: 9 });
}

// Parque del anfiteatro dentro del bosque
parques.push({ id: 'parque-anfiteatro', nombre: 'Parque del Anfiteatro', tipo: 'bosque', poligono: R(rect(-490, -150, -605, -432)) });
hitos.push({ tipo: 'anfiteatro', nombre: 'Anfiteatro', pos: [-330, -522], radio: 40 });

// =====================================================================
// ETAPA 6: frente a la avenida (lado norte) + plaza comercial
// =====================================================================
manzanaRecta({ id: '6A', etapa: 6, x0: -480, x1: -75, z0: -37.5, z1: -13.5, eje: 'x', filas: 'sur', frente: 12, frentes: { sur: 'Avenida' } });
manzanaRecta({ id: '6B', etapa: 6, x0: 75, x1: 445, z0: -37.5, z1: -13.5, eje: 'x', filas: 'sur', frente: 12, frentes: { sur: 'Avenida' } });
contadores[6] = 2;
parques.push({ id: 'plaza-comercial', nombre: 'Plaza comercial', tipo: 'comercial', poligono: R(rect(-70, 70, -64, -13.5)) });
hitos.push({ tipo: 'oficina', nombre: 'Oficina de ventas', pos: [0, -50], ancho: 28, fondo: 12, dir: [0, 1] });

// =====================================================================
// ETAPAS 2, 3 y 4: cuadrícula al sur de la avenida
// =====================================================================
const xs = Array.from({ length: 17 }, (_, k) => -555 + 62 * k);
const anchoX = (k) => (k === 0 || k === 16 ? 12 : 10);
const zs = [0, 135, 265, 395];
const anchoZ = (j) => (j === 0 ? AV : j === 3 ? 12 : 10);
via('Vía Este', 'calle', 12, [[xs[16], -11], [xs[16], 401]]);
for (let k = 1; k < 16; k++) via('', 'calle', 10, [[xs[k], k === 12 || k === 13 ? 135 : 11], [xs[k], 395]]);
via('', 'calle', 10, [[-561, 135], [443, 135]]);
via('', 'calle', 10, [[-561, 265], [443, 265]]);
via('Vía Sur', 'calle', 12, [[-561, 395], [443, 395]]);

const PLAZAS = new Set(['1-1', '3-0', '3-2', '6-1', '8-0', '8-2', '10-2', '14-1']);
const LAGUNA = new Set(['11-0', '12-0', '13-0']);
for (let k = 0; k < 16; k++) {
  for (let j = 0; j < 3; j++) {
    if (LAGUNA.has(`${k}-${j}`)) continue;
    const x0 = xs[k] + anchoX(k) / 2 + VEREDA;
    const x1 = xs[k + 1] - anchoX(k + 1) / 2 - VEREDA;
    const z0 = zs[j] + anchoZ(j) / 2 + VEREDA;
    const z1 = zs[j + 1] - anchoZ(j + 1) / 2 - VEREDA;
    const etapa = k <= 4 ? 2 : k <= 9 ? 3 : 4;
    if (PLAZAS.has(`${k}-${j}`)) {
      parques.push({ id: `plaza-${k}-${j}`, nombre: 'Plaza', tipo: 'plaza', poligono: R(rect(x0, x1, z0, z1)) });
      continue;
    }
    manzanaRecta({
      id: siguienteManzana(etapa),
      etapa,
      x0, x1, z0, z1,
      eje: 'z',
      frente: 11.5,
      frentes: { oeste: k === 0 ? 'Vía principal' : 'Calle', este: k === 15 ? 'Vía principal' : 'Calle' },
    });
  }
}
const laguna = rect(xs[11] + 5 + VEREDA, xs[14] - 5 - VEREDA, 13.5, 127.5);
parques.push({ id: 'parque-laguna', nombre: 'Parque de la Laguna', tipo: 'parque', poligono: R(laguna) });
const [lx, lz] = centroide(laguna);
hitos.push({ tipo: 'laguna', nombre: 'Laguna', pos: [r2(lx), r2(lz)], ancho: 66, fondo: 62 });

// =====================================================================
// ETAPA 5: manzanas en abanico entre la Av. Diagonal y la Vía Este
// =====================================================================
via('Av. Diagonal', 'avenida', 18, [[-150, 395], [380, 960]]);
via('Vía Este', 'calle', 12, [[xs[16], 395], [540, 960]]);
via('', 'calle', 12, [[380, 960], [540, 960]]);
const bordeE5 = [[-150, 395], [xs[16], 395], [540, 960], [380, 960]];
const regionE5 = desplazar(bordeE5, -11.5);
const regionCalles = desplazar(bordeE5, -4);
const C = [-300, -200];
const P = (r, t) => [C[0] + r * Math.cos(t), C[1] + r * Math.sin(t)];
const angulos = bordeE5.map(([x, z]) => Math.atan2(z - C[1], x - C[0]));
const tMin = Math.min(...angulos);
const tMax = Math.max(...angulos);
const RAD = Array.from({ length: 17 }, (_, j) => 615 + 52 * j);
const RADIALES = [];
for (let t = tMin + 0.05; t < tMax; t += 0.1) RADIALES.push(t);

for (const r of RAD) {
  const arco = [];
  for (let t = tMin - 0.05; t <= tMax + 0.05; t += 0.004) arco.push(P(r, t));
  for (const tramo of recortar(arco, regionCalles, 4)) via('', 'calle', 10, tramo);
}
for (const t of RADIALES) {
  for (const tramo of recortar([P(RAD[0] - 20, t), P(RAD.at(-1) + 20, t)], regionCalles, 4)) via('', 'calle', 10, tramo);
}
const todasDentro = (pol) => pol.every((p) => dentro(p, regionE5));
for (let j = 0; j < RAD.length - 1; j++) {
  const ra = RAD[j] + 5 + VEREDA;
  const rb = RAD[j + 1] - 5 - VEREDA;
  const rm = (RAD[j] + RAD[j + 1]) / 2;
  for (let m = -1; m < RADIALES.length; m++) {
    const t0 = (m < 0 ? tMin - 0.2 : RADIALES[m]) + (5 + VEREDA) / rm;
    const t1 = (m + 1 < RADIALES.length ? RADIALES[m + 1] : tMax + 0.2) - (5 + VEREDA) / rm;
    const n = Math.floor(((t1 - t0) * ra) / 10);
    if (n < 1) continue;
    const dt = (t1 - t0) / n;
    const filaA = [];
    const filaB = [];
    for (let i = 0; i < n; i++) {
      const a = t0 + i * dt;
      const b = a + dt;
      const pa = [P(ra, a), P(ra, b), P(rm, b), P(rm, a)];
      const pb = [P(rb, b), P(rb, a), P(rm, a), P(rm, b)];
      if (todasDentro(pa)) filaA.push(pa);
      if (todasDentro(pb)) filaB.push(pb);
    }
    if (!filaA.length && !filaB.length) continue;
    const id = siguienteManzana(5);
    let numero = 1;
    for (const [i, pol] of filaA.entries())
      agregarLote({ manzana: id, numero: numero++, etapa: 5, poligono: pol, frenteA: 'Calle', esquina: i === 0 || i === filaA.length - 1 });
    for (const [i, pol] of [...filaB].reverse().entries())
      agregarLote({ manzana: id, numero: numero++, etapa: 5, poligono: pol, frenteA: 'Calle', esquina: i === 0 || i === filaB.length - 1 });
    const esquinas = [...filaA, ...filaB].flat();
    manzanas.push({ id, etapa: 5, zona: null, poligono: R(envolvente(esquinas)) });
  }
}

function envolvente(puntos) {
  const p = [...puntos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const abajo = [];
  for (const q of p) {
    while (abajo.length >= 2 && cruz(abajo.at(-2), abajo.at(-1), q) <= 0) abajo.pop();
    abajo.push(q);
  }
  const arriba = [];
  for (const q of p.reverse()) {
    while (arriba.length >= 2 && cruz(arriba.at(-2), arriba.at(-1), q) <= 0) arriba.pop();
    arriba.push(q);
  }
  return [...abajo.slice(0, -1), ...arriba.slice(0, -1)];
}

// =====================================================================
// Entorno: acceso, portal, valle agrícola, río y carretera
// =====================================================================
via('Acceso', 'acceso', 12, curva([[470, 0], [560, 6], [660, 30], [780, 46], [930, 54], [1100, 58], [1255, 60]], 10));
via('Carretera', 'carretera', 14, [[1255, -2600], [1255, 2600]]);
hitos.push({ tipo: 'portal', nombre: 'Ingreso', pos: [452, 0], dir: [1, 0], ancho: 30 });

const rio = [];
for (let z = -3200; z <= 3200; z += 25) rio.push([800 + 50 * Math.sin(z / 260) + 22 * Math.sin(z / 97), z]);

// =====================================================================
// Bosques y arborización (el visor quita los árboles que caen en lotes o vías)
// =====================================================================
bosques.push({
  tipo: 'bosque',
  densidad: 1,
  poligono: R([[-492, -606], [-150, -606], [-60, -470], [120, -352], [380, -272], [600, -218], [640, -130], [590, -46], [-488, -46], [-488, -283], [-492, -283]]),
});
bosques.push({ tipo: 'parque', densidad: 0.45, poligono: R(laguna) });
for (const p of parques.filter((p) => p.tipo === 'plaza')) bosques.push({ tipo: 'plaza', densidad: 0.35, poligono: p.poligono });
const riberaO = rio.map(([x, z]) => [x - 75, z]);
const riberaE = rio.map(([x, z]) => [x + 60, z]).reverse();
bosques.push({ tipo: 'ribera', densidad: 0.9, poligono: R([...riberaO, ...riberaE].filter((_, i) => i % 2 === 0)) });

// =====================================================================
// Etapas y zonas
// =====================================================================
const etapas = [
  { id: 1, nombre: 'Etapa 1', estado: 'venta', poligono: [[-563, -607], [-128, -607], [-128, -283], [-489, -283], [-489, -8], [-563, -8]] },
  { id: 2, nombre: 'Etapa 2', estado: 'proximamente', poligono: rect(-563, xs[5] - 5, 11, 401) },
  { id: 3, nombre: 'Etapa 3', estado: 'proximamente', poligono: rect(xs[5] + 5, xs[10] - 5, 11, 401) },
  { id: 4, nombre: 'Etapa 4', estado: 'proximamente', poligono: rect(xs[10] + 5, xs[16] + 6, 11, 401) },
  { id: 5, nombre: 'Etapa 5', estado: 'proximamente', poligono: desplazar(bordeE5, -2) },
  { id: 6, nombre: 'Etapa 6', estado: 'proximamente', poligono: rect(-482, 447, -66, -11) },
].map((e) => ({ ...e, poligono: R(e.poligono), etiqueta: R([centroide(e.poligono)])[0] }));
// el rótulo de la etapa en venta va sobre sus lotes, no en medio del parque
{
  const ls = lotes.filter((l) => l.etapa === 1).map((l) => centroide(l.poligono));
  etapas[0].etiqueta = R([[ls.reduce((a, p) => a + p[0], 0) / ls.length, ls.reduce((a, p) => a + p[1], 0) / ls.length]])[0];
}
etapas[5].etiqueta = [260, -40];

const zonas = [
  { id: 'Z1', nombre: 'Zona 1', etapa: 1, poligono: rect(-561, -493, -603, -168), etiqueta: [-527, -385] },
  { id: 'Z2', nombre: 'Zona 2', etapa: 1, poligono: rect(-503, -122, -428, -285), etiqueta: [-262, -392] },
  { id: 'Z3', nombre: 'Zona 3', etapa: 1, poligono: rect(-561, -493, -168, -6), etiqueta: [-527, -88] },
].map((z) => ({ ...z, poligono: R(z.poligono), manzanas: [...new Set(lotes.filter((l) => l.zona === z.id).map((l) => l.manzana))] }));

// =====================================================================
// Vistas de calle (cámara a la altura de una persona)
// =====================================================================
const vista = (id, nombre, etapa, pos, dir) => vistas.push({ id, nombre, etapa, pos: R([pos])[0], dir: unitario(dir) });
vista('v1', 'Zona 1 · Vía Oeste', 1, [-555, -600], [0.3, 1]);
vista('v2', 'Zona 1 · Calle 1', 1, [-498, -445], [-0.45, 1]);
vista('v3', 'Zona 2 · Calle', 1, [-498, -340], [1, 0.12]);
vista('v4', 'Zona 2 · Plaza', 1, [-362, -340], [0.05, -1]);
vista('v5', 'Zona 2 · Remate', 1, [-228, -340], [1, -0.08]);
vista('v6', 'Zona 3', 1, [-498, -165], [-0.4, 1]);
vista('v7', 'Anfiteatro', 1, [-330, -446], [0, -1]);
vista('v8', 'Av. Principal', 6, [250, 0], [-1, 0.02]);
vista('v9', 'Parque de la Laguna', 4, [xs[12], 135], [0.05, -1]);
const tv = (tMin + tMax) / 2;
vista('v10', 'Alameda curva', 5, P(RAD[6], tv), [-Math.sin(tv), Math.cos(tv)]);
vista('v11', 'Ingreso', null, [500, 2], [-1, 0]);

// =====================================================================
const todos = etapas.flatMap((e) => e.poligono);
const datos = {
  proyecto: {
    nombre: 'Desertia',
    lema: 'Tierra nueva',
    ubicacion: 'La Joya, Arequipa',
    moneda: 'USD',
    fechas: { geometria: '2026-11-18', catalogo: '2026-12-02' },
    nota: 'Datos de EJEMPLO generados por scripts/generar-lotes.mjs',
  },
  limites: limites(todos),
  entorno: { valle: [600, 1230], alturaValle: -18, rio: { ancho: 24, puntos: R(rio) } },
  etapas,
  zonas,
  manzanas,
  lotes,
  vias,
  parques,
  bosques,
  hitos,
  vistas,
};

// Dos archivos: la geometría (cambia poco) y el inventario (estado y precio, cambia a diario).
// El inventario va en CSV con punto y coma para abrirlo y guardarlo directo desde Excel.
const geometria = { ...datos, lotes: lotes.map(({ estado, precio, ...resto }) => resto) };
const csv = ['id;estado;precio', ...lotes.filter((l) => l.estado !== 'proximamente').map((l) => `${l.id};${l.estado};${l.precio ?? ''}`)].join('\n');
mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/masterplan.json', import.meta.url), JSON.stringify(geometria));
writeFileSync(new URL('../public/data/inventario.csv', import.meta.url), csv + '\n');
const porEtapa = {};
for (const l of lotes) porEtapa[l.etapa] = (porEtapa[l.etapa] ?? 0) + 1;
const e1 = {};
for (const l of lotes.filter((l) => l.etapa === 1)) e1[l.estado] = (e1[l.estado] ?? 0) + 1;
console.log(`masterplan.json + inventario.csv: ${lotes.length} lotes · ${manzanas.length} manzanas · ${vias.length} vías`);
console.log('lotes por etapa', porEtapa, '· etapa 1', e1);
