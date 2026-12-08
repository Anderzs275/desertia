// Vista 3D: arma el mundo (terreno, urbanismo, lotes), las etiquetas HTML sobre
// el mapa, los conos de las vistas de calle, y traduce mouse/touch en acciones.
// Expone una interfaz que la UI usa sin saber si la vista es 3D o 2D.
import * as THREE from 'three';
import { crearEscena } from './escena.js';
import { crearAltura, crearTerreno } from './terreno.js';
import { crearUrbanismo } from './urbanismo.js';
import { crearLotes } from './lotes3d.js';
import { crearAutos } from './autos.js';
import { CONFIG, formatoUSD } from './config.js';
import { desplazar } from './geo.js';

const ICONO_CANDADO = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;

export async function crearVista3D(contenedor, datos, { insets, movil, progreso = () => {} }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'lienzo';
  canvas.setAttribute('aria-label', 'Masterplan en 3D. Arrastra para mover, rueda o pellizca para acercar.');
  contenedor.append(canvas);
  const capa = document.createElement('div');
  capa.className = 'capa-mapa';
  contenedor.append(capa);

  const espera = () => new Promise((r) => setTimeout(r, 0));
  const mundo = crearEscena(canvas, datos, { insets, movil });
  progreso('Modelando el terreno…');
  await espera();
  const alt = crearAltura(datos);
  mundo.scene.add(crearTerreno(datos, alt, { movil, ortofoto: CONFIG.ortofoto }));
  progreso('Trazando vías y plantando árboles…');
  await espera();
  const { obstaculos } = crearUrbanismo(mundo, datos, alt, { movil });
  crearAutos(mundo, datos, alt, { movil });
  progreso('Colocando lotes…');
  await espera();
  const capaLotes = crearLotes(mundo, datos, alt);

  // ---------- linderos de etapas (líneas punteadas) ----------
  const linderos = new THREE.Group();
  for (const e of datos.etapas) {
    const pts = desplazar(e.poligono, 3).map(([x, z]) => new THREE.Vector3(x, alt.altura(x, z) + 0.5, z));
    const g = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]]);
    const linea = new THREE.Line(
      g,
      new THREE.LineDashedMaterial({
        color: e.estado === 'venta' ? '#3f75ad' : '#f6eddf',
        dashSize: 6,
        gapSize: 4,
        transparent: true,
        opacity: e.estado === 'venta' ? 0.95 : 0.55,
        depthWrite: false,
      }),
    );
    linea.computeLineDistances();
    linea.renderOrder = 6;
    linderos.add(linea);
  }
  mundo.scene.add(linderos);

  // ---------- etiquetas HTML ancladas a puntos 3D ----------
  const etiquetas = [];
  function etiqueta(el, x, z, grupo, alto = 2) {
    el.style.display = 'none';
    capa.append(el);
    const it = { el, pos: new THREE.Vector3(x, alt.altura(x, z) + alto, z), grupo, activa: false, mostrada: false };
    etiquetas.push(it);
    return it;
  }
  const v = new THREE.Vector3();
  mundo.alCuadro.push(() => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const enCalle = mundo.modo === 'calle';
    for (const it of etiquetas) {
      let ver = it.activa && !enCalle;
      if (ver) {
        v.copy(it.pos).project(mundo.camera);
        ver = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
      }
      if (ver !== it.mostrada) {
        it.el.style.display = ver ? '' : 'none';
        it.mostrada = ver;
      }
      if (ver) it.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
    }
  });
  const activarGrupo = (filtro) => {
    for (const it of etiquetas) it.activa = filtro(it);
  };

  const vista = {
    alSeleccionar: () => {},
    alHover: () => {},
    alClickEtapa: () => {},
    alClickZona: () => {},
    alHoverZona: () => {},
    alEntrarCalle: () => {},
    alLlegarCalle: () => {},
    girarCalle: (angulo) => mundo.girarCalle(angulo),
  };

  // etapas
  const lotesEtapa = (id) => datos.lotes.filter((l) => l.etapa === id);
  for (const e of datos.etapas) {
    const b = document.createElement('button');
    b.type = 'button';
    if (e.estado === 'venta') {
      const disp = lotesEtapa(e.id).filter((l) => l.estado === 'disponible');
      const precios = disp.map((l) => l.precio).filter(Boolean);
      // sin lotes disponibles (etapa agotada o inventario sin cargar) no hay "desde"
      const detalle = !disp.length
        ? 'Consulta disponibilidad'
        : `${disp.length} ${disp.length === 1 ? 'lote disponible' : 'lotes disponibles'}${precios.length ? ` · desde ${formatoUSD.format(Math.min(...precios))}` : ''}`;
      b.className = 'etq etq-etapa';
      b.innerHTML = `<strong>${e.nombre} · En venta</strong><span>${detalle}</span>`;
    } else {
      b.className = 'etq etq-etapa bloqueada';
      b.innerHTML = `<strong>${ICONO_CANDADO}${e.nombre}</strong><span>Próximamente</span>`;
    }
    b.addEventListener('click', () => vista.alClickEtapa(e.id));
    etiqueta(b, ...e.etiqueta, 'etapa', 4);
  }
  // zonas
  for (const z of datos.zonas) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'etq etq-zona';
    b.textContent = z.nombre;
    b.addEventListener('click', () => vista.alClickZona(z.id));
    b.addEventListener('pointerenter', () => vista.alHoverZona(z, b));
    b.addEventListener('pointerleave', () => vista.alHoverZona(null, b));
    b.addEventListener('focus', () => vista.alHoverZona(z, b));
    etiqueta(b, ...z.etiqueta, 'zona', 3).etapa = z.etapa;
  }
  const rayo = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  // vistas de calle: marcador + cono de visión.
  // El marcador se dibuja DENTRO del 3D (sprite), en el mismo cuadro que su cono:
  // un botón HTML encima del canvas puede quedar desfasado del 3D en algunos navegadores.
  const conos = new THREE.Group();
  const texMarcador = (() => {
    const t = 128;
    const c = document.createElement('canvas');
    c.width = c.height = t;
    const ctx = c.getContext('2d');
    ctx.beginPath();
    ctx.arc(t / 2, t / 2, t / 2 - 6, 0, Math.PI * 2);
    ctx.fillStyle = '#1a1917';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.save();
    ctx.translate(t / 2 - 34, t / 2 - 36);
    ctx.scale(2.85, 2.85);
    ctx.lineWidth = 1.9;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.stroke(new Path2D('M4 8h3l1.6-2.2h6.8L17 8h3v11H4z'));
    ctx.beginPath();
    ctx.arc(12, 13.2, 3.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const matMarcador = new THREE.SpriteMaterial({ map: texMarcador, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true });
  const marcadores = [];
  const matCono = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const matBorde = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false });
  for (const vc of datos.vistas) {
    const [x, z] = vc.pos;
    const [dx, dz] = vc.dir;
    const y = alt.altura(x, z) + 0.6;
    const L = 58;
    const ang = 0.42;
    const rot = (a) => [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
    const [ax, az] = rot(ang);
    const [bx, bz] = rot(-ang);
    const pts = [new THREE.Vector3(x, y, z), new THREE.Vector3(x + ax * L, y, z + az * L), new THREE.Vector3(x + bx * L, y, z + bz * L)];
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const cono = new THREE.Group();
    cono.add(new THREE.Mesh(g, matCono), new THREE.LineLoop(g, matBorde));
    cono.visible = false;
    cono.renderOrder = 7;
    conos.add(cono);
    const marcador = new THREE.Sprite(matMarcador);
    marcador.position.set(x, y, z); // justo en la punta del cono
    marcador.renderOrder = 8;
    marcador.userData.vista = vc;
    cono.add(marcador);
    marcadores.push({ vc, cono, marcador });
  }
  mundo.scene.add(conos);
  // tamaño fijo en pantalla (32 px), sin importar el zoom ni el tamaño de la ventana
  let marcadorActivo = null;
  mundo.alCuadro.push(() => {
    const cam = mundo.camera;
    const base = (64 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / Math.max(1, canvas.clientHeight);
    for (const m of marcadores) m.marcador.scale.setScalar(base * (m === marcadorActivo ? 1.18 : 1));
  });
  const marcadorEn = (ev) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    rayo.setFromCamera(ndc, mundo.camera);
    const visibles = marcadores.filter((m) => m.cono.visible && conos.visible).map((m) => m.marcador);
    const hit = visibles.length ? rayo.intersectObjects(visibles, false)[0] : null;
    return hit ? marcadores.find((m) => m.marcador === hit.object) : null;
  };
  // lote seleccionado
  const etqLote = document.createElement('div');
  etqLote.className = 'etq etq-lote';
  const itLote = etiqueta(etqLote, 0, 0, 'lote', 1);
  // lote resaltado desde el panel (al pasar por su número)
  const etqPrevia = document.createElement('div');
  etqPrevia.className = 'etq etq-lote previa';
  const itPrevia = etiqueta(etqPrevia, 0, 0, 'previa', 1);
  let previa = null;

  // ---------- niveles: master / etapa / zona ----------
  let nivel = { tipo: 'master' };
  let vistasCalle = false;
  let seleccionado = null;
  const etapaDe = (id) => datos.etapas.find((e) => e.id === id);
  const zonaDe = (id) => datos.zonas.find((z) => z.id === id);
  function actualizarEtiquetas() {
    const etapaActual = nivel.tipo === 'master' ? null : nivel.tipo === 'etapa' ? nivel.id : zonaDe(nivel.id).etapa;
    activarGrupo((it) => {
      if (it.grupo === 'etapa') return nivel.tipo === 'master';
      if (it.grupo === 'zona') return nivel.tipo === 'etapa' && it.etapa === etapaActual;
      if (it.grupo === 'lote') return !!seleccionado;
      if (it.grupo === 'previa') return !!previa;
      return false;
    });
    linderos.visible = nivel.tipo === 'master';
    for (const m of marcadores) {
      m.cono.visible = vistasCalle && (nivel.tipo === 'master' || m.vc.etapa === etapaActual || m.vc.etapa === null);
    }
  }
  function encuadreNivel(duracion) {
    if (nivel.tipo === 'master') mundo.encuadrar(datos.etapas.flatMap((e) => e.poligono), { elevacion: 56, azimut: 0.12 }, duracion);
    else if (nivel.tipo === 'etapa') mundo.encuadrar(etapaDe(nivel.id).poligono, { elevacion: 62, azimut: 0.05 }, duracion);
    else mundo.encuadrar(zonaDe(nivel.id).poligono, { elevacion: 60, azimut: 0.05, margen: 1.15 }, duracion);
  }
  vista.irA = (n, { volar = true } = {}) => {
    nivel = n;
    capaLotes.setModo(n.tipo === 'master' ? 'master' : 'estado');
    actualizarEtiquetas();
    if (volar) encuadreNivel(1500);
  };
  vista.ajustar = () => {
    if (mundo.modo === 'calle') return;
    if (seleccionado) vista.enfocar(seleccionado);
    else encuadreNivel(1000);
  };
  vista.zoom = (dir) => mundo.zoom(dir > 0 ? 0.72 : 1 / 0.72);
  vista.setNoche = mundo.setNoche;
  vista.setVistasCalle = (on) => {
    vistasCalle = on;
    actualizarEtiquetas();
  };
  vista.aplicarFiltro = (ids) => capaLotes.setFiltro(ids);

  // ---------- selección ----------
  vista.seleccionar = (lote) => {
    seleccionado = lote;
    if (previa === lote) previa = null;
    capaLotes.seleccionar(lote);
    if (lote) {
      const m = capaLotes.marco(lote);
      itLote.pos.set(m.cx, capaLotes.alturaSuelo(lote) + 0.5, m.cz);
      etqLote.textContent = `Lote ${lote.id}`;
    }
    actualizarEtiquetas();
  };
  vista.resaltar = (lote) => {
    capaLotes.hover(lote);
    previa = lote && lote !== seleccionado && mundo.modo === 'mapa' ? lote : null;
    if (previa) {
      const m = capaLotes.marco(previa);
      itPrevia.pos.set(m.cx, capaLotes.alturaSuelo(previa) + 0.5, m.cz);
      etqPrevia.textContent = `Lote ${previa.id}`;
    }
    actualizarEtiquetas();
  };
  vista.enfocar = (lote) => {
    const m = capaLotes.marco(lote);
    const r = Math.max(lote.frente, lote.fondo) * 2.4 + 18;
    mundo.encuadrar([[m.cx - r, m.cz - r], [m.cx + r, m.cz + r]], { elevacion: 50, margen: 1 }, 1300);
  };

  // ---------- vista de calle ----------
  // Un poste o una palmera a pocos metros, justo delante, tapa media pantalla. ¿Esta posición
  // mirando hacia (dx, dz) está despejada?
  function despejada(x, z, dx, dz) {
    const n = Math.hypot(dx, dz) || 1;
    const ux = dx / n;
    const uz = dz / n;
    for (const [px, pz] of obstaculos) {
      const rx = px - x;
      const rz = pz - z;
      if (Math.abs(rx) > 20 || Math.abs(rz) > 20) continue;
      const adelante = rx * ux + rz * uz;
      if (adelante < -1) continue; // detrás: no se ve al llegar
      if (Math.hypot(rx, rz) < 3) return false;
      // dentro del tercio central de la vista y a menos de 15 m
      if (adelante > 0 && adelante < 15 && Math.abs(rx * uz - rz * ux) < 0.5 + adelante * 0.18) return false;
    }
    return true;
  }
  // Prueba corriéndose por el eje (ax, az) hasta `max` metros a cada lado; mira(x, z) da la dirección.
  function posDespejada(x, z, ax, az, max, mira) {
    for (let k = 0; k <= max; k += 1.5) {
      for (const s of k ? [1, -1] : [1]) {
        const px = x + ax * k * s;
        const pz = z + az * k * s;
        const [dx, dz] = mira(px, pz);
        if (despejada(px, pz, dx, dz)) return [px, pz];
      }
    }
    return [x, z];
  }
  // cámaras del mapa: se corren de costado (hacia la pista o la vereda) como mucho 4,5 m
  const posVista = (vc) => {
    const [dx, dz] = vc.dir;
    const n = Math.hypot(dx, dz) || 1;
    return posDespejada(vc.pos[0], vc.pos[1], -dz / n, dx / n, 4.5, () => vc.dir);
  };
  vista.entrarVista = (vc) => {
    const [x, z] = posVista(vc);
    conos.visible = false;
    mundo.entrarCalle(x, z, vc.dir[0], vc.dir[1], alt.altura(x, z), () => vista.alLlegarCalle());
    vista.alEntrarCalle(vc.nombre);
  };
  vista.verLoteDesdeCalle = (lote) => {
    const m = capaLotes.marco(lote);
    // parado en la vereda de enfrente, mirando el lote en diagonal; si un poste tapa, se corre
    // a lo largo de la calle
    const [x, z] = posDespejada(m.fx - m.ix * 9 + m.ux * 7, m.fz - m.iz * 9 + m.uz * 7, m.ux, m.uz, 9, (px, pz) => [m.cx - px, m.cz - pz]);
    conos.visible = false;
    mundo.entrarCalle(x, z, m.cx - x, m.cz - z, alt.altura(x, z), () => vista.alLlegarCalle());
    vista.alEntrarCalle(`Lote ${lote.id}`);
  };
  vista.salirCalle = () => {
    conos.visible = true;
    mundo.salirCalle();
  };

  // ---------- puntero ----------
  function loteEn(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    rayo.setFromCamera(ndc, mundo.camera);
    const hit = rayo.intersectObjects(capaLotes.mallas, false)[0];
    return hit ? capaLotes.loteDe(hit) : null;
  }
  let ultimo = null;
  let pendiente = null;
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.buttons || mundo.modo === 'calle') return;
    pendiente = ev;
  });
  mundo.alCuadro.push(() => {
    if (!pendiente) return;
    const ev = pendiente;
    pendiente = null;
    const m = marcadorEn(ev);
    if (m !== marcadorActivo) {
      marcadorActivo = m;
      canvas.title = m ? `Vista de calle: ${m.vc.nombre}` : '';
    }
    let lote = m ? null : loteEn(ev);
    if (lote && nivel.tipo === 'master') lote = null;
    if (lote !== ultimo) {
      ultimo = lote;
      capaLotes.hover(lote);
    }
    canvas.style.cursor = m || lote ? 'pointer' : '';
    vista.alHover(lote, ev.clientX, ev.clientY);
  });
  canvas.addEventListener('pointerleave', () => {
    pendiente = null;
    ultimo = null;
    marcadorActivo = null;
    capaLotes.hover(null);
    vista.alHover(null);
  });
  let abajo = null;
  canvas.addEventListener('pointerdown', (ev) => {
    abajo = { x: ev.clientX, y: ev.clientY };
    // al arrastrar el mapa se quita el resaltado y el globo del lote
    pendiente = null;
    ultimo = null;
    capaLotes.hover(null);
    vista.alHover(null);
  });
  canvas.addEventListener('pointerup', (ev) => {
    if (!abajo || Math.hypot(ev.clientX - abajo.x, ev.clientY - abajo.y) > 6 || mundo.modo === 'calle') return;
    abajo = null;
    const m = marcadorEn(ev);
    if (m) {
      marcadorActivo = null;
      canvas.title = '';
      vista.entrarVista(m.vc);
      return;
    }
    const lote = loteEn(ev);
    if (nivel.tipo === 'master') {
      if (lote) vista.alClickEtapa(lote.etapa);
      return;
    }
    vista.alSeleccionar(lote);
  });

  // ---------- miniaturas generadas desde el propio 3D ----------
  progreso('Preparando vistas…');
  await espera();
  mundo.redimensionar();
  // Al cargar solo se dibujan las del primer nivel (master y etapas); zonas y vistas de calle
  // se dibujan después del vuelo inicial, una por momento libre, y el panel las completa al llegar.
  const miniaturas = { etapas: {}, zonas: {}, vistas: {} };
  capaLotes.setModo('master');
  miniaturas.master = mundo.capturar(datos.etapas.flatMap((e) => e.poligono), { elevacion: 64, ancho: 520, alto: 340 });
  for (const e of datos.etapas) miniaturas.etapas[e.id] = mundo.capturar(e.poligono, { elevacion: 66, ancho: 420, alto: 280 });
  vista.miniaturas = miniaturas;
  const etapaVenta = datos.etapas.find((e) => e.estado === 'venta')?.id;
  const pendientes = [
    // primero las zonas (son pocas y salen en cuanto se entra a una etapa, zona o lote),
    // luego las vistas de calle, empezando por las que el panel muestra en el master plan
    ...datos.zonas.map((z) => () => {
      miniaturas.zonas[z.id] = conosOcultos(() => mundo.capturar(z.poligono, { elevacion: 68, ancho: 260, alto: 320 }));
      vista.alMiniatura?.(`zonas:${z.id}`, miniaturas.zonas[z.id]);
    }),
    ...[...datos.vistas].sort((a, b) => (b.etapa === null || b.etapa === etapaVenta) - (a.etapa === null || a.etapa === etapaVenta)).map((vc) => () => {
      const [x, z] = posVista(vc);
      miniaturas.vistas[vc.id] = conosOcultos(() =>
        mundo.capturar(null, { calle: { x, z, y: alt.altura(x, z), dx: vc.dir[0], dz: vc.dir[1] }, ancho: 320, alto: 200 }),
      );
      vista.alMiniatura?.(`vistas:${vc.id}`, miniaturas.vistas[vc.id]);
    }),
  ];
  function conosOcultos(fn) {
    const antes = conos.visible;
    conos.visible = false;
    try {
      return capaLotes.capturaLimpia('estado', fn);
    } finally {
      conos.visible = antes;
    }
  }
  const enReposo = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 120));
  function siguienteMiniatura() {
    const tarea = pendientes.shift();
    if (!tarea) return;
    tarea();
    enReposo(siguienteMiniatura, { timeout: 1500 });
  }
  vista.capturarLote = (lote) => {
    const m = capaLotes.marco(lote);
    const r = Math.max(lote.frente, lote.fondo) * 2 + 16;
    capaLotes.seleccionar(lote);
    const conosAntes = conos.visible;
    conos.visible = false;
    const img = mundo.capturar([[m.cx - r, m.cz - r], [m.cx + r, m.cz + r]], { elevacion: 55, azimut: Math.atan2(-m.ix, -m.iz), ancho: 640, alto: 420 });
    capaLotes.seleccionar(seleccionado);
    conos.visible = conosAntes;
    return img;
  };

  // arranque: vuelo de presentación. vista.listo se cumple al terminar el vuelo, si la persona
  // lo interrumpe, o a los 4 s (en una pestaña en segundo plano el vuelo no avanza).
  const todo = datos.etapas.flatMap((e) => e.poligono);
  const inicio = mundo.calcularEncuadre(todo, { elevacion: 56, azimut: 0.12 });
  mundo.camera.position.copy(inicio.pos).add(new THREE.Vector3(900, 1400, 2200));
  mundo.controls.target.copy(inicio.obj);
  mundo.iniciar();
  vista.irA({ tipo: 'master' }, { volar: false });
  vista.listo = new Promise((listo) => {
    mundo.volarA(inicio.pos, inicio.obj, 2600, listo);
    mundo.controls.addEventListener('start', listo);
    setTimeout(listo, 4000);
  });
  vista.listo.then(() => enReposo(siguienteMiniatura, { timeout: 1500 }));

  // Herramienta para el equipo: abre el sitio con ?captura-og y se descarga la imagen de 1200×630
  // que WhatsApp y Facebook muestran al compartir el enlace. Va en public/img/og.jpg.
  if (new URLSearchParams(location.search).has('captura-og')) {
    vista.listo.then(() => {
      const a = document.createElement('a');
      a.href = capaLotes.capturaLimpia('master', () => mundo.capturar(todo, { elevacion: 50, azimut: 0.12, ancho: 1200, alto: 630 }));
      a.download = 'og.jpg';
      a.click();
    });
  }
  return vista;
}
