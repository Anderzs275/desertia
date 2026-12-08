// Urbanismo 3D: vías con veredas y señalización, plazas, anfiteatro, laguna,
// oficina de ventas, portal, postes de luz, río y bosques (miles de árboles
// instanciados: unas pocas llamadas de dibujo en total).
import * as THREE from 'three';
import { centroide, dentro, distSegmento, limites, orientarTriangulos, remuestrear } from './geo.js';
import { fbm } from './terreno.js';
import { CONFIG } from './config.js';

const VEREDA = 2.5;
let semilla = 4242;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
const col = (c) => new THREE.Color(c);

// Cinta (franja) de ancho constante a lo largo de una polilínea, siguiendo el terreno.
function cinta(pts, ancho, dy, nivel) {
  const pos = [];
  const lados = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let tz = b[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const h = ancho / 2;
    const iz = [p[0] - tz * h, p[1] + tx * h];
    const de = [p[0] + tz * h, p[1] - tx * h];
    return [
      [iz[0], nivel(iz[0], iz[1]) + dy, iz[1]],
      [de[0], nivel(de[0], de[1]) + dy, de[1]],
    ];
  });
  for (let i = 0; i < lados.length - 1; i++) {
    const [a, b] = lados[i];
    const [c, d] = lados[i + 1];
    pos.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  return pos;
}

// Trazos (líneas de carril) cada cierto intervalo, desplazados lateralmente.
function trazos(pts, lateral, largo, hueco, ancho, dy, nivel) {
  const salida = [];
  let acumulado = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.01) continue;
    const tx = (bx - ax) / l;
    const tz = (bz - az) / l;
    const nx = -tz;
    const nz = tx;
    for (let s = (largo + hueco - (acumulado % (largo + hueco))) % (largo + hueco); s + largo <= l; s += largo + hueco) {
      const x0 = ax + tx * s + nx * lateral;
      const z0 = az + tz * s + nz * lateral;
      salida.push(...cinta([[x0, z0], [x0 + tx * largo, z0 + tz * largo]], ancho, dy, nivel));
    }
    acumulado += l;
  }
  return salida;
}

function geometriaDe(pos) {
  orientarTriangulos(pos);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

function plano(poligono, y, color, roughness = 0.95) {
  const forma = new THREE.Shape(poligono.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(forma).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide }));
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

