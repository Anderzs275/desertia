import '@fontsource-variable/geist';
import './estilos.css';
import { CONFIG } from './config.js';
import { crearVista2D } from './plano2d.js';
import { iniciarUI } from './ui.js';
import { parsearInventario, aplicarInventario, sinInventario } from './inventario.js';
import { iniciarAnalitica } from './analitica.js';

function soportaWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const movil = () => matchMedia('(max-width: 760px)').matches;

// Espacio que ocupa la interfaz sobre el mapa: la cámara encuadra lo visible, no lo tapado.
function insets() {
  const html = document.documentElement;
  const alto = (s) => document.querySelector(s)?.getBoundingClientRect().height ?? 0;
  const banda = document.querySelector('#banda');
  const conBanda = banda && getComputedStyle(banda).display !== 'none' ? banda.getBoundingClientRect().bottom + 8 : 0;
  const arriba = Math.max(alto('#cabecera') + 12, conBanda);
  if (movil()) {
    const hoja = html.classList.contains('panel-cerrado') ? alto('#panel .panel-tabs') + 20 : innerHeight * 0.54;
    return { izq: 0, der: 0, arriba, abajo: hoja + alto('#dock') + 16 };
  }
  const der = html.classList.contains('panel-cerrado') ? 0 : document.querySelector('#panel').getBoundingClientRect().width + 28;
  return { izq: 0, der, arriba, abajo: alto('#dock') + 36 };
}

// rutas relativas al sitio; las URL completas (p. ej. una hoja de Google publicada) se usan tal cual
const ruta = (u) => (/^https?:\/\//.test(u) ? u : import.meta.env.BASE_URL + u);

// Si el inventario no carga, el masterplan igual se muestra, con todo "a consultar".
async function cargarInventario() {
  try {
    const r = await fetch(ruta(CONFIG.urlInventario), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const inv = parsearInventario(await r.text());
    // un hosting que responde una página de error con código 200 no es un inventario
    if (!inv.filas.length) throw new Error(inv.errores.join('; ') || 'inventario vacío');
    // un archivo del hosting trae la fecha en que se subió; si no, vale la hora de la consulta
    const modificado = r.headers.get('last-modified');
    inv.actualizado ??= modificado ? new Date(modificado).toISOString() : new Date().toISOString();
    return inv;
  } catch (err) {
    console.error('No se pudo cargar el inventario', err);
    return null;
  }
}

async function iniciar() {
  iniciarAnalitica();
  const carga = document.querySelector('#carga');
  const texto = carga.querySelector('p');
  const barra = carga.querySelector('.barra i');
  const pasos = ['Cargando inventario…', 'Modelando el terreno…', 'Trazando vías y plantando árboles…', 'Colocando lotes…', 'Preparando vistas…'];
  const progreso = (msg) => {
    texto.textContent = msg;
    const i = pasos.indexOf(msg);
    if (i >= 0) barra.style.width = `${((i + 1) / (pasos.length + 1)) * 100}%`;
  };
  const escenario = document.querySelector('#escenario');
  try {
    progreso(pasos[0]);
    const [respuesta, inventario] = await Promise.all([
      fetch(ruta(CONFIG.urlDatos), { cache: 'no-cache' }),
      CONFIG.urlInventario ? cargarInventario() : null,
      document.fonts.load('600 32px "Geist Variable"').catch(() => {}),
    ]);
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const datos = await respuesta.json();
    if (CONFIG.urlInventario) {
      if (inventario) {
        const avisos = aplicarInventario(datos, inventario);
        if (avisos.length) console.warn(`Inventario: ${avisos.length} avisos (revísalos con npm run validar)\n` + avisos.slice(0, 20).join('\n'));
      } else {
        sinInventario(datos);
        datos.inventarioFallo = true;
      }
    }

    const forzar2D = new URLSearchParams(location.search).has('2d');
    const es3D = !forzar2D && soportaWebGL();
    document.documentElement.classList.toggle('modo-2d', !es3D);
    if (movil()) document.documentElement.classList.add('panel-cerrado');
    let vista;
    if (es3D) {
      // three.js se descarga solo si se va a usar: la vista 2D no lo necesita
      const { crearVista3D } = await import('./vista3d.js');
      vista = await crearVista3D(escenario, datos, { insets, movil: movil(), progreso });
    } else {
      vista = crearVista2D(escenario, datos);
    }
    iniciarUI(datos, vista, { es3D });
    barra.style.width = '100%';
    carga.classList.add('oculto');
  } catch (err) {
    console.error(err);
    carga.classList.add('error');
    texto.textContent = 'No se pudo cargar el masterplan. Recarga la página o prueba la vista 2D.';
    const a = document.createElement('a');
    a.href = '?2d';
    a.textContent = 'Abrir vista 2D';
    carga.append(a);
  }
}

iniciar();
