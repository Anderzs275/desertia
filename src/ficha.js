// Ficha del lote: datos, simulador de financiamiento, plano con cotas,
// y la hoja imprimible (Guardar como PDF desde el diálogo de impresión).
import { CONFIG, NOMBRE_ESTADO, enlaceWhatsApp, mensajeLote, formatoUSD, num, enSoles } from './config.js';
import { centroide, marcoLote } from './geo.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function cuota(precio, inicial, plazo) {
  const f = CONFIG.financiamiento;
  const saldo = Math.max(0, precio - inicial);
  const i = f.interesMensual;
  const base = i > 0 ? (saldo * i) / (1 - Math.pow(1 + i, -plazo)) : saldo / plazo;
  return Math.ceil(base) + f.gastoSocial;
}

// Plano del lote en SVG, con el frente abajo y la medida de cada lado.
export function planoLote(lote, { ancho = 320, alto = 250 } = {}) {
  const m = marcoLote(lote);
  const p0 = lote.poligono[0];
  const local = lote.poligono.map(([x, z]) => {
    const dx = x - p0[0];
    const dz = z - p0[1];
    return [dx * m.ux + dz * m.uz, -(dx * m.ix + dz * m.iz)];
  });
  const xs = local.map((p) => p[0]);
  const ys = local.map((p) => p[1]);
  const pad = 46;
  const w = Math.max(...xs) - Math.min(...xs);
  const h = Math.max(...ys) - Math.min(...ys);
  const k = Math.min((ancho - pad * 2) / w, (alto - pad * 2) / h);
  const ox = (ancho - w * k) / 2 - Math.min(...xs) * k;
  const oy = (alto - h * k) / 2 - Math.min(...ys) * k;
  const P = local.map(([x, y]) => [ox + x * k, oy + y * k]);
  const [cx, cy] = centroide(P);
  let cotas = '';
  for (let i = 0; i < P.length; i++) {
    const a = P[i];
    const b = P[(i + 1) % P.length];
    const lm = Math.hypot(lote.poligono[(i + 1) % P.length][0] - lote.poligono[i][0], lote.poligono[(i + 1) % P.length][1] - lote.poligono[i][1]);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    let nx = -dy / l;
    let ny = dx / l;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if ((mx + nx - cx) ** 2 + (my + ny - cy) ** 2 < (mx - cx) ** 2 + (my - cy) ** 2) {
      nx = -nx;
      ny = -ny;
    }
    const d = 14;
    const a2 = [a[0] + nx * d, a[1] + ny * d];
    const b2 = [b[0] + nx * d, b[1] + ny * d];
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    const tx = mx + nx * 27;
    const ty = my + ny * 27;
    cotas += `<line x1="${a2[0]}" y1="${a2[1]}" x2="${b2[0]}" y2="${b2[1]}" class="cota"/>`;
    for (const q of [a, b]) cotas += `<line x1="${q[0] + nx * 6}" y1="${q[1] + ny * 6}" x2="${q[0] + nx * 19}" y2="${q[1] + ny * 19}" class="cota"/>`;
    cotas += `<text x="${tx}" y="${ty}" transform="rotate(${ang} ${tx} ${ty})" class="cota-txt">${num.format(lm)} m</text>`;
  }
  // flecha al norte (el norte del plano es -z)
  const nx = -m.uz;
  const ny = m.iz;
  const nl = Math.hypot(nx, ny) || 1;
  const ax = ancho - 26;
  const ay = 28;
  const norte = `<g class="norte"><line x1="${ax - (nx / nl) * 12}" y1="${ay - (ny / nl) * 12}" x2="${ax + (nx / nl) * 12}" y2="${ay + (ny / nl) * 12}"/><circle cx="${ax + (nx / nl) * 12}" cy="${ay + (ny / nl) * 12}" r="2.6"/><text x="${ax + (nx / nl) * 22}" y="${ay + (ny / nl) * 22}">N</text></g>`;
  const frente = `<text x="${(P[0][0] + P[1][0]) / 2}" y="${Math.max(P[0][1], P[1][1]) - 8}" class="frente-txt">FRENTE</text>`;
  return `<svg viewBox="0 0 ${ancho} ${alto}" class="plano-lote" role="img" aria-label="Plano del lote ${esc(lote.id)}">
    <polygon points="${P.map((p) => p.join(',')).join(' ')}" class="lote-forma"/>
    ${cotas}${frente}${norte}
    <text x="${cx}" y="${cy - 4}" class="lote-num">${lote.numero}</text>
    <text x="${cx}" y="${cy + 14}" class="lote-area">${num.format(lote.area)} m²</text>
  </svg>`;
}