export function crearUrbanismo(mundo, datos, alt, { movil }) {
  const { scene } = mundo;
  const grupo = new THREE.Group();
  scene.add(grupo);
  const hValle = datos.entorno.alturaValle;
  const nivel = (x, z) => Math.max(alt.altura(x, z), hValle + 0.25);

  // ======================= VÍAS =======================
  const asfalto = [];
  const veredas = [];
  const bermas = [];
  const lineas = [];
  const jardineras = [];
  const lamparas = [];
  const palmeras = [];
  for (const v of datos.vias) {
    if (v.tipo === 'rotonda') {
      const [x, z] = v.puntos[0];
      const r = v.ancho / 2;
      const disco = (radio, y, arr) => {
        const g = new THREE.CircleGeometry(radio, 40).rotateX(-Math.PI / 2).translate(x, y, z);
        arr.push(...g.toNonIndexed().attributes.position.array);
      };
      disco(r + VEREDA, 0.05, veredas);
      disco(r, 0.09, asfalto);
      disco(4.5, 0.2, jardineras);
      continue;
    }
    const paso = v.tipo === 'carretera' ? 30 : 10;
    const pts = remuestrear(v.puntos, paso);
    asfalto.push(...cinta(pts, v.ancho, 0.09, nivel));
    if (v.tipo === 'calle' || v.tipo === 'avenida') veredas.push(...cinta(pts, v.ancho + VEREDA * 2, 0.05, nivel));
    else bermas.push(...cinta(pts, v.ancho + 3, 0.05, nivel));
    if (v.tipo === 'avenida') {
      jardineras.push(...cinta(pts, 3.2, 0.22, nivel));
      const carril = 1.6 + (v.ancho / 2 - 1.6) / 2;
      lineas.push(...trazos(pts, carril, 3.5, 6, 0.18, 0.12, nivel), ...trazos(pts, -carril, 3.5, 6, 0.18, 0.12, nivel));
      for (const [x, z] of remuestrear(v.puntos, 15).slice(1, -1)) palmeras.push([x, z]);
    }
    if (v.tipo === 'acceso' || v.tipo === 'carretera') {
      lineas.push(...trazos(pts, 0, 4, 8, 0.2, 0.12, nivel));
      if (v.tipo === 'carretera') {
        lineas.push(...trazos(pts, v.ancho / 2 - 0.5, 1000, 0.01, 0.18, 0.12, nivel), ...trazos(pts, -v.ancho / 2 + 0.5, 1000, 0.01, 0.18, 0.12, nivel));
      }
    }
    // postes cada ~34 m, alternando de lado
    if (v.tipo !== 'carretera') {
      const ps = remuestrear(v.puntos, 34);
      for (let i = 1; i < ps.length - 1; i++) {
        const [ax, az] = ps[i - 1];
        const [bx, bz] = ps[i + 1];
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const lado = i % 2 ? 1 : -1;
        const off = (v.ancho / 2 + 1) * lado;
        const x = ps[i][0] - ((bz - az) / l) * off;
        const z = ps[i][1] + ((bx - ax) / l) * off;
        lamparas.push([x, nivel(x, z), z]);
      }
    }
  }
  const malla = (pos, color, opciones = {}) => {
    const m = new THREE.Mesh(geometriaDe(pos), new THREE.MeshStandardMaterial({ color, roughness: 0.92, side: THREE.DoubleSide, ...opciones }));
    m.receiveShadow = true;
    grupo.add(m);
    return m;
  };
  malla(veredas, '#d8cfc1');
  malla(bermas, '#b9a891');
  malla(asfalto, '#6d6761', { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  malla(jardineras, '#9c9470');
  malla(lineas, '#f1ece0', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.6 });

  // ======================= RÍO =======================
  const rio = datos.entorno.rio;
  const agua = malla(cinta(rio.puntos, rio.ancho, 0, () => hValle - 1.4), '#3d5f5c', { roughness: 0.25, metalness: 0.1 });
  agua.receiveShadow = false;

  // ======================= PARQUES Y PLAZAS =======================
  const matCamino = new THREE.MeshStandardMaterial({ color: '#e4d8c6', roughness: 0.9 });
  const matAnillo = new THREE.MeshStandardMaterial({ color: '#b5533a', roughness: 0.85 });
  for (const p of datos.parques) {
    const b = limites(p.poligono);
    const [cx, cz] = centroide(p.poligono);
    if (p.tipo === 'plaza') {
      grupo.add(plano(p.poligono, 0.07, '#c9b393'));
      const anillo = new THREE.Mesh(new THREE.RingGeometry(8.5, 10.8, 48).rotateX(-Math.PI / 2), matAnillo);
      anillo.position.set(cx, 0.12, cz);
      anillo.receiveShadow = true;
      for (const [w, d] of [[b.xmax - b.xmin, 2.4], [2.4, b.zmax - b.zmin]]) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), matCamino);
        c.position.set(cx, 0.1, cz);
        c.receiveShadow = true;
        grupo.add(c);
      }
      const kiosko = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.5, 20), matCamino);
      kiosko.position.set(cx, 0.3, cz);
      kiosko.castShadow = true;
      grupo.add(anillo, kiosko);
    } else if (p.tipo === 'comercial') {
      grupo.add(plano(p.poligono, 0.07, '#d4ccc0'));
      // estacionamientos
      const lineasP = [];
      for (let x = b.xmin + 4; x < b.xmax - 4; x += 2.8) {
        if (Math.abs(x - cx) < 16) continue;
        lineasP.push(...cinta([[x, b.zmax - 1], [x, b.zmax - 6]], 0.14, 0.1, () => 0));
      }
      malla(lineasP, '#ffffff', { roughness: 0.6 });
    } else if (p.tipo === 'parque') {
      grupo.add(plano(p.poligono, 0.07, '#7c9f4d'));
    }
  }

  // ======================= HITOS =======================
  const matPiedra = new THREE.MeshStandardMaterial({ color: '#d9cfbf', roughness: 0.85 });
  const matBlanco = new THREE.MeshStandardMaterial({ color: '#f1ede6', roughness: 0.7 });
  const matOscuro = new THREE.MeshStandardMaterial({ color: '#4c5055', roughness: 0.7 });
  const matVidrio = new THREE.MeshStandardMaterial({ color: '#2d4253', roughness: 0.12, metalness: 0.5, emissive: '#ffcf8a', emissiveIntensity: 0 });
  const caja = (w, h, d, mat, x, y, z, rot = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = rot;
    m.castShadow = m.receiveShadow = true;
    grupo.add(m);
    return m;
  };
  for (const h of datos.hitos) {
    const [x, z] = h.pos;
    const y = alt.altura(x, z);
    if (h.tipo === 'anfiteatro') {
      const r = h.radio;
      const perfil = [];
      const g0 = r * 0.4;
      perfil.push(new THREE.Vector2(g0, 0));
      for (let k = 0; k < 7; k++) {
        perfil.push(new THREE.Vector2(g0 + k * 3, 0.45 * (k + 1)), new THREE.Vector2(g0 + (k + 1) * 3, 0.45 * (k + 1)));
      }
      perfil.push(new THREE.Vector2(g0 + 21, 0));
      const gradas = new THREE.Mesh(new THREE.LatheGeometry(perfil, 72, 0.55, Math.PI * 2 - 1.1), matPiedra);
      gradas.position.set(x, y, z);
      gradas.castShadow = gradas.receiveShadow = true;
      const escenario = new THREE.Mesh(new THREE.CylinderGeometry(g0 - 2, g0 - 2, 0.5, 40), matBlanco);
      escenario.position.set(x, y + 0.25, z);
      escenario.receiveShadow = true;
      const sendero = new THREE.Mesh(new THREE.RingGeometry(r + 12, r + 14.5, 96).rotateX(-Math.PI / 2), matCamino);
      sendero.position.set(x, y + 0.08, z);
      sendero.receiveShadow = true;
      grupo.add(gradas, escenario, sendero);
      for (let k = 0; k < 4; k++) {
        const t = (k / 4) * Math.PI * 2 + 0.6;
        caja(4, 2.6, 3, matOscuro, x + Math.cos(t) * (r + 13.2), y, z + Math.sin(t) * (r + 13.2), -t);
      }
    } else if (h.tipo === 'laguna') {
      const agua2 = new THREE.Mesh(
        new THREE.PlaneGeometry(h.ancho, h.fondo).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#1c5866', roughness: 0.08, metalness: 0.35 }),
      );
      agua2.position.set(x, y + 0.14, z);
      grupo.add(agua2);
      const m = 2.2;
      caja(h.ancho + m * 2, 0.45, m, matPiedra, x, y, z - h.fondo / 2 - m / 2);
      caja(h.ancho + m * 2, 0.45, m, matPiedra, x, y, z + h.fondo / 2 + m / 2);
      caja(m, 0.45, h.fondo, matPiedra, x - h.ancho / 2 - m / 2, y, z);
      caja(m, 0.45, h.fondo, matPiedra, x + h.ancho / 2 + m / 2, y, z);
      caja(2.6, 0.35, h.fondo / 2 + 2, new THREE.MeshStandardMaterial({ color: '#9b7a58', roughness: 0.8 }), x, y, z + h.fondo / 4 + 1);
      caja(7, 0.4, 7, matBlanco, x, y, z);
    } else if (h.tipo === 'oficina') {
      const rot = Math.atan2(h.dir[0], h.dir[1]);
      const cuerpo = caja(h.ancho, 4.4, h.fondo, matBlanco, x, y, z, rot);
      const vidrio = caja(h.ancho * 0.7, 3.2, 0.3, matVidrio, x + h.dir[0] * (h.fondo / 2 + 0.1), y + 0.4, z + h.dir[1] * (h.fondo / 2 + 0.1), rot);
      caja(h.ancho + 3, 0.5, h.fondo + 4, matOscuro, x + h.dir[0] * 1, y + 4.4, z + h.dir[1] * 1, rot);
      cuerpo.userData.nombre = h.nombre;
      vidrio.userData.noche = true;
    } else if (h.tipo === 'portal') {
      const [dx, dz] = h.dir;
      const nx = -dz;
      const nz = dx;
      const w = h.ancho / 2 + 1.5;
      const rot = Math.atan2(dx, dz);
      caja(2.4, 9, 2.4, matPiedra, x + nx * w, y, z + nz * w, rot);
      caja(2.4, 9, 2.4, matPiedra, x - nx * w, y, z - nz * w, rot);
      const viga = caja(h.ancho + 7, 2.2, 1.8, matOscuro, x, y + 9, z, rot + Math.PI / 2);
      const lienzo = document.createElement('canvas');
      lienzo.width = 1024;
      lienzo.height = 96;
      const ctx = lienzo.getContext('2d');
      ctx.fillStyle = '#4c5055';
      ctx.fillRect(0, 0, 1024, 96);
      ctx.fillStyle = '#f3e6cf';
      ctx.font = '600 50px "Geist Variable", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(CONFIG.nombre.toUpperCase().split('').join(' '), 512, 50);
      const tex = new THREE.CanvasTexture(lienzo);
      tex.colorSpace = THREE.SRGBColorSpace;
      for (const s of [1, -1]) {
        const letrero = new THREE.Mesh(new THREE.PlaneGeometry(h.ancho + 6, 2), new THREE.MeshBasicMaterial({ map: tex }));
        letrero.position.set(x + dx * 0.92 * s, y + 10.1, z + dz * 0.92 * s);
        letrero.rotation.y = rot + (s > 0 ? 0 : Math.PI);
        grupo.add(letrero);
      }
      viga.userData.portal = true;
    }
  }

  // ======================= ÁRBOLES =======================
  // Índice espacial para descartar árboles que caen sobre lotes, vías, plazas, etc.
  const CEL = 30;
  const celdas = new Map();
  const clave = (i, j) => i * 73856093 + j;
  const insertar = (item, b) => {
    for (let i = Math.floor(b.xmin / CEL); i <= Math.floor(b.xmax / CEL); i++)
      for (let j = Math.floor(b.zmin / CEL); j <= Math.floor(b.zmax / CEL); j++) {
        const k = clave(i, j);
        if (!celdas.has(k)) celdas.set(k, []);
        celdas.get(k).push(item);
      }
  };
  const caja2 = (b, m) => ({ xmin: b.xmin - m, xmax: b.xmax + m, zmin: b.zmin - m, zmax: b.zmax + m });
  for (const l of datos.lotes) insertar({ pol: l.poligono, m: 0 }, limites(l.poligono));
  for (const mz of datos.manzanas) insertar({ pol: mz.poligono, b: caja2(limites(mz.poligono), 1.5) }, caja2(limites(mz.poligono), 1.5));
  for (const p of datos.parques) if (p.tipo !== 'bosque') insertar({ pol: p.poligono, parque: true }, limites(p.poligono));
  for (const v of datos.vias) {
    if (v.tipo === 'rotonda') {
      const [x, z] = v.puntos[0];
      const r = v.ancho / 2 + VEREDA + 1;
      insertar({ c: [x, z], r }, { xmin: x - r, xmax: x + r, zmin: z - r, zmax: z + r });
      continue;
    }
    const ps = remuestrear(v.puntos, 25);
    const r = v.ancho / 2 + VEREDA + 1.2;
    for (let i = 0; i < ps.length - 1; i++) {
      const b = caja2(limites([ps[i], ps[i + 1]]), r);
      insertar({ a: ps[i], b2: ps[i + 1], r }, b);
    }
  }
  const circulo = (x, z, r) => insertar({ c: [x, z], r }, { xmin: x - r, xmax: x + r, zmin: z - r, zmax: z + r });
  for (const h of datos.hitos) {
    if (h.tipo === 'anfiteatro') circulo(...h.pos, h.radio + 16);
    else if (h.tipo === 'laguna') circulo(...h.pos, Math.hypot(h.ancho, h.fondo) / 2 + 4);
    else circulo(...h.pos, 24);
  }
  for (const v of datos.vistas) circulo(...v.pos, 10);
  {
    const ps = remuestrear(rio.puntos, 25);
    for (let i = 0; i < ps.length - 1; i++) insertar({ a: ps[i], b2: ps[i + 1], r: rio.ancho / 2 + 4 }, caja2(limites([ps[i], ps[i + 1]]), rio.ancho));
  }
  function bloqueado(x, z, ignorarParques) {
    const items = celdas.get(clave(Math.floor(x / CEL), Math.floor(z / CEL)));
    if (!items) return false;
    for (const it of items) {
      if (it.pol) {
        if (ignorarParques && it.parque) continue;
        if (it.b) {
          if (x >= it.b.xmin && x <= it.b.xmax && z >= it.b.zmin && z <= it.b.zmax) return true;
        } else if (dentro([x, z], it.pol)) return true;
      } else if (it.c) {
        if (Math.hypot(x - it.c[0], z - it.c[1]) < it.r) return true;
      } else if (distSegmento([x, z], it.a, it.b2) < it.r) return true;
    }
    return false;
  }

  const PALETAS = {
    bosque: [['#56733a', 3], ['#627f40', 3], ['#6e8c48', 2], ['#4a6430', 2], ['#7d8b4b', 1], ['#94713f', 1.2], ['#a77b46', 0.8]],
    ribera: [['#2e4925', 3], ['#3a582b', 3], ['#46612f', 2], ['#27401f', 2]],
    plaza: [['#5f803d', 2], ['#6f8f47', 2], ['#7e9a52', 1]],
    parque: [['#5f803d', 2], ['#6f8f47', 2], ['#527234', 1]],
  };
  const elegirColor = (paleta) => {
    const total = paleta.reduce((s, [, w]) => s + w, 0);
    let p = azar() * total;
    for (const [c, w] of paleta) if ((p -= w) < 0) return c;
    return paleta[0][0];
  };

  const arboles = [];
  for (const bq of datos.bosques) {
    const espacio = (bq.tipo === 'ribera' ? 6.5 : bq.tipo === 'bosque' ? 7 : 9) / Math.sqrt(bq.densidad);
    const b = limites(bq.poligono);
    const ignorar = bq.tipo === 'plaza' || bq.tipo === 'parque';
    for (let x = b.xmin; x < b.xmax; x += espacio) {
      for (let z = b.zmin; z < b.zmax; z += espacio) {
        const px = x + (azar() - 0.5) * espacio * 0.9;
        const pz = z + (azar() - 0.5) * espacio * 0.9;
        if (!dentro([px, pz], bq.poligono)) continue;
        if (bq.tipo === 'bosque' && fbm(px / 110 + 3, pz / 110) < 0.36) continue;
        if (bloqueado(px, pz, ignorar)) continue;
        const ribera = bq.tipo === 'ribera';
        const grande = ribera ? 1.15 : bq.tipo === 'bosque' ? 1 : 0.8;
        arboles.push({
          x: px,
          z: pz,
          y: ribera ? hValle : alt.altura(px, pz),
          r: (2.2 + azar() * 1.6) * grande,
          ancha: !ribera && azar() < 0.3,
          color: elegirColor(PALETAS[bq.tipo] ?? PALETAS.bosque),
        });
      }
    }
  }
  const maximo = movil ? 5500 : 13000;
  while (arboles.length > maximo) arboles.splice(Math.floor(azar() * arboles.length), 1);

  const detalle = movil ? 0 : 1;
  const geoCopa = new THREE.IcosahedronGeometry(1, detalle);
  const matCopa = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const copas = new THREE.InstancedMesh(geoCopa, matCopa, arboles.length);
  const troncos = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.22, 1, 5).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ color: '#6f563f', roughness: 1 }),
    arboles.length + palmeras.length,
  );
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const c = new THREE.Color();
  arboles.forEach((a, i) => {
    const alto = a.r * (a.ancha ? 0.9 : 1.25);
    m4.compose(v3.set(a.x, a.y, a.z), q.identity(), s3.set(a.r * 0.5, alto, a.r * 0.5));
    troncos.setMatrixAt(i, m4);
    m4.compose(
      v3.set(a.x, a.y + alto + a.r * (a.ancha ? 0.35 : 0.6), a.z),
      q.setFromEuler(e.set(azar(), azar() * 6, 0)),
      a.ancha ? s3.set(a.r * 1.35, a.r * 0.5, a.r * 1.35) : s3.set(a.r, a.r * 0.85, a.r),
    );
    copas.setMatrixAt(i, m4);
    copas.setColorAt(i, c.set(a.color).multiplyScalar(0.92 + azar() * 0.16));
  });

  // palmeras en las bermas centrales de las avenidas
  const hojas = new THREE.InstancedMesh(
    new THREE.ConeGeometry(3, 1.4, 7).rotateX(Math.PI),
    new THREE.MeshStandardMaterial({ color: '#5d8443', roughness: 0.9, flatShading: true }),
    palmeras.length,
  );
  palmeras.forEach(([x, z], i) => {
    const y = alt.altura(x, z) + 0.2;
    m4.compose(v3.set(x, y, z), q.identity(), s3.set(0.9, 8, 0.9));
    troncos.setMatrixAt(arboles.length + i, m4);
    m4.compose(v3.set(x, y + 8.3, z), q.setFromEuler(e.set(0, azar() * 3, 0)), s3.set(1, 1, 1));
    hojas.setMatrixAt(i, m4);
  });
  for (const im of [copas, troncos, hojas]) {
    im.castShadow = true;
    im.receiveShadow = true;
    grupo.add(im);
  }

  // ======================= POSTES DE LUZ =======================
  const nPost = lamparas.length;
  const postes = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.05, 0.09, 7, 5).translate(0, 3.5, 0),
    new THREE.MeshStandardMaterial({ color: '#3f3c3a', roughness: 0.6, metalness: 0.4 }),
    nPost,
  );
  const matFoco = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffcf86', emissiveIntensity: 0.05 });
  const focos = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 6).scale(1, 0.5, 1), matFoco, nPost);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 128;
  const ctx = lienzo.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,150,0.95)');
  grad.addColorStop(0.35, 'rgba(255,190,120,0.35)');
  grad.addColorStop(1, 'rgba(255,170,100,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const texLuz = new THREE.CanvasTexture(lienzo);
  texLuz.colorSpace = THREE.SRGBColorSpace;
  const matMancha = new THREE.MeshBasicMaterial({ map: texLuz, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const manchas = new THREE.InstancedMesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), matMancha, nPost);
  manchas.renderOrder = 2;
  lamparas.forEach(([x, y, z], i) => {
    m4.makeTranslation(x, y, z);
    postes.setMatrixAt(i, m4);
    m4.makeTranslation(x, y + 7.05, z);
    focos.setMatrixAt(i, m4);
    m4.makeTranslation(x, y + 0.35, z);
    manchas.setMatrixAt(i, m4);
  });
  postes.castShadow = true;
  manchas.visible = false;
  grupo.add(postes, focos, manchas);

  mundo.alCambiarNoche((t) => {
    matFoco.emissiveIntensity = 0.05 + t * 4;
    matMancha.opacity = t * 0.85;
    manchas.visible = t > 0.01;
    matVidrio.emissiveIntensity = t * 1.2;
  });

  // postes y palmeras: la vista de calle los esquiva para no quedar con uno delante de la cara
  const obstaculos = [...lamparas.map(([x, , z]) => [x, z]), ...palmeras];
  return { arboles: arboles.length, lamparas: nPost, obstaculos };
}
