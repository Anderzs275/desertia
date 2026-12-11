// Interfaz: navegación Master plan → Etapa → Zona → Lote, panel de Vistas/Filtros,
// ficha del lote, vistas de calle, menú, información y enlaces directos.
// Funciona igual con la vista 3D o la 2D: solo usa su interfaz común.
import { CONFIG, ESTADOS, NOMBRE_ESTADO, formatoUSD, num, enlaceWhatsApp } from './config.js';
import { htmlFicha, htmlImpresion, montarFinanciamiento, cuota } from './ficha.js';
import { dentro, desplazar } from './geo.js';
import { registrar } from './analitica.js';
import { iniciarContactos } from './contactos.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const MAX_LISTA = 120;
const movil = () => matchMedia('(max-width: 760px)').matches;

export function iniciarUI(datos, vista, { es3D }) {
  const html = document.documentElement;
  const lotes = datos.lotes;
  const porId = new Map(lotes.map((l) => [l.id, l]));
  const etapaDe = (id) => datos.etapas.find((e) => e.id === id);
  const zonaDe = (id) => datos.zonas.find((z) => z.id === id);
  const mini = vista.miniaturas ?? { etapas: {}, zonas: {}, vistas: {} };
  const lotesVenta = lotes.filter((l) => l.estado !== 'proximamente');
  const etapasVenta = datos.etapas.filter((e) => e.estado === 'venta');
  const etapasProx = datos.etapas.filter((e) => e.estado !== 'venta');
  const estado = { nivel: { tipo: 'master' }, lote: null, tab: 'vistas', calle: false, vistasCalle: false, plan: null };

  // ---------- utilidades de texto ----------
  function resumen(ls) {
    const r = { disponible: 0, separado: 0, vendido: 0, consultar: 0, total: ls.length };
    for (const l of ls) if (l.estado in r) r[l.estado]++;
    const precios = ls.filter((l) => l.precio && l.estado !== 'vendido').map((l) => l.precio);
    const disp = ls.filter((l) => l.estado === 'disponible').map((l) => l.precio);
    r.min = precios.length ? Math.min(...precios) : null;
    r.max = precios.length ? Math.max(...precios) : null;
    r.desde = disp.length ? Math.min(...disp) : null;
    return r;
  }
  const conteo = (r) =>
    [r.disponible && `${r.disponible} disponibles`, r.separado && `${r.separado} separados`, r.vendido && `${r.vendido} vendidos`].filter(Boolean).join(' · ');
  const rango = (r) => (r.min ? `${formatoUSD.format(r.min)} – ${formatoUSD.format(r.max)}` : '');
  // clave = 'zonas:Z1': si la miniatura aún se está generando, el hueco se completa al llegar
  const img = (src, alt, clase = '', clave = '') =>
    src
      ? `<img class="${clase}" src="${src}" alt="${esc(alt)}">`
      : `<div class="${clase} img-vacia" aria-hidden="true"${clave ? ` data-mini="${clave}" data-alt="${esc(alt)}"` : ''}></div>`;
  vista.alMiniatura = (clave, src) => {
    for (const hueco of document.querySelectorAll(`[data-mini="${clave}"]`)) {
      const im = document.createElement('img');
      im.className = hueco.className.replace('img-vacia', '').trim();
      im.src = src;
      im.alt = hueco.dataset.alt;
      hueco.replaceWith(im);
    }
  };
  const listaNombres = (arr) => (arr.length < 2 ? arr.join('') : `${arr.slice(0, -1).join(', ')} y ${arr.at(-1)}`);
  const textoBanda = () => {
    const venta = etapasVenta.map((e) => e.id);
    const prox = etapasProx.map((e) => e.id);
    const ventaTxt = `${venta.length > 1 ? 'Etapas' : 'Etapa'} ${listaNombres(venta.map(String))} en venta`;
    if (!prox.length) return ventaTxt;
    const consecutivas = prox.every((n, i) => i === 0 || n === prox[i - 1] + 1);
    return `${ventaTxt} · ${prox.length > 1 ? `Etapas ${consecutivas ? `${prox[0]} a ${prox.at(-1)}` : listaNombres(prox.map(String))}` : `Etapa ${prox[0]}`} próximamente`;
  };
  // "2026-11-18" es un día de calendario: leído como fecha UTC, en Perú saldría el día anterior
  const fecha = (iso, conHora = false) => {
    if (!iso) return '';
    const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(iso);
    const opciones = conHora && !soloDia ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' };
    return new Date(iso).toLocaleString('es-PE', soloDia ? { ...opciones, timeZone: 'UTC' } : opciones);
  };
  const textoFechas = () => {
    const f = datos.proyecto.fechas ?? {};
    return [
      f.geometria && `Geometría CAD ${fecha(f.geometria)}`,
      f.catalogo && `Catálogo ${fecha(f.catalogo)}`,
      datos.inventarioFallo ? 'Inventario no disponible' : f.inventario && `Inventario al ${fecha(f.inventario, true)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const pieDatos = () => {
    const t = textoFechas();
    return `<p class="pie-datos">${t}${t.endsWith('.') ? '' : '.'} Confirma la disponibilidad con un asesor.</p>
      <div class="leyenda leyenda-panel">${ESTADOS.map((e) => `<span class="estado-${e}"><i></i>${NOMBRE_ESTADO[e]}</span>`).join('')}</div>`;
  };
  const vistasEn = (filtro) => datos.vistas.filter(filtro);
  const galeria = (titulo, vs) =>
    vs.length && es3D
      ? `<h3 class="sub-titulo">${esc(titulo)}</h3>
        <div class="galeria">${vs
          .map((v) => `<button type="button" class="foto" data-vista="${v.id}">${img(mini.vistas[v.id], v.nombre, '', `vistas:${v.id}`)}<span>${esc(v.nombre)}</span></button>`)
          .join('')}</div>`
      : '';

  // ---------- encabezado, banda, leyenda ----------
  for (const [k, v] of Object.entries(CONFIG.colores)) html.style.setProperty(`--${k}`, v);
  $('#logo-nombre').textContent = CONFIG.nombre;
  $('#logo-lema').textContent = CONFIG.lema;
  document.title = `${CONFIG.nombre} · Masterplan`;
  $('#banda').textContent = textoBanda();
  const conteoVenta = resumen(lotesVenta);
  $('#leyenda').innerHTML = ESTADOS.map((e) => `<span class="estado-${e}"><i></i>${NOMBRE_ESTADO[e]}</span>`).join('');
  for (const b of document.querySelectorAll('.solo-3d')) b.hidden = !es3D;
  const abrirContacto = iniciarContactos();

  // ---------- panel: Vistas ----------
  const secVistas = $('#sec-vistas');
  function tarjetaEtapa(e) {
    const ls = lotes.filter((l) => l.etapa === e.id);
    if (e.estado === 'venta') {
      const r = resumen(ls);
      return `<article class="tarjeta">
        ${img(mini.etapas[e.id], `Vista de ${e.nombre}`, 'tarjeta-img')}
        <div class="tarjeta-txt">
          <h3><span class="display">${esc(e.nombre)}</span> <em class="badge">En venta</em></h3>
          <p>${conteo(r)}</p><p class="tenue">${rango(r)}</p>
          <button type="button" class="btn-pildora" data-ir="etapa:${e.id}">Ver etapa</button>
        </div></article>`;
    }
    return `<article class="tarjeta bloqueada">
      ${img(mini.etapas[e.id], `Vista de ${e.nombre}`, 'tarjeta-img')}
      <div class="tarjeta-txt">
        <h3><span class="display">${esc(e.nombre)}</span> <em class="badge tenue">Próximamente</em></h3>
        <p class="tenue">${ls.length} lotes planificados</p>
        <div class="fila-botones">
          <button type="button" class="btn-pildora" data-ir="etapa:${e.id}">Explorar</button>
          <a class="btn-pildora btn-acento" target="_blank" rel="noopener" href="${enlaceWhatsApp(`Hola, quiero que me avisen cuando salga la ${e.nombre} de ${CONFIG.nombre}.`)}">Avísame</a>
        </div>
      </div></article>`;
  }
  function tarjetaZona(z) {
    const r = resumen(lotes.filter((l) => l.zona === z.id));
    return `<article class="tarjeta">
      ${img(mini.zonas[z.id], `Vista de ${z.nombre}`, 'tarjeta-img alta', `zonas:${z.id}`)}
      <div class="tarjeta-txt">
        <h3>${esc(z.nombre)}</h3>
        <p class="tenue">Manzanas ${z.manzanas.join(' / ')}</p>
        <p>${r.disponible} disponibles${r.desde ? ` · desde ${formatoUSD.format(r.desde)}` : ''}</p>
        <p class="tenue">${rango(r)}</p>
        <button type="button" class="btn-pildora" data-ir="zona:${z.id}">Ver zona</button>
      </div></article>`;
  }
  function renderVistas() {
    const n = estado.nivel;
    if (n.tipo === 'master') {
      secVistas.innerHTML = `
        <figure class="hero">${img(mini.master, 'Vista aérea del masterplan')}</figure>
        <h2 class="titulo">Master plan</h2>
        <p class="tenue">${esc(CONFIG.lema)} · ${esc(CONFIG.ubicacion)}</p>
        <p class="destacado">${esc(textoBanda())}</p>
        <div class="tarjetas">${datos.etapas.map(tarjetaEtapa).join('')}</div>
        <button type="button" class="btn-cta" data-accion="contacto">Quiero que me contacten</button>
        ${galeria('Vistas destacadas', vistasEn((v) => v.etapa === null || v.etapa === etapasVenta[0]?.id).slice(0, 6))}
        ${pieDatos()}`;
    } else if (n.tipo === 'etapa') {
      const e = etapaDe(n.id);
      const ls = lotes.filter((l) => l.etapa === e.id);
      const r = resumen(ls);
      const zonas = datos.zonas.filter((z) => z.etapa === e.id);
      secVistas.innerHTML = `
        <figure class="hero">${img(mini.etapas[e.id], `Vista de ${e.nombre}`)}</figure>
        <h2 class="titulo"><span class="display">${esc(e.nombre)}</span> <em class="badge${e.estado === 'venta' ? '' : ' tenue'}">${e.estado === 'venta' ? 'En venta' : 'Próximamente'}</em></h2>
        ${
          e.estado === 'venta'
            ? `<p>${conteo(r)}</p><p class="tenue">${rango(r)}</p>`
            : `<p class="tenue">Esta etapa aún no está a la venta: ${ls.length} lotes planificados. Las viviendas que ves son referenciales.</p>
               <a class="btn-cta" target="_blank" rel="noopener" href="${enlaceWhatsApp(`Hola, quiero que me avisen cuando salga la ${e.nombre} de ${CONFIG.nombre}.`)}">Quiero que me avisen</a>`
        }
        ${zonas.length ? `<div class="tarjetas">${zonas.map(tarjetaZona).join('')}</div>` : ''}
        ${galeria(`Vistas · ${e.nombre}`, vistasEn((v) => v.etapa === e.id))}
        ${pieDatos()}`;
    } else {
      const z = zonaDe(n.id);
      const e = etapaDe(z.etapa);
      const ls = lotes.filter((l) => l.zona === z.id);
      const r = resumen(ls);
      const area = desplazar(z.poligono, 40);
      secVistas.innerHTML = `
        <button type="button" class="volver" data-ir="etapa:${e.id}">‹ ${esc(e.nombre)}</button>
        <div class="zona-cab">
          ${img(mini.zonas[z.id], `Vista de ${z.nombre}`, 'zona-img', `zonas:${z.id}`)}
          <div>
            <h2 class="titulo">${esc(z.nombre)}</h2>
            <p class="tenue">Manzanas ${z.manzanas.join(' / ')}</p>
            <p>${conteo(r)}</p>
            <p class="tenue">${rango(r)}</p>
          </div>
        </div>
        <h3 class="sub-titulo">Lotes de la zona</h3>
        <div class="tablero">${z.manzanas
          .map((mz) => {
            const del = ls.filter((l) => l.manzana === mz).sort((a, b) => a.numero - b.numero);
            return `<div class="mz"><h4>Manzana ${esc(mz)}</h4><div class="celdas">${del
              .map(
                (l) =>
                  `<button type="button" class="celda estado-${l.estado}${filtroActivo() && !coincide(l) ? ' apagada' : ''}" data-lote="${l.id}" title="Lote ${l.id} · ${num.format(l.area)} m² · ${NOMBRE_ESTADO[l.estado]}${l.precio && l.estado !== 'vendido' ? ` · ${formatoUSD.format(l.precio)}` : ''}">${l.numero}</button>`,
              )
              .join('')}</div></div>`;
          })
          .join('')}</div>
        ${galeria(`Vistas · ${z.nombre}`, vistasEn((v) => v.etapa === z.etapa && dentro(v.pos, area)))}
        ${pieDatos()}`;
    }
    secVistas.scrollTop = 0;
  }
  secVistas.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ir],[data-lote],[data-vista],[data-accion="contacto"]');
    if (!b) return;
    if (b.dataset.accion === 'contacto') abrirContacto({ origen: 'panel' });
    else if (b.dataset.ir) {
      const [tipo, id] = b.dataset.ir.split(':');
      irA({ tipo, id: tipo === 'etapa' ? Number(id) : id });
    } else if (b.dataset.lote) seleccionar(porId.get(b.dataset.lote));
    else if (b.dataset.vista) entrarVista(datos.vistas.find((v) => v.id === b.dataset.vista));
  });

  // ---------- navegación ----------
  function marcarNivel() {
    const n = estado.nivel;
    html.dataset.nivel = n.tipo;
    const etapaActual = n.tipo === 'etapa' ? etapaDe(n.id) : n.tipo === 'zona' ? etapaDe(zonaDe(n.id).etapa) : null;
    html.dataset.venta = etapaActual?.estado === 'venta' ? 'si' : 'no';
    const volver = $('#btn-master');
    volver.hidden = n.tipo === 'master';
    volver.querySelector('span').textContent = n.tipo === 'zona' ? etapaDe(zonaDe(n.id).etapa).nombre : 'Master plan';
  }
  function irA(nivel, { volar = true } = {}) {
    if (estado.calle) salirCalle();
    if (estado.lote) cerrarFicha({ conservarHash: true });
    estado.nivel = nivel;
    marcarNivel();
    if (nivel.tipo !== 'master') registrar(`ver_${nivel.tipo}`, { [nivel.tipo]: String(nivel.id) });
    vista.irA(nivel, { volar });
    setVistasCalle(nivel.tipo !== 'master');
    renderVistas();
    if (estado.tab !== 'vistas') mostrarTab('vistas');
    ocultarTarjetaZona();
    actualizarHash();
  }
  $('#btn-master').addEventListener('click', () => {
    const n = estado.nivel;
    irA(n.tipo === 'zona' ? { tipo: 'etapa', id: zonaDe(n.id).etapa } : { tipo: 'master' });
  });
  $('#logo').addEventListener('click', (ev) => {
    ev.preventDefault();
    irA({ tipo: 'master' });
  });
  vista.alClickEtapa = (id) => irA({ tipo: 'etapa', id });
  vista.alClickZona = (id) => irA({ tipo: 'zona', id });

  function actualizarHash() {
    const n = estado.nivel;
    const h = estado.lote ? `#lote-${estado.lote.id}` : n.tipo === 'etapa' ? `#etapa-${n.id}` : n.tipo === 'zona' ? `#zona-${n.id}` : '';
    history.replaceState(null, '', h || location.pathname + location.search);
  }

  // ---------- pestañas ----------
  function mostrarTab(tab) {
    estado.tab = tab;
    for (const b of document.querySelectorAll('[role="tab"]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    if (estado.lote) return;
    $('#sec-vistas').hidden = tab !== 'vistas';
    $('#sec-filtros').hidden = tab !== 'filtros';
    $('#panel .panel-cuerpo').scrollTop = 0;
  }
  for (const b of document.querySelectorAll('[role="tab"]')) {
    b.addEventListener('click', () => {
      if (estado.lote) cerrarFicha();
      mostrarTab(b.dataset.tab);
      abrirPanel(true);
    });
  }

  // ---------- filtros ----------
  const f = { estados: new Set(ESTADOS), zona: '', area: 0, precio: Infinity, ubic: new Set(), orden: 'codigo' };
  const areas = lotesVenta.map((l) => l.area);
  const precios = lotesVenta.filter((l) => l.precio).map((l) => l.precio);
  // si no hay lotes con área o precio (p. ej. inventario vacío) el control se oculta
  const aMin = areas.length ? Math.floor(Math.min(...areas) / 10) * 10 : 0;
  const aMax = areas.length ? Math.ceil(Math.max(...areas) / 10) * 10 : 0;
  const pMin = precios.length ? Math.floor(Math.min(...precios) / 1000) * 1000 : 0;
  const pMax = precios.length ? Math.ceil(Math.max(...precios) / 1000) * 1000 : 0;
  $('#f-area').closest('.campo').hidden = aMax <= aMin;
  $('#f-precio').closest('.campo').hidden = pMax <= pMin;
  f.area = aMin;
  f.precio = pMax;
  const chips = $('#chips-estado');
  chips.innerHTML = ESTADOS.map(
    (e) => `<button type="button" class="chip-filtro estado-${e}" data-estado="${e}" aria-pressed="true"><i></i>${NOMBRE_ESTADO[e]}<b>${conteoVenta[e]}</b></button>`,
  ).join('');
  chips.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-estado]');
    if (!b) return;
    const e = b.dataset.estado;
    f.estados.has(e) ? f.estados.delete(e) : f.estados.add(e);
    b.setAttribute('aria-pressed', String(f.estados.has(e)));
    filtrar();
  });
  // ubicación: rasgos que suben el valor del lote; si se marcan varios, deben cumplirse todos
  const UBICACIONES = [
    { id: 'esquina', nombre: 'Esquina', cumple: (l) => !!l.esquina },
    { id: 'via', nombre: 'Vía principal', cumple: (l) => l.frenteA === 'Vía principal' || l.frenteA === 'Avenida' },
    { id: 'parque', nombre: 'Frente a parque', cumple: (l) => l.frenteA === 'Parque' },
  ].filter((u) => lotesVenta.some(u.cumple));
  const porUbic = new Map(UBICACIONES.map((u) => [u.id, u]));
  const chipsUbic = $('#chips-ubicacion');
  $('#grupo-ubicacion').hidden = !UBICACIONES.length;
  chipsUbic.innerHTML = UBICACIONES.map(
    (u) =>
      `<button type="button" class="chip-filtro" data-ubic="${u.id}" aria-pressed="false">${u.nombre}<b>${lotesVenta.filter((l) => l.estado === 'disponible' && u.cumple(l)).length}</b></button>`,
  ).join('');
  chipsUbic.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ubic]');
    if (!b) return;
    const u = b.dataset.ubic;
    f.ubic.has(u) ? f.ubic.delete(u) : f.ubic.add(u);
    b.setAttribute('aria-pressed', String(f.ubic.has(u)));
    filtrar();
  });
  const selOrden = $('#f-orden');
  selOrden.addEventListener('change', () => {
    f.orden = selOrden.value;
    filtrar();
  });
  // vendidos al final cuando se ordena por precio
  const precioOrden = (l, sinPrecio) => (l.estado === 'vendido' || !l.precio ? sinPrecio : l.precio);
  const ORDENES = {
    codigo: (a, b) => a.manzana.localeCompare(b.manzana) || a.numero - b.numero,
    'precio-asc': (a, b) => precioOrden(a, Infinity) - precioOrden(b, Infinity),
    'precio-desc': (a, b) => precioOrden(b, -Infinity) - precioOrden(a, -Infinity),
    'area-desc': (a, b) => b.area - a.area,
  };
  const { inicialMinima, plazoSugerido } = CONFIG.financiamiento;
  const cuotaRef = (l) => (l.precio > inicialMinima ? cuota(l.precio, inicialMinima, plazoSugerido) : null);
  const selZona = $('#f-zona');
  selZona.innerHTML = `<option value="">Todas las zonas</option>${datos.zonas.map((z) => `<option value="${z.id}">${esc(z.nombre)}</option>`).join('')}`;
  selZona.addEventListener('change', () => {
    f.zona = selZona.value;
    filtrar();
  });
  const rArea = $('#f-area');
  Object.assign(rArea, { min: aMin, max: aMax, step: 10, value: aMin });
  const rPrecio = $('#f-precio');
  Object.assign(rPrecio, { min: pMin, max: pMax, step: 500, value: pMax });
  const pintarRangos = () => {
    $('#o-area').textContent = `${num.format(f.area)} m²`;
    $('#o-precio').textContent = formatoUSD.format(f.precio);
  };
  rArea.addEventListener('input', () => {
    f.area = Number(rArea.value);
    pintarRangos();
    filtrar();
  });
  rPrecio.addEventListener('input', () => {
    f.precio = Number(rPrecio.value);
    pintarRangos();
    filtrar();
  });
  $('#btn-limpiar').addEventListener('click', () => {
    Object.assign(f, { estados: new Set(ESTADOS), zona: '', area: aMin, precio: pMax, ubic: new Set() });
    selZona.value = '';
    rArea.value = aMin;
    rPrecio.value = pMax;
    for (const b of chips.children) b.setAttribute('aria-pressed', 'true');
    for (const b of chipsUbic.children) b.setAttribute('aria-pressed', 'false');
    pintarRangos();
    filtrar();
  });
  const coincide = (l) =>
    f.estados.has(l.estado) &&
    (!f.zona || l.zona === f.zona) &&
    l.area >= f.area &&
    (!l.precio || l.estado === 'vendido' || l.precio <= f.precio) &&
    [...f.ubic].every((u) => porUbic.get(u).cumple(l));
  const filtroActivo = () => f.estados.size < ESTADOS.length || !!f.zona || f.area > aMin || f.precio < pMax || f.ubic.size > 0;
  const lista = $('#lista');
  function filtrar() {
    const activos = (f.estados.size < ESTADOS.length) + !!f.zona + (f.area > aMin) + (f.precio < pMax) + f.ubic.size;
    const res = lotesVenta.filter(coincide).sort((a, b) => ORDENES[f.orden](a, b) || ORDENES.codigo(a, b));
    vista.aplicarFiltro(activos ? new Set(res.map((l) => l.id)) : null);
    if (activos && estado.nivel.tipo === 'master' && etapasVenta.length) {
      estado.nivel = { tipo: 'etapa', id: etapasVenta[0].id };
      marcarNivel();
      vista.irA(estado.nivel);
      renderVistas();
      actualizarHash();
    }
    if (estado.nivel.tipo === 'zona') renderVistas();
    $('#btn-limpiar').hidden = !activos;
    $('#n-filtros').textContent = activos ? String(activos) : '';
    $('#n-resultados').textContent = `${res.length} ${res.length === 1 ? 'lote' : 'lotes'}`;
    lista.innerHTML =
      res
        .slice(0, MAX_LISTA)
        .map(
          (l) => {
            const c = l.estado !== 'vendido' && cuotaRef(l);
            const rasgos = UBICACIONES.filter((u) => u.cumple(l)).map((u) => u.nombre);
            return `<li><button type="button" data-lote="${l.id}" class="item estado-${l.estado}"${estado.lote?.id === l.id ? ' aria-current="true"' : ''}>
            <i></i><span class="item-id">${l.id}</span>
            <span class="item-datos"><span>${num.format(l.area)} m²</span>${rasgos.length ? `<small>${rasgos.join(' · ')}</small>` : ''}</span>
            <span class="item-precio">${l.estado === 'vendido' ? 'Vendido' : l.precio ? formatoUSD.format(l.precio) : '—'}${c ? `<small>≈ ${formatoUSD.format(c)}/mes</small>` : ''}</span></button></li>`;
          },
        )
        .join('') +
      (res.length > MAX_LISTA ? `<li class="mas">y ${res.length - MAX_LISTA} más · ajusta los filtros</li>` : '') +
      (res.length ? '' : '<li class="mas">Ningún lote coincide con los filtros.</li>');
  }
  lista.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-lote]');
    if (b) seleccionar(porId.get(b.dataset.lote));
  });

  // ---------- ficha ----------
  const secFicha = $('#sec-ficha');
  function seleccionar(lote, { volar = true } = {}) {
    if (!lote) return cerrarFicha();
    if (estado.calle) salirCalle();
    if (estado.nivel.tipo === 'master') {
      estado.nivel = lote.zona ? { tipo: 'zona', id: lote.zona } : { tipo: 'etapa', id: lote.etapa };
      marcarNivel();
      vista.irA(estado.nivel, { volar: false });
      setVistasCalle(true);
      renderVistas();
    }
    estado.lote = lote;
    rotuloAbrir();
    vista.seleccionar(lote);
    // primero se abre el panel: el encuadre usa el espacio que queda libre
    abrirPanel(true);
    if (volar) vista.enfocar(lote);
    const zona = lote.zona ? zonaDe(lote.zona) : null;
    secFicha.innerHTML = htmlFicha(lote, { zona, etapa: etapaDe(lote.etapa), puedeCalle: !!vista.verLoteDesdeCalle });
    estado.plan = montarFinanciamiento(secFicha, lote, () => registrar('simular_cuotas', { lote: lote.id, ...estado.plan() }));
    registrar('ver_lote', { lote: lote.id, estado: lote.estado, precio: lote.precio ?? undefined, zona: lote.zona ?? undefined });
    secFicha.hidden = false;
    $('#sec-vistas').hidden = $('#sec-filtros').hidden = true;
    secFicha.scrollTop = 0;
    $('#panel .panel-cuerpo').scrollTop = 0;
    actualizarHash();
    for (const b of document.querySelectorAll('[data-lote][aria-current]')) b.removeAttribute('aria-current');
    for (const b of document.querySelectorAll(`[data-lote="${lote.id}"]`)) b.setAttribute('aria-current', 'true');
  }
  function cerrarFicha({ conservarHash = false } = {}) {
    if (!estado.lote) return;
    estado.lote = null;
    rotuloAbrir();
    vista.seleccionar(null);
    secFicha.hidden = true;
    secFicha.innerHTML = '';
    mostrarTab(estado.tab);
    if (!conservarHash) actualizarHash();
    for (const b of document.querySelectorAll('[data-lote][aria-current]')) b.removeAttribute('aria-current');
  }
  secFicha.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-accion]');
    if (!b || !estado.lote) return;
    const l = estado.lote;
    const accion = b.dataset.accion;
    if (accion === 'cerrar') cerrarFicha();
    else if (accion === 'calle') {
      vista.verLoteDesdeCalle(l);
    } else if (accion === 'pdf') {
      registrar('descargar_ficha', { lote: l.id });
      imprimir(l);
    } else if (accion === 'contacto') {
      const plan = l.precio && l.estado !== 'vendido' ? estado.plan?.() : null;
      abrirContacto({ lote: l, plan, origen: 'ficha' });
    } else if (accion === 'compartir') {
      registrar('compartir_lote', { lote: l.id });
      compartir(`Lote ${l.id} · ${CONFIG.nombre}`, location.href);
    }
  });
  vista.alSeleccionar = (lote) => (lote ? seleccionar(lote) : cerrarFicha());

  async function compartir(titulo, url) {
    if (navigator.share) {
      try {
        return await navigator.share({ title: titulo, url });
      } catch (err) {
        if (err?.name === 'AbortError') return; // la persona cerró el menú de compartir
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      aviso('Enlace del lote copiado');
    } catch {
      // sin HTTPS o sin permiso no hay portapapeles: se muestra el enlace para copiarlo a mano
      prompt('Copia el enlace del lote:', url);
    }
  }

  function imprimir(l) {
    const hoja = $('#hoja-impresion');
    const imagen = vista.capturarLote?.(l) ?? null;
    hoja.innerHTML = htmlImpresion(l, {
      zona: l.zona ? zonaDe(l.zona) : null,
      etapa: etapaDe(l.etapa),
      imagen,
      plan: l.precio && l.estado !== 'vendido' ? estado.plan?.() : null,
      url: location.href,
    });
    const im = hoja.querySelector('img');
    const listo = () => setTimeout(() => print(), 60);
    if (im && !im.complete) im.addEventListener('load', listo, { once: true });
    else listo();
  }

  // ---------- pasar por un lote del panel lo marca en el mapa ----------
  let resaltado = null;
  const resaltar = (l) => {
    if (l === resaltado) return;
    resaltado = l;
    vista.resaltar?.(l);
  };
  const loteBajo = (ev) => {
    const b = ev.target.closest?.('[data-lote]');
    return b ? porId.get(b.dataset.lote) : null;
  };
  for (const cont of [secVistas, lista]) {
    cont.addEventListener('pointerover', (ev) => resaltar(loteBajo(ev)));
    cont.addEventListener('pointerleave', () => resaltar(null));
    cont.addEventListener('focusin', (ev) => resaltar(loteBajo(ev)));
    cont.addEventListener('focusout', () => resaltar(null));
  }

  // ---------- tooltip sobre lotes ----------
  const tip = $('#tooltip');
  let celdaMarcada = null;
  vista.alHover = (l, x, y) => {
    // el lote bajo el puntero también se marca en el tablero del panel
    const id = l?.id ?? null;
    if (id !== celdaMarcada) {
      for (const c of document.querySelectorAll('.resaltada')) c.classList.remove('resaltada');
      if (id) for (const c of document.querySelectorAll(`#panel [data-lote="${id}"]`)) c.classList.add('resaltada');
      celdaMarcada = id;
    }
    if (!l) return void (tip.hidden = true);
    tip.hidden = false;
    tip.innerHTML = `<b>Lote ${l.id}</b> · ${num.format(l.area)} m² · <span class="t-${l.estado}">${NOMBRE_ESTADO[l.estado]}</span>${l.precio && l.estado !== 'vendido' ? ` · ${formatoUSD.format(l.precio)}` : ''}`;
    tip.style.transform = `translate(${x + 14}px, ${y + 16}px)`;
  };

  // ---------- tarjeta flotante de zona (al pasar por la etiqueta del mapa) ----------
  const tarjetaFlot = $('#tarjeta-zona');
  let temporizador = null;
  function ocultarTarjetaZona() {
    clearTimeout(temporizador);
    tarjetaFlot.hidden = true;
  }
  vista.alHoverZona = (z) => {
    clearTimeout(temporizador);
    if (!z) {
      temporizador = setTimeout(() => {
        if (!tarjetaFlot.matches(':hover')) tarjetaFlot.hidden = true;
      }, 400);
      return;
    }
    const r = resumen(lotes.filter((l) => l.zona === z.id));
    tarjetaFlot.innerHTML = `${img(mini.zonas[z.id], `Vista de ${z.nombre}`, 'tz-img', `zonas:${z.id}`)}
      <div><strong>${esc(z.nombre)}</strong><p class="tenue">Manzanas ${z.manzanas.join(' / ')}</p>
      <p>${r.disponible} disponibles${r.desde ? ` · desde ${formatoUSD.format(r.desde)}` : ''}</p><p class="tenue">${rango(r)}</p>
      <button type="button" class="btn-pildora" data-ir="zona:${z.id}">Ver zona</button></div>`;
    tarjetaFlot.hidden = false;
  };
  tarjetaFlot.addEventListener('pointerleave', () => (temporizador = setTimeout(() => (tarjetaFlot.hidden = true), 300)));
  tarjetaFlot.addEventListener('pointerenter', () => clearTimeout(temporizador));
  tarjetaFlot.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ir]');
    if (b) irA({ tipo: 'zona', id: b.dataset.ir.split(':')[1] });
  });

  // ---------- controles del mapa ----------
  $('#btn-acercar').addEventListener('click', () => vista.zoom(1));
  $('#btn-alejar').addEventListener('click', () => vista.zoom(-1));
  $('#btn-ajustar').addEventListener('click', () => vista.ajustar());
  const ponerNoche = (on) => {
    $('#btn-dia').setAttribute('aria-pressed', String(!on));
    $('#btn-noche').setAttribute('aria-pressed', String(on));
    html.classList.toggle('noche', on);
    vista.setNoche(on);
  };
  $('#btn-dia').addEventListener('click', () => ponerNoche(false));
  $('#btn-noche').addEventListener('click', () => ponerNoche(true));
  function setVistasCalle(on) {
    estado.vistasCalle = on;
    $('#btn-calles').setAttribute('aria-pressed', String(on));
    vista.setVistasCalle(on);
  }
  $('#btn-calles').addEventListener('click', () => setVistasCalle(!estado.vistasCalle));

  // ---------- vista de calle ----------
  function entrarVista(v) {
    if (!es3D || !v) return;
    vista.entrarVista(v);
  }
  vista.alEntrarCalle = (nombre) => {
    registrar('vista_calle', { vista: nombre });
    estado.calle = true;
    html.classList.add('en-calle');
    $('#calle-nombre').textContent = nombre;
    $('#barra-calle').hidden = false;
    $('#btn-girar-izq').hidden = $('#btn-girar-der').hidden = false;
    if (movil()) abrirPanel(false);
  };
  // al terminar el vuelo hasta la calle se avisa que la vista es 360°, hasta que la persona
  // gire por primera vez en la sesión; luego basta la insignia de la barra
  const aviso360 = $('#aviso-360');
  const tactil = matchMedia('(pointer: coarse)').matches;
  $('#aviso-360-txt').textContent = `${tactil ? 'Desliza' : 'Arrastra'} para mirar en 360°`;
  let girado = sessionStorage.getItem('giro-360') === '1';
  function ocultarAviso360() {
    clearTimeout(ocultarAviso360.t);
    if (aviso360.hidden || aviso360.classList.contains('saliendo')) return;
    aviso360.classList.add('saliendo');
    ocultarAviso360.t = setTimeout(() => {
      aviso360.hidden = true;
      aviso360.classList.remove('saliendo');
    }, 250);
  }
  function yaGiro() {
    girado = true;
    sessionStorage.setItem('giro-360', '1');
    ocultarAviso360();
  }
  vista.alLlegarCalle = () => {
    if (!estado.calle || girado) return;
    aviso360.classList.remove('saliendo');
    aviso360.hidden = false;
    clearTimeout(ocultarAviso360.t);
    ocultarAviso360.t = setTimeout(ocultarAviso360, 7000);
  };
  $('#escenario').addEventListener('pointerdown', () => estado.calle && yaGiro());
  function girar(lado) {
    if (!estado.calle || !vista.girarCalle) return;
    vista.girarCalle(lado * (Math.PI / 4));
    yaGiro();
  }
  $('#btn-girar-izq').addEventListener('click', () => girar(1));
  $('#btn-girar-der').addEventListener('click', () => girar(-1));
  function salirCalle() {
    if (!estado.calle) return;
    estado.calle = false;
    html.classList.remove('en-calle');
    html.classList.add('volviendo');
    clearTimeout(salirCalle.t);
    salirCalle.t = setTimeout(() => html.classList.remove('volviendo'), 1700);
    $('#barra-calle').hidden = true;
    $('#btn-girar-izq').hidden = $('#btn-girar-der').hidden = true;
    aviso360.hidden = true;
    vista.salirCalle();
  }
  $('#btn-salir-calle').addEventListener('click', salirCalle);

  // ---------- panel plegable / hoja inferior en móvil ----------
  // abrir o cerrar el panel no mueve la cámara: el mapa se queda quieto
  function abrirPanel(abierto) {
    html.classList.toggle('panel-cerrado', !abierto);
    $('#btn-plegar').setAttribute('aria-expanded', String(abierto));
    $('#btn-plegar').setAttribute('aria-label', abierto ? 'Ocultar panel' : 'Mostrar panel');
    rotuloAbrir();
  }
  // en escritorio, con el panel cerrado, la cabecera ofrece volver a abrirlo
  function rotuloAbrir() {
    $('#btn-abrir-panel span').textContent = estado.lote ? 'Abrir ficha' : 'Abrir panel';
  }
  $('#btn-plegar').addEventListener('click', () => abrirPanel(html.classList.contains('panel-cerrado')));
  $('#btn-abrir-panel').addEventListener('click', () => abrirPanel(true));
  if (movil()) abrirPanel(false);

  // ---------- menú ----------
  const menu = $('#menu');
  $('#menu-etapas').innerHTML = datos.etapas
    .map((e) => `<li><button type="button" data-ir="etapa:${e.id}">${esc(e.nombre)}<span class="${e.estado === 'venta' ? 'acento' : 'tenue'}">${e.estado === 'venta' ? 'En venta' : 'Próximamente'}</span></button></li>`)
    .join('');
  $('#menu-whatsapp').href = enlaceWhatsApp(`Hola, quiero información sobre ${CONFIG.nombre}.`);
  $('#menu-correo').href = `mailto:${CONFIG.correo}`;
  const abrirMenu = (abierto) => {
    menu.hidden = !abierto;
    $('#btn-menu').setAttribute('aria-expanded', String(abierto));
    if (abierto) menu.querySelector('button, a')?.focus();
  };
  $('#btn-menu').addEventListener('click', () => abrirMenu(menu.hidden));
  menu.addEventListener('click', (ev) => {
    if (ev.target === menu) return abrirMenu(false);
    const b = ev.target.closest('[data-ir],[data-accion]');
    if (!b) return;
    abrirMenu(false);
    if (b.dataset.ir === 'master') irA({ tipo: 'master' });
    else if (b.dataset.ir) irA({ tipo: 'etapa', id: Number(b.dataset.ir.split(':')[1]) });
    else if (b.dataset.accion === 'info') $('#dlg-info').showModal();
    else if (b.dataset.accion === 'contacto') abrirContacto({ origen: 'menu' });
    else if (b.dataset.accion === 'cerrar-menu') abrirMenu(false);
  });

  // ---------- información ----------
  $('#info-fechas').textContent = textoFechas();
  $('#btn-info').addEventListener('click', () => $('#dlg-info').showModal());
  $('#dlg-info').addEventListener('click', (ev) => {
    if (ev.target.closest('[data-accion="cerrar-info"]') || ev.target === ev.currentTarget) $('#dlg-info').close();
  });

  // ---------- aviso breve ----------
  let tAviso;
  function aviso(texto, ms = 2200) {
    const a = $('#aviso');
    a.textContent = texto;
    a.hidden = false;
    clearTimeout(tAviso);
    tAviso = setTimeout(() => (a.hidden = true), ms);
  }

  // ---------- teclado ----------
  addEventListener('keydown', (ev) => {
    if (estado.calle && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.target.closest?.('input, select, textarea')) {
      ev.preventDefault();
      girar(ev.key === 'ArrowLeft' ? 1 : -1);
      return;
    }
    if (ev.key !== 'Escape') return;
    if (document.querySelector('dialog[open]')) return; // el diálogo se cierra solo con Esc
    if (!menu.hidden) abrirMenu(false);
    else if (estado.calle) salirCalle();
    else if (estado.lote) cerrarFicha();
  });

  // ---------- contactos: cualquier enlace de WhatsApp o correo cuenta ----------
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest?.('a[href]');
    if (!a) return;
    const origen = a.closest('#sec-ficha') ? 'ficha' : a.closest('#menu') ? 'menu' : a.closest('#panel') ? 'panel' : 'mapa';
    const params = { origen, ...(estado.lote && origen === 'ficha' ? { lote: estado.lote.id, precio: estado.lote.precio ?? undefined } : {}) };
    if (a.href.startsWith('https://wa.me/')) registrar('contacto_whatsapp', params);
    else if (a.href.startsWith('mailto:')) registrar('contacto_correo', params);
  });

  // ---------- arranque ----------
  if (datos.inventarioFallo) setTimeout(() => aviso('No se pudo cargar la disponibilidad. Consulta con un asesor.', 6000), 800);
  pintarRangos();
  filtrar();
  marcarNivel();
  renderVistas();
  // enlaces directos: #lote-A1-05, #zona-Z1, #etapa-1 (al cargar y al cambiar el enlace)
  function abrirEnlace() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith('lote-') && porId.has(h.slice(5))) seleccionar(porId.get(h.slice(5)));
    else if (h.startsWith('zona-') && zonaDe(h.slice(5))) irA({ tipo: 'zona', id: h.slice(5) });
    else if (h.startsWith('etapa-') && etapaDe(Number(h.slice(6)))) irA({ tipo: 'etapa', id: Number(h.slice(6)) });
    else if (!h && estado.nivel.tipo !== 'master') irA({ tipo: 'master' });
  }
  // se abre cuando termina el vuelo de presentación (o la persona lo interrumpe), no tras un tiempo fijo
  if (location.hash) Promise.resolve(vista.listo).then(abrirEnlace);
  addEventListener('hashchange', abrirEnlace);
}