function etiquetasLote(l) {
  const t = [];
  if (l.frenteA === 'Avenida' || l.frenteA === 'Vía principal') t.push(`Frente a ${l.frenteA === 'Avenida' ? 'avenida' : 'vía principal'}`);
  if (l.frenteA === 'Parque') t.push('Frente a parque');
  if (l.esquina) t.push('Esquina');
  if (l.construida) t.push('Con vivienda referencial');
  return t;
}

export function htmlFicha(l, { zona, etapa, puedeCalle }) {
  const enVenta = l.estado !== 'proximamente';
  const f = CONFIG.financiamiento;
  const vendible = l.estado === 'disponible' || l.estado === 'consultar' || l.estado === 'separado';
  const fin = vendible && l.precio
    ? `<section class="financia" aria-label="Simulador de financiamiento">
        <h3>Financiamiento directo</h3>
        <label class="campo"><span>Inicial <output data-o="inicial"></output></span>
          <input type="range" data-f="inicial" min="${f.inicialMinima}" max="${Math.max(f.inicialMinima, Math.floor((l.precio * 0.8) / 500) * 500)}" step="500" value="${f.inicialMinima}">
        </label>
        <div class="segmentado" role="radiogroup" aria-label="Número de cuotas">
          ${f.plazos.map((p) => `<button type="button" role="radio" data-plazo="${p}" aria-checked="${p === f.plazoSugerido}">${p} cuotas</button>`).join('')}
        </div>
        <p class="resultado" data-o="resultado"></p>
        <p class="nota">Incluye gasto social de ${formatoUSD.format(f.gastoSocial)} por cuota. Montos referenciales: el cronograma final lo entrega ${esc(CONFIG.nombre)}.</p>
      </section>`
    : '';
  const precio = !enVenta
    ? `<p class="precio-grande apagado">Precio por anunciar</p>`
    : l.estado === 'vendido'
      ? `<p class="precio-grande apagado">Lote vendido</p>`
      : !l.precio
        ? `<p class="precio-grande apagado">Precio a consultar</p>`
        : `<p class="precio-grande">Precio contado ${formatoUSD.format(l.precio)}</p><p class="precio-m2">${[enSoles(l.precio), `${formatoUSD.format(Math.round(l.precio / l.area))}/m²`].filter(Boolean).join(' · ')}</p>`;
  const cta = !enVenta
    ? 'Quiero que me avisen'
    : l.estado === 'vendido'
      ? 'Pedir lotes similares'
      : 'Consultar por WhatsApp';
  return `
    <button type="button" class="btn-linea" data-accion="cerrar">Cerrar ficha</button>
    <h2 class="titulo-lote">Lote ${esc(l.id)}</h2>
    <span class="chip-estado estado-${l.estado}"><i></i>${NOMBRE_ESTADO[l.estado]}</span>
    <dl class="datos-lote">
      <div><dt>Manzana</dt><dd>${esc(l.manzana)}</dd></div>
      <div><dt>Área referencial</dt><dd>${num.format(l.area)} m²</dd></div>
      <div><dt>${zona ? 'Zona' : 'Etapa'}</dt><dd>${esc(zona ? `${zona.nombre} · ${etapa.nombre}` : etapa.nombre)}</dd></div>
      <div><dt>Medidas</dt><dd>${num.format(l.frente)} × ${num.format(l.fondo)} m</dd></div>
    </dl>
    ${precio}
    <div class="chips">${etiquetasLote(l).map((t) => `<span class="chip">${t}</span>`).join('')}</div>
    ${fin}
    <figure class="plano">
      <figcaption>Plano referencial · Cotas en metros</figcaption>
      ${planoLote(l)}
    </figure>
    <p class="nota">Confirma disponibilidad, área y condiciones con ${esc(CONFIG.nombre)}. Inventario según corte publicado.</p>
    <div class="acciones-ficha">
      ${puedeCalle ? '<button type="button" class="btn-linea" data-accion="calle">Ver desde la calle</button>' : ''}
      <button type="button" class="btn-linea" data-accion="pdf">Descargar ficha (PDF)</button>
      <button type="button" class="btn-linea" data-accion="compartir">Compartir lote</button>
      <button type="button" class="btn-cta" data-accion="contacto">${enVenta && l.estado !== 'vendido' ? 'Quiero que me contacten' : 'Déjanos tus datos'}</button>
      <a class="btn-linea btn-wa" data-accion="whatsapp" target="_blank" rel="noopener" href="${enlaceWhatsApp(mensajeLote(l))}">${cta}</a>
    </div>`;
}

