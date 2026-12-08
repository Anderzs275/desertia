// Vista 2D de respaldo (SVG): se usa si el equipo no soporta WebGL, o con ?2d en la URL.
// Lee el mismo JSON y expone la misma interfaz que la vista 3D.
import { limites, centroide } from './geo.js';

const NS = 'http://www.w3.org/2000/svg';

export function crearVista2D(contenedor, datos) {
  const b = limites(datos.etapas.flatMap((e) => e.poligono));
  const m = 30;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'plano2d');
  svg.setAttribute('viewBox', `${b.xmin - m} ${b.zmin - m} ${b.xmax - b.xmin + m * 2} ${b.zmax - b.zmin + m * 2}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Plano de lotes');
  const pts = (p) => p.map(([x, z]) => `${x},${z}`).join(' ');
  const el = (tag, attrs, padre = svg) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    padre.append(n);
    return n;
  };
  for (const e of datos.etapas) el('polygon', { points: pts(e.poligono), class: `p2-etapa ${e.estado}` });
  for (const v of datos.vias) {
    if (v.tipo === 'rotonda') el('circle', { cx: v.puntos[0][0], cy: v.puntos[0][1], r: v.ancho / 2, class: 'p2-via' });
    else el('polyline', { points: pts(v.puntos), class: 'p2-via', 'stroke-width': v.ancho });
  }
  for (const p of datos.parques) if (p.tipo !== 'bosque') el('polygon', { points: pts(p.poligono), class: `p2-parque ${p.tipo}` });
  const nodos = new Map();
  for (const l of datos.lotes) {
    const g = el('g', { class: `p2-lote estado-${l.estado}` });
    el('polygon', { points: pts(l.poligono) }, g);
    const [cx, cz] = centroide(l.poligono);
    el('text', { x: cx, y: cz, 'font-size': Math.max(2.4, Math.min(l.frente, l.fondo) * 0.38) }, g).textContent = l.numero;
    g.addEventListener('click', () => (nivel.tipo === 'master' ? vista.alClickEtapa(l.etapa) : vista.alSeleccionar(l)));
    g.addEventListener('pointerenter', (ev) => nivel.tipo !== 'master' && vista.alHover(l, ev.clientX, ev.clientY));
    g.addEventListener('pointerleave', () => vista.alHover(null));
    nodos.set(l.id, g);
  }
  contenedor.append(svg);

  // ---------- encuadre, zoom y arrastre sobre el viewBox ----------
  let caja = { x: b.xmin - m, y: b.zmin - m, w: b.xmax - b.xmin + m * 2, h: b.zmax - b.zmin + m * 2 };
  const ponerCaja = () => svg.setAttribute('viewBox', `${caja.x} ${caja.y} ${caja.w} ${caja.h}`);
  const encuadrar = (poligono, margen = 1.12) => {
    const l = limites(poligono);
    const w = (l.xmax - l.xmin) * margen;
    const h = (l.zmax - l.zmin) * margen;
    caja = { x: (l.xmin + l.xmax) / 2 - w / 2, y: (l.zmin + l.zmax) / 2 - h / 2, w, h };
    ponerCaja();
  };
  const zoomEn = (f, px = 0.5, py = 0.5) => {
    const w = Math.min(Math.max(caja.w * f, 20), 6000);
    const h = (caja.h * w) / caja.w;
    caja = { x: caja.x + (caja.w - w) * px, y: caja.y + (caja.h - h) * py, w, h };
    ponerCaja();
  };
  // con preserveAspectRatio por defecto el contenido se centra: convertimos el puntero a fracción del viewBox
  const fraccion = (ev) => {
    const r = svg.getBoundingClientRect();
    const k = Math.min(r.width / caja.w, r.height / caja.h);
    const ox = (r.width - caja.w * k) / 2;
    const oy = (r.height - caja.h * k) / 2;
    return [(ev.clientX - r.left - ox) / (caja.w * k), (ev.clientY - r.top - oy) / (caja.h * k), k];
  };
  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const [px, py] = fraccion(ev);
    zoomEn(ev.deltaY > 0 ? 1.15 : 1 / 1.15, px, py);
  }, { passive: false });
  const punteros = new Map();
  let arrastre = null;
  svg.addEventListener('pointerdown', (ev) => {
    punteros.set(ev.pointerId, ev);
    arrastre = { x: ev.clientX, y: ev.clientY, caja: { ...caja }, movio: false, dist: null };
  });
  svg.addEventListener('pointermove', (ev) => {
    if (!arrastre || !punteros.has(ev.pointerId)) return;
    punteros.set(ev.pointerId, ev);
    if (punteros.size === 2) {
      const [a, c] = [...punteros.values()];
      const d = Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY);
      if (arrastre.dist) zoomEn(arrastre.dist / d, 0.5, 0.5);
      arrastre.dist = d;
      arrastre.movio = true;
      return;
    }
    const k = fraccion(ev)[2];
    const dx = ev.clientX - arrastre.x;
    const dy = ev.clientY - arrastre.y;
    if (Math.hypot(dx, dy) > 5) arrastre.movio = true;
    if (!arrastre.movio) return;
    caja = { ...caja, x: arrastre.caja.x - dx / k, y: arrastre.caja.y - dy / k };
    ponerCaja();
  });
  const soltar = (ev) => {
    punteros.delete(ev.pointerId);
    if (!punteros.size) setTimeout(() => (arrastre = null), 0);
  };
  svg.addEventListener('pointerup', soltar);
  svg.addEventListener('pointercancel', soltar);
  // un clic que fue arrastre no selecciona
  svg.addEventListener('click', (ev) => arrastre?.movio && ev.stopPropagation(), true);

  let nivel = { tipo: 'master' };
  let actual = null;
  const vista = {
    alSeleccionar: () => {},
    alHover: () => {},
    alClickEtapa: () => {},
    alClickZona: () => {},
    alHoverZona: () => {},
    alEntrarCalle: () => {},
    miniaturas: null,
    irA(n) {
      nivel = n;
      svg.classList.toggle('modo-master', n.tipo === 'master');
      encuadrarNivel();
    },
    resaltar(lote) {
      for (const g of svg.querySelectorAll('.resaltado')) g.classList.remove('resaltado');
      if (lote) nodos.get(lote.id)?.classList.add('resaltado');
    },
    seleccionar(lote) {
      actual?.classList.remove('seleccionado');
      actual = lote ? nodos.get(lote.id) : null;
      actual?.classList.add('seleccionado');
    },
    aplicarFiltro(ids) {
      for (const [id, g] of nodos) g.classList.toggle('filtrado', !!ids && g.classList.contains('estado-proximamente') === false && !ids.has(id));
    },
    enfocar(lote) {
      const l = limites(lote.poligono);
      const r = Math.max(lote.frente, lote.fondo) * 3;
      encuadrar([[l.xmin - r, l.zmin - r], [l.xmax + r, l.zmax + r]], 1);
    },
    ajustar() {
      encuadrarNivel();
    },
    zoom(dir) {
      zoomEn(dir > 0 ? 0.7 : 1 / 0.7);
    },
    setNoche() {},
    setVistasCalle() {},
    entrarVista() {},
    verLoteDesdeCalle: null,
    salirCalle() {},
    capturarLote: null,
  };
  function encuadrarNivel() {
    if (nivel.tipo === 'etapa') encuadrar(datos.etapas.find((e) => e.id === nivel.id).poligono);
    else if (nivel.tipo === 'zona') encuadrar(datos.zonas.find((z) => z.id === nivel.id).poligono, 1.2);
    else encuadrar(datos.etapas.flatMap((e) => e.poligono), 1.04);
  }
  svg.classList.add('modo-master');
  return vista;
}
