// Autos de ambiente que circulan por las vías del masterplan.
// Cada auto recorre una vía por su carril derecho; al llegar al extremo da la vuelta y regresa
// por el otro carril. Todo va en unas pocas InstancedMesh (una por pieza), así que cuesta poco.
import * as THREE from 'three';
import { remuestrear } from './geo.js';

const COLORES = ['#e9e6e1', '#e9e6e1', '#2a2c30', '#8e9399', '#b8bcc2', '#9b2f2a', '#2d4f7c', '#c9b28c', '#3f5a48', '#f1f0ec'];
const VELOCIDAD = { calle: 8, avenida: 11, acceso: 11, carretera: 17 }; // m/s

export function crearAutos(mundo, datos, alt, { movil }) {
  const hValle = datos.entorno.alturaValle;
  const nivel = (x, z) => Math.max(alt.altura(x, z), hValle + 0.25) + 0.09;

  // recorridos: polilínea remuestreada + distancias acumuladas
  const rutas = datos.vias
    .filter((v) => VELOCIDAD[v.tipo] && v.puntos.length > 1)
    .map((v) => {
      const pts = remuestrear(v.puntos, 4);
      const acum = [0];
      for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      return { v, pts, acum, largo: acum.at(-1), carril: Math.min(v.ancho / 4, 3.2), vel: VELOCIDAD[v.tipo] };
    })
    .filter((r) => r.largo > 60);
  if (!rutas.length) return null;

  // reparto de autos según el largo de cada vía (más largo, más autos), con un mínimo de separación
  const total = rutas.reduce((s, r) => s + r.largo, 0);
  const n = movil ? 22 : 54;
  const autos = [];
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  for (const r of rutas) {
    const k = Math.max(r.v.tipo === 'calle' ? 0 : 1, Math.round((r.largo / total) * n));
    for (let i = 0; i < k; i++) {
      // ida y vuelta forman un circuito de largo 2L; repartidos de forma pareja más un poco de azar
      const s = ((i + azar() * 0.6) / k) * r.largo * 2;
      autos.push({ r, s, color: COLORES[Math.floor(azar() * COLORES.length)], vel: r.vel * (0.9 + azar() * 0.2) });
    }
  }
  // en una misma vía todos van a la misma velocidad: no se atraviesan entre sí
  for (const r of rutas) {
    const mios = autos.filter((a) => a.r === r);
    const vel = mios.reduce((s, a) => s + a.vel, 0) / (mios.length || 1);
    for (const a of mios) a.vel = vel;
  }
  const N = autos.length;

  // piezas (medidas en metros; el auto mira hacia +z)
  const piezas = [
    { geo: new THREE.BoxGeometry(1.8, 0.62, 4.3).translate(0, 0.62, 0), mat: new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 }), color: true, sombra: true },
    { geo: new THREE.BoxGeometry(1.58, 0.56, 2.2).translate(0, 1.2, -0.25), mat: new THREE.MeshStandardMaterial({ color: '#25292e', roughness: 0.2, metalness: 0.3 }), sombra: true },
    { geo: new THREE.BoxGeometry(1.9, 0.62, 0.62).translate(0, 0.31, 1.35), mat: new THREE.MeshStandardMaterial({ color: '#16171a', roughness: 0.9 }) },
    { geo: new THREE.BoxGeometry(1.9, 0.62, 0.62).translate(0, 0.31, -1.35), mat: null },
    { geo: new THREE.BoxGeometry(1.5, 0.16, 0.06).translate(0, 0.72, 2.16), mat: new THREE.MeshStandardMaterial({ color: '#f4f1e8', emissive: '#fff3d0', emissiveIntensity: 0 }), faro: true },
    { geo: new THREE.BoxGeometry(1.5, 0.14, 0.06).translate(0, 0.74, -2.16), mat: new THREE.MeshStandardMaterial({ color: '#7d1d18', emissive: '#ff2a1a', emissiveIntensity: 0 }), faro: true },
  ];
  piezas[3].mat = piezas[2].mat;
  const grupo = new THREE.Group();
  for (const p of piezas) {
    p.malla = new THREE.InstancedMesh(p.geo, p.mat, N);
    p.malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    p.malla.castShadow = !!p.sombra && !movil;
    p.malla.frustumCulled = false;
    if (p.color) {
      const c = new THREE.Color();
      autos.forEach((a, i) => p.malla.setColorAt(i, c.set(a.color)));
    }
    grupo.add(p.malla);
  }
  mundo.scene.add(grupo);

  mundo.alCambiarNoche((t) => {
    for (const p of piezas) if (p.faro) p.mat.emissiveIntensity = t * 2.2;
  });

  // posición sobre la vía a la distancia s del circuito (0..2L): ida por un carril, vuelta por el otro
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const uno = new THREE.Vector3(1, 1, 1);
  const eje = new THREE.Vector3(0, 1, 0);
  function colocar(a, i) {
    const { pts, acum, largo, carril } = a.r;
    const vuelta = a.s > largo;
    const d = vuelta ? 2 * largo - a.s : a.s;
    let j = a.j ?? 0;
    while (j < acum.length - 2 && acum[j + 1] < d) j++;
    while (j > 0 && acum[j] > d) j--;
    a.j = j;
    const [x0, z0] = pts[j];
    const [x1, z1] = pts[j + 1];
    const l = acum[j + 1] - acum[j] || 1;
    const u = (d - acum[j]) / l;
    let tx = (x1 - x0) / l;
    let tz = (z1 - z0) / l;
    if (vuelta) {
      tx = -tx;
      tz = -tz;
    }
    // carril derecho según el sentido de marcha
    const x = x0 + (x1 - x0) * u - tz * carril;
    const z = z0 + (z1 - z0) * u + tx * carril;
    pos.set(x, nivel(x, z), z);
    q.setFromAxisAngle(eje, Math.atan2(tx, tz));
    m.compose(pos, q, uno);
    for (const p of piezas) p.malla.setMatrixAt(i, m);
  }

  autos.forEach(colocar);
  mundo.alCuadro.push((dt) => {
    const paso = Math.min(dt || 0, 0.1);
    if (!paso) return;
    autos.forEach((a, i) => {
      a.s = (a.s + a.vel * paso) % (a.r.largo * 2);
      colocar(a, i);
    });
    for (const p of piezas) p.malla.instanceMatrix.needsUpdate = true;
  });

  return { grupo, cantidad: N };
}