// Conecta el simulador: actualiza la cuota y el mensaje de WhatsApp.
// alUsar se llama una sola vez, la primera vez que la persona mueve el simulador.
export function montarFinanciamiento(raiz, l, alUsar = () => {}) {
  const rango = raiz.querySelector('[data-f="inicial"]');
  if (!rango) return () => null;
  let plazo = CONFIG.financiamiento.plazoSugerido;
  let usado = false;
  const usar = () => {
    if (usado) return;
    usado = true;
    alUsar();
  };
  const pintar = () => {
    const inicial = Number(rango.value);
    const c = cuota(l.precio, inicial, plazo);
    raiz.querySelector('[data-o="inicial"]').textContent = formatoUSD.format(inicial);
    raiz.querySelector('[data-o="resultado"]').innerHTML = `Desde <b>${formatoUSD.format(inicial)}</b> inicial + <b>${plazo} cuotas</b> de <b>${formatoUSD.format(c)}</b>`;
    const wa = raiz.querySelector('[data-accion="whatsapp"]');
    wa.href = enlaceWhatsApp(mensajeLote(l, ` Me interesa financiar con ${formatoUSD.format(inicial)} de inicial en ${plazo} cuotas.`));
  };
  rango.addEventListener('input', pintar);
  rango.addEventListener('change', usar);
  raiz.querySelector('.segmentado').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-plazo]');
    if (!b) return;
    plazo = Number(b.dataset.plazo);
    for (const x of raiz.querySelectorAll('[data-plazo]')) x.setAttribute('aria-checked', String(x === b));
    pintar();
    usar();
  });
  pintar();
  return () => ({ inicial: Number(rango.value), plazo, cuota: cuota(l.precio, Number(rango.value), plazo) });
}

export function htmlImpresion(l, { zona, etapa, imagen, plan, url }) {
  const fecha = new Date().toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
  return `
    <header class="imp-cab">
      <div><strong>${esc(CONFIG.nombre)}</strong><span>${esc(CONFIG.lema)} · ${esc(CONFIG.ubicacion)}</span></div>
      <span>Ficha de lote · ${fecha}</span>
    </header>
    <h1>Lote ${esc(l.id)} <small>${NOMBRE_ESTADO[l.estado]}</small></h1>
    <div class="imp-cuerpo">
      <div>
        <table>
          <tr><th>Manzana</th><td>${esc(l.manzana)}</td></tr>
          <tr><th>${zona ? 'Zona' : 'Etapa'}</th><td>${esc(zona ? `${zona.nombre} · ${etapa.nombre}` : etapa.nombre)}</td></tr>
          <tr><th>Área referencial</th><td>${num.format(l.area)} m²</td></tr>
          <tr><th>Medidas</th><td>${num.format(l.frente)} × ${num.format(l.fondo)} m</td></tr>
          ${l.precio && l.estado !== 'vendido' ? `<tr><th>Precio contado</th><td>${formatoUSD.format(l.precio)} (${[enSoles(l.precio), `${formatoUSD.format(Math.round(l.precio / l.area))}/m²`].filter(Boolean).join(' · ')})</td></tr>` : ''}
          ${plan ? `<tr><th>Financiamiento</th><td>${formatoUSD.format(plan.inicial)} inicial + ${plan.plazo} cuotas de ${formatoUSD.format(plan.cuota)}</td></tr>` : ''}
          <tr><th>Características</th><td>${etiquetasLote(l).join(' · ') || '—'}</td></tr>
        </table>
        <div class="imp-plano">${planoLote(l, { ancho: 360, alto: 300 })}</div>
      </div>
      ${imagen ? `<img src="${imagen}" alt="Vista 3D referencial del lote ${esc(l.id)}">` : ''}
    </div>
    <p class="imp-nota">Imágenes, áreas y precios referenciales, sujetos a confirmación con ${esc(CONFIG.nombre)}. Inventario según el corte publicado. Ver en línea: ${esc(url)}</p>`;
}
