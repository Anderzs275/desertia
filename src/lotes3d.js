// Lotes en 3D, pensados para miles de lotes:
//  - todos los lotes en UNA malla (colores por vértice), una sola llamada de dibujo
//  - números de lote en otra malla única (atlas de texturas)
//  - casas instanciadas sobre los lotes construidos
//  - realce de hover y selección con mallas pequeñas aparte
import * as THREE from 'three';
import { desplazar, marcoLote, orientarTriangulos } from './geo.js';
import { CONFIG } from './config.js';

const ALTO = 0.16;
const SEP = 0.3;
let semilla = 31;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;

const COLOR = Object.fromEntries(Object.entries(CONFIG.colores).map(([k, v]) => [k, new THREE.Color(v)]));
const BLANCO = new THREE.Color('#ffffff');

function atlasNumeros(maximo) {
  const celda = 128;
  const cols = 8;
  const filas = Math.ceil(maximo / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * celda;
  canvas.height = filas * celda;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 62px "Geist Variable", system-ui, sans-serif';
  for (let n = 1; n <= maximo; n++) {
    const x = ((n - 1) % cols) * celda + celda / 2;
    const y = Math.floor((n - 1) / cols) * celda + celda / 2 + 3;
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(25,18,10,0.45)';
    ctx.strokeText(String(n), x, y);
    ctx.fillStyle = '#fffaf2';
    ctx.fillText(String(n), x, y);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, cols, filas };
}

// Franja (contorno grueso) alrededor de un polígono.
function contornoGrueso(pol, ancho, y) {
  const exterior = desplazar(pol, ancho / 2);
  const interior = desplazar(pol, -ancho / 2);
  const pos = [];
  for (let i = 0; i < pol.length; i++) {
    const j = (i + 1) % pol.length;
    const a = exterior[i];
    const b = exterior[j];
    const c = interior[j];
    const d = interior[i];
    pos.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1], a[0], y, a[1], c[0], y, c[1], d[0], y, d[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(orientarTriangulos(pos), 3));
  return g;
}

export function crearLotes(mundo, datos, alt) {
  const { scene, camera, controls } = mundo;
  const lotes = datos.lotes;
  const N = lotes.length;
  const marcos = lotes.map(marcoLote);
  const internos = lotes.map((l) => desplazar(l.poligono, -SEP));
  const indice = new Map(lotes.map((l, i) => [l.id, i]));

  // ---------- malla única de lotes ----------
  let totalV = 0;
  for (const q of internos) totalV += 3 * (q.length - 2) + 6 * q.length;
  const pos = new Float32Array(totalV * 3);
  const nor = new Float32Array(totalV * 3);
  const colores = new Float32Array(totalV * 3);
  const triLote = new Int32Array(totalV / 3);
  const inicio = new Int32Array(N);
  const cuantos = new Int32Array(N);
  const arriba = new Int32Array(N);
  let v = 0;
  const poner = (x, y, z, nx, ny, nz) => {
    pos.set([x, y, z], v * 3);
    nor.set([nx, ny, nz], v * 3);
    v++;
  };
  internos.forEach((q, i) => {
    inicio[i] = v;
    const y0 = alt.altura(marcos[i].cx, marcos[i].cz);
    const y1 = y0 + ALTO;
    // tapa (abanico; los lotes son convexos)
    for (let k = 1; k < q.length - 1; k++) {
      poner(q[0][0], y1, q[0][1], 0, 1, 0);
      poner(q[k][0], y1, q[k][1], 0, 1, 0);
      poner(q[k + 1][0], y1, q[k + 1][1], 0, 1, 0);
    }
    arriba[i] = v - inicio[i];
    // costados
    const s = Math.sign(q.reduce((acc, p, k) => acc + p[0] * q[(k + 1) % q.length][1] - q[(k + 1) % q.length][0] * p[1], 0)) || 1;
    for (let k = 0; k < q.length; k++) {
      const a = q[k];
      const b = q[(k + 1) % q.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      const nx = (s * dz) / l;
      const nz = (-s * dx) / l;
      poner(a[0], y0, a[1], nx, 0, nz);
      poner(b[0], y0, b[1], nx, 0, nz);
      poner(b[0], y1, b[1], nx, 0, nz);
      poner(a[0], y0, a[1], nx, 0, nz);
      poner(b[0], y1, b[1], nx, 0, nz);
      poner(a[0], y1, a[1], nx, 0, nz);
    }
    cuantos[i] = v - inicio[i];
    for (let t = inicio[i] / 3; t < v / 3; t++) triLote[t] = i;
  });
  orientarTriangulos(pos, nor);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const atrColor = new THREE.BufferAttribute(colores, 3);
  geo.setAttribute('color', atrColor);
  const matLotes = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
  // de noche cada lote emite parte de su propio color: con la luz azul de luna todos se veían
  // grises y no se distinguía el estado
  const uNoche = { value: 0 };
  matLotes.onBeforeCompile = (sh) => {
    sh.uniforms.uNoche = uNoche;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNoche;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * uNoche;');
  };
  const malla = new THREE.Mesh(geo, matLotes);
  malla.receiveShadow = true;
  scene.add(malla);

  // ---------- contornos de todos los lotes ----------
  const lineas = [];
  internos.forEach((q, i) => {
    const y = alt.altura(marcos[i].cx, marcos[i].cz) + ALTO + 0.03;
    for (let k = 0; k < q.length; k++) {
      const a = q[k];
      const b = q[(k + 1) % q.length];
      lineas.push(a[0], y, a[1], b[0], y, b[1]);
    }
  });
  const gLineas = new THREE.BufferGeometry();
  gLineas.setAttribute('position', new THREE.Float32BufferAttribute(lineas, 3));
  const matLineas = new THREE.LineBasicMaterial({ color: '#fff7ea', transparent: true, opacity: 0.5, depthWrite: false });
  const contornos = new THREE.LineSegments(gLineas, matLineas);
  scene.add(contornos);

  // ---------- números ----------
  const maxNum = Math.max(...lotes.map((l) => l.numero));
  const atlas = atlasNumeros(maxNum);
  // Cada número es un cuadro anclado al centro del lote; el vertex shader lo gira
  // para que siempre se lea derecho desde la cámara (un 9 nunca parece un 6).
  const pn = [];
  const en = [];
  const un = [];
  lotes.forEach((l, i) => {
    const m = marcos[i];
    const t = Math.min(l.frente, l.fondo);
    const s = Math.max(2.4, Math.min(12, t * 0.8)) / 2;
    const atras = l.construida ? l.fondo * 0.3 : 0;
    const cx = m.cx + m.ix * atras;
    const cz = m.cz + m.iz * atras;
    const y = alt.altura(m.cx, m.cz) + ALTO + 0.05;
    for (let k = 0; k < 6; k++) pn.push(cx, y, cz);
    en.push(-s, -s, s, -s, s, s, -s, -s, s, s, -s, s);
    const u0 = ((l.numero - 1) % atlas.cols) / atlas.cols;
    const v1 = 1 - Math.floor((l.numero - 1) / atlas.cols) / atlas.filas;
    const u1 = u0 + 1 / atlas.cols;
    const v0 = v1 - 1 / atlas.filas;
    un.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  });
  const gNum = new THREE.BufferGeometry();
  gNum.setAttribute('position', new THREE.Float32BufferAttribute(pn, 3));
  gNum.setAttribute('aEsq', new THREE.Float32BufferAttribute(en, 2));
  gNum.setAttribute('uv', new THREE.Float32BufferAttribute(un, 2));
  const matNum = new THREE.MeshBasicMaterial({ map: atlas.tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const uFrente = { value: new THREE.Vector2(0, -1) };
  matNum.onBeforeCompile = (sh) => {
    sh.uniforms.uFrente = uFrente;
    sh.vertexShader = 'attribute vec2 aEsq;\nuniform vec2 uFrente;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      // uFrente: hacia dónde mira la cámara sobre el suelo (arriba en pantalla); derecha = (-f.y, f.x)
      'vec3 transformed = position + vec3(-uFrente.y * aEsq.x + uFrente.x * aEsq.y, 0.0, uFrente.x * aEsq.x + uFrente.y * aEsq.y);',
    );
  };
  const numeros = new THREE.Mesh(gNum, matNum);
  numeros.renderOrder = 3;
  numeros.frustumCulled = false;
  scene.add(numeros);
  const vArriba = new THREE.Vector3();
  const vMira = new THREE.Vector3();
  const orientarNumeros = () => {
    // "arriba" de la pantalla proyectado al suelo: sirve mirando en picada o en diagonal
    vArriba.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.getWorldDirection(vMira);
    const fx = vArriba.x + vMira.x;
    const fz = vArriba.z + vMira.z;
    const l = Math.hypot(fx, fz);
    if (l > 1e-4) uFrente.value.set(fx / l, fz / l);
  };

  // ---------- casas ----------
  const casas = [];
  lotes.forEach((l, i) => {
    if (!l.construida) return;
    const m = marcos[i];
    const w = Math.max(4.5, Math.min(10, l.frente - 3));
    const d = Math.max(5, Math.min(11, l.fondo * 0.48));
    const h = azar() < 0.35 ? 5.6 : 2.9;
    const atras = 2.5 + d / 2;
    casas.push({ i, w, d, h, px: m.fx + m.ix * atras, pz: m.fz + m.iz * atras, m });
  });
  const matMuro = new THREE.MeshStandardMaterial({ color: '#f0ece5', roughness: 0.75 });
  const matTecho = new THREE.MeshStandardMaterial({ color: '#d3ccc1', roughness: 0.85 });
  const matVentana = new THREE.MeshStandardMaterial({ color: '#34495a', roughness: 0.15, metalness: 0.4, emissive: '#ffc777', emissiveIntensity: 0 });
  const matPuerta = new THREE.MeshStandardMaterial({ color: '#5e4433', roughness: 0.7 });
  const matAcento = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const caja = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const n = casas.length;
  const capas = {
    muros: new THREE.InstancedMesh(caja, matMuro, n),
    techos: new THREE.InstancedMesh(caja, matTecho, n),
    altos: new THREE.InstancedMesh(caja, matMuro, n),
    techosAltos: new THREE.InstancedMesh(caja, matTecho, n),
    ventanas: new THREE.InstancedMesh(caja, matVentana, n),
    ventanasAltas: new THREE.InstancedMesh(caja, matVentana, n),
    puertas: new THREE.InstancedMesh(caja, matPuerta, n),
    acentos: new THREE.InstancedMesh(caja, matAcento, n),
  };
  const TONOS = ['#b5653f', '#8a6a4f', '#7f8c6a', '#c49a62', '#9a8f84'].map((c) => new THREE.Color(c));
  const casaLote = new Int32Array(n);
  const m4 = new THREE.Matrix4();
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3();
  const escala = new THREE.Matrix4();
  const oculto = new THREE.Matrix4().makeScale(0, 0, 0);
  const PISO = 2.9;
  casas.forEach((c, k) => {
    casaLote[k] = c.i;
    const y = alt.altura(c.m.cx, c.m.cz) + ALTO;
    X.set(c.m.ux, 0, c.m.uz);
    Z.crossVectors(X, Y);
    const base = new THREE.Matrix4().makeBasis(X, Y, Z);
    // adelante: hacia la calle desde el centro de la casa; lateral: a lo largo del frente
    const colocar = (im, w, h, d, dy, adelante, lateral = 0) => {
      m4.copy(base).multiply(escala.makeScale(w, h, d));
      m4.setPosition(c.px - c.m.ix * adelante + c.m.ux * lateral, y + dy, c.pz - c.m.iz * adelante + c.m.uz * lateral);
      im.setMatrixAt(k, m4);
    };
    const frente = c.d / 2;
    const lado = k % 2 ? 1 : -1;
    colocar(capas.muros, c.w, PISO, c.d, 0, 0);
    colocar(capas.techos, c.w + 0.35, 0.22, c.d + 0.35, PISO, 0);
    colocar(capas.puertas, 1, 2.15, 0.1, 0, frente + 0.04, -lado * c.w * 0.3);
    colocar(capas.acentos, Math.min(2.4, c.w * 0.26), PISO, 0.14, 0, frente + 0.02, -lado * c.w * 0.3);
    colocar(capas.ventanas, c.w * 0.4, 1.45, 0.1, 0.85, frente + 0.03, lado * c.w * 0.17);
    capas.acentos.setColorAt(k, TONOS[(c.i * 7) % TONOS.length]);
    if (c.h > 4) {
      // segundo piso más corto y retirado del frente
      const wa = c.w * 0.64;
      const da = c.d * 0.72;
      const adelante = frente - 1.3 - da / 2;
      const lat = lado * (c.w - wa) / 2;
      colocar(capas.altos, wa, 2.6, da, PISO + 0.22, adelante, lat);
      colocar(capas.techosAltos, wa + 0.3, 0.2, da + 0.3, PISO + 2.82, adelante, lat);
      colocar(capas.ventanasAltas, wa * 0.7, 1.25, 0.1, PISO + 1.0, adelante + da / 2 + 0.03, lat);
    } else {
      for (const im of [capas.altos, capas.techosAltos, capas.ventanasAltas]) im.setMatrixAt(k, oculto);
    }
  });
  for (const im of Object.values(capas)) {
    im.castShadow = im !== capas.ventanas && im !== capas.ventanasAltas;
    im.receiveShadow = true;
    scene.add(im);
  }

  // ---------- realces ----------
  const matHover = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
  const hoverMalla = new THREE.Mesh(new THREE.BufferGeometry(), matHover);
  hoverMalla.renderOrder = 4;
  hoverMalla.visible = false;
  const matSel = new THREE.MeshBasicMaterial({ color: '#ffffff', depthWrite: false });
  const selMalla = new THREE.Mesh(new THREE.BufferGeometry(), matSel);
  selMalla.renderOrder = 5;
  selMalla.visible = false;
  const selRelleno = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  );
  selRelleno.renderOrder = 4;
  selRelleno.visible = false;
  scene.add(hoverMalla, selMalla, selRelleno);

  // ---------- color ----------
  let modo = 'master';
  let filtro = null;
  let hover = -1;
  let sel = -1;
  const tmp = new THREE.Color();
  function colorBase(i) {
    const l = lotes[i];
    if (l.estado === 'proximamente') return COLOR.proximamente;
    if (modo === 'master') return COLOR.venta;
    if (filtro && !filtro.has(l.id)) return COLOR.filtrado;
    return COLOR[l.estado];
  }
  function pintar(i) {
    tmp.copy(colorBase(i));
    if (i === hover) tmp.lerp(BLANCO, 0.28);
    const a = inicio[i];
    for (let k = 0; k < cuantos[i]; k++) {
      const f = k < arriba[i] ? 1 : 0.68;
      colores[(a + k) * 3] = tmp.r * f;
      colores[(a + k) * 3 + 1] = tmp.g * f;
      colores[(a + k) * 3 + 2] = tmp.b * f;
    }
  }
  function pintarTodo() {
    for (let i = 0; i < N; i++) pintar(i);
    atrColor.needsUpdate = true;
  }
  pintarTodo();

  mundo.alCambiarNoche((t) => {
    uNoche.value = t * 0.42;
    matVentana.emissiveIntensity = t * 1.6;
  });

  mundo.alCuadro.push(() => {
    const d = mundo.distancia;
    // los números se ven desde la vista de zona hacia abajo; en el master plan no
    matNum.opacity = modo === 'master' ? 0 : THREE.MathUtils.clamp(1 - (d - 950) / 450, 0, 1);
    numeros.visible = matNum.opacity > 0.01 && mundo.modo === 'mapa';
    if (numeros.visible) orientarNumeros();
    matLineas.opacity = THREE.MathUtils.clamp(0.55 - (d - 700) / 1400, 0.12, 0.55);
    // el grosor del borde depende de la distancia: se recalcula al acercarse o alejarse
    // (si no, un lote elegido desde lejos —p. ej. al abrir un enlace— queda con borde grueso)
    if (sel >= 0 && Math.abs(anchoSel() - selAncho) > selAncho * 0.12) armarSel();
    if (hover >= 0 && hoverMalla.visible && Math.abs(anchoHover() - hoverAncho) > hoverAncho * 0.12) armarHover();
  });
  let selAncho = 0;
  let hoverAncho = 0;
  const anchoSel = () => THREE.MathUtils.clamp(mundo.distancia * 0.004, 0.75, 3.2);
  const anchoHover = () => THREE.MathUtils.clamp(mundo.distancia * 0.004, 0.35, 3.2);
  function armarSel() {
    selAncho = anchoSel();
    const y = alt.altura(marcos[sel].cx, marcos[sel].cz) + ALTO + 0.08;
    selMalla.geometry.dispose();
    selMalla.geometry = contornoGrueso(internos[sel], selAncho, y);
  }
  function armarHover() {
    hoverAncho = anchoHover();
    const y = alt.altura(marcos[hover].cx, marcos[hover].cz) + ALTO + 0.06;
    hoverMalla.geometry.dispose();
    // de lejos el borde se engrosa para que siga viéndose
    hoverMalla.geometry = contornoGrueso(internos[hover], hoverAncho, y);
  }

  return {
    mallas: [malla, capas.muros, capas.techos, capas.altos, capas.techosAltos],
    loteDe(hit) {
      if (hit.object === malla) return lotes[triLote[hit.faceIndex]];
      if (hit.instanceId !== undefined) return lotes[casaLote[hit.instanceId]];
      return null;
    },
    marco: (lote) => marcos[indice.get(lote.id)],
    alturaSuelo: (lote) => alt.altura(marcos[indice.get(lote.id)].cx, marcos[indice.get(lote.id)].cz),
    setModo(m) {
      modo = m;
      pintarTodo();
    },
    // Dibuja una captura con los lotes "limpios" (sin filtro, hover ni selección) y lo deja
    // todo como estaba: así una miniatura tomada mientras alguien usa el mapa sale igual.
    capturaLimpia(modoCaptura, fn) {
      const antes = { modo, filtro, hover, sel: selMalla.visible, hoverVisible: hoverMalla.visible };
      modo = modoCaptura;
      filtro = null;
      hover = -1;
      selMalla.visible = selRelleno.visible = hoverMalla.visible = false;
      pintarTodo();
      try {
        return fn();
      } finally {
        ({ modo, filtro, hover } = antes);
        selMalla.visible = selRelleno.visible = antes.sel;
        hoverMalla.visible = antes.hoverVisible;
        pintarTodo();
      }
    },
    setFiltro(ids) {
      filtro = ids;
      pintarTodo();
    },
    hover(lote) {
      const i = lote ? indice.get(lote.id) : -1;
      if (i === hover) return;
      const anterior = hover;
      hover = i;
      if (anterior >= 0) pintar(anterior);
      if (i >= 0) {
        pintar(i);
        armarHover();
      }
      hoverMalla.visible = i >= 0 && i !== sel;
      atrColor.needsUpdate = true;
    },
    seleccionar(lote) {
      sel = lote ? indice.get(lote.id) : -1;
      selMalla.visible = selRelleno.visible = sel >= 0;
      if (sel < 0) return;
      armarSel();
      const y = alt.altura(marcos[sel].cx, marcos[sel].cz) + ALTO + 0.08;
      const forma = new THREE.Shape(internos[sel].map(([x, z]) => new THREE.Vector2(x, -z)));
      selRelleno.geometry.dispose();
      selRelleno.geometry = new THREE.ShapeGeometry(forma).rotateX(-Math.PI / 2).translate(0, y - 0.01, 0);
      hoverMalla.visible = false;
    },
  };
}
