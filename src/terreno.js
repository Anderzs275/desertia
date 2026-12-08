// Terreno: desierto erosionado alrededor de una meseta nivelada (el proyecto),
// valle agrícola con río al este y montañas/volcanes al fondo.
// El relieve se calcula en JS (altura) y el color en un shader procedural, así
// no hay que descargar texturas. Si se configura una ortofoto (render o dron),
// se pinta encima del terreno.
import * as THREE from 'three';
import { distPoligono } from './geo.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const suave = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (i, j) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function ruido(x, z) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = x - i;
  const fz = z - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j);
  const b = hash(i + 1, j);
  const c = hash(i, j + 1);
  const d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, octavas = 4) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let o = 0; o < octavas; o++) {
    s += a * ruido(x * f + o * 17.3, z * f - o * 9.1);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}
function volcan(x, z, cx, cz, radio, alto) {
  const d = Math.hypot(x - cx, z - cz);
  if (d > radio) return 0;
  const t = 1 - d / radio;
  return alto * Math.pow(t, 1.6) * (0.86 + 0.28 * fbm(x / 260, z / 260, 3)) - suave(0.94, 1, t) * alto * 0.05;
}

// ---------- función de altura (la usan también vías, árboles y cámara) ----------
export function crearAltura(datos) {
  const { xmin, xmax, zmin, zmax } = datos.limites;
  const M = 360;
  const CEL = 10;
  const gx0 = xmin - M;
  const gz0 = zmin - M;
  const nx = Math.ceil((xmax - xmin + 2 * M) / CEL) + 1;
  const nz = Math.ceil((zmax - zmin + 2 * M) / CEL) + 1;
  const grilla = new Float32Array(nx * nz);
  const polis = datos.etapas.map((e) => e.poligono);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const p = [gx0 + i * CEL, gz0 + j * CEL];
      let d = Infinity;
      for (const pol of polis) d = Math.min(d, distPoligono(p, pol));
      grilla[j * nx + i] = d;
    }
  }
  function distDesarrollo(x, z) {
    const fx = (x - gx0) / CEL;
    const fz = (z - gz0) / CEL;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) {
      const dx = Math.max(gx0 - x, 0, x - (gx0 + (nx - 1) * CEL));
      const dz = Math.max(gz0 - z, 0, z - (gz0 + (nz - 1) * CEL));
      return M + Math.hypot(dx, dz);
    }
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const a = grilla[j * nx + i];
    const b = grilla[j * nx + i + 1];
    const c = grilla[(j + 1) * nx + i];
    const d = grilla[(j + 1) * nx + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  const [v0, v1] = datos.entorno.valle;
  const hValle = datos.entorno.alturaValle;
  const rio = datos.entorno.rio.puntos;
  const rz0 = rio[0][1];
  const rdz = rio[1][1] - rio[0][1];
  const rioX = (z) => {
    const f = clamp((z - rz0) / rdz, 0, rio.length - 1.001);
    const i = Math.floor(f);
    return rio[i][0] + (rio[i + 1][0] - rio[i][0]) * (f - i);
  };
  const cx = (xmin + xmax) / 2;
  const cz = (zmin + zmax) / 2;

  function mascaras(x, z) {
    const d = distDesarrollo(x, z);
    const llano = 1 - suave(15, 150, d);
    const valle = suave(v0, v0 + 110, x) * (1 - suave(v1 + 110, v1 + 300, x));
    return { d, llano, valle };
  }

  function altura(x, z) {
    const { d, llano, valle } = mascaras(x, z);
    const n = fbm(x / 380, z / 380, 4);
    const crestas = 1 - Math.abs(fbm(x / 140 + 7.3, z / 140 - 2.1, 4) * 2 - 1);
    const amp = 20 + 120 * suave(150, 1200, d);
    let h = amp * (0.75 * (n - 0.42) + 0.65 * crestas * crestas * crestas) * (1 - llano);
    const fondoValle = hValle + (fbm(x / 140, z / 140, 2) - 0.5) * 1.2;
    h += (fondoValle - h) * valle;
    h -= 2.6 * (1 - suave(9, 26, Math.abs(x - rioX(z)))) * valle;
    const r = Math.hypot(x - cx, z - cz);
    h += suave(1900, 4200, r) * (140 + 520 * fbm(x / 800, z / 800, 4));
    h += volcan(x, z, 2900, -5200, 2600, 2100) + volcan(x, z, 300, -5900, 2000, 1500);
    return h;
  }

  return { altura, mascaras, rioX, distDesarrollo };
}

// ---------- malla + shader ----------
const GLSL_RUIDO = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
`;

export function crearTerreno(datos, alt, { movil, ortofoto }) {
  const { xmin, xmax, zmin, zmax } = datos.limites;
  const cx = (xmin + xmax) / 2;
  const cz = (zmin + zmax) / 2;
  const TAM = 7000;
  const SEG = movil ? 380 : 620;
  // malla más densa al centro (donde está el proyecto) y más gruesa hacia los bordes
  const geo = new THREE.PlaneGeometry(2, 2, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const mascara = new Float32Array(pos.count * 2);
  const curvar = (u) => Math.sign(u) * Math.pow(Math.abs(u), 1.7);
  for (let i = 0; i < pos.count; i++) {
    const x = cx + curvar(pos.getX(i)) * TAM;
    const z = cz + curvar(pos.getZ(i)) * TAM;
    const m = alt.mascaras(x, z);
    pos.setXYZ(i, x, alt.altura(x, z), z);
    const cerca = Math.abs(x - alt.rioX(z));
    const campo = m.valle * suave(20, 45, cerca) * (1 - suave(1180, 1235, x)) * (1 - suave(-30, -5, -Math.abs(z - 55)));
    mascara[i * 2] = m.llano;
    mascara[i * 2 + 1] = campo;
  }
  geo.setAttribute('aMascara', new THREE.BufferAttribute(mascara, 2));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const uniformes = {
    uOrto: { value: null },
    uOrtoLim: { value: new THREE.Vector4() },
  };
  if (ortofoto) {
    const tex = new THREE.TextureLoader().load(ortofoto.url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    uniformes.uOrto.value = tex;
    uniformes.uOrtoLim.value.set(ortofoto.xmin, ortofoto.zmin, ortofoto.xmax, ortofoto.zmax);
    mat.defines = { USAR_ORTO: '' };
  }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniformes);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aMascara; varying vec2 vMascara; varying vec3 vPosM; varying vec3 vNorM;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMascara = aMascara; vPosM = position; vNorM = normal;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vMascara; varying vec3 vPosM; varying vec3 vNorM;
        uniform sampler2D uOrto; uniform vec4 uOrtoLim;
        ${GLSL_RUIDO}
        vec3 colorTerreno() {
          vec2 p = vPosM.xz;
          float pend = 1.0 - clamp(normalize(vNorM).y, 0.0, 1.0);
          float n1 = fbm(p * 0.004);
          float n2 = fbm(p * 0.028 + 3.7);
          float n3 = fbm(p * 0.21 - 1.3);
          float vetas = 1.0 - abs(fbm(vec2(p.x * 0.011 + n1 * 4.0, p.y * 0.045)) * 2.0 - 1.0);
          vec3 palido = lin(vec3(0.88, 0.85, 0.80));
          vec3 arena = lin(vec3(0.81, 0.69, 0.57));
          vec3 oxido = lin(vec3(0.74, 0.50, 0.37));
          vec3 oscuro = lin(vec3(0.56, 0.37, 0.28));
          vec3 c = mix(palido, arena, smoothstep(0.32, 0.68, n2));
          c = mix(c, oxido, smoothstep(0.05, 0.26, pend + (n1 - 0.5) * 0.25));
          c = mix(c, oscuro, smoothstep(0.28, 0.6, pend) * 0.75);
          c = mix(c, palido, pow(vetas, 7.0) * 0.5 * (1.0 - smoothstep(0.15, 0.45, pend)));
          c *= 0.9 + 0.2 * n3;
          vec3 llano = mix(lin(vec3(0.80, 0.70, 0.59)), lin(vec3(0.73, 0.61, 0.50)), smoothstep(0.3, 0.7, n2)) * (0.94 + 0.12 * n3);
          c = mix(c, llano, vMascara.x);
          if (vMascara.y > 0.01) {
            vec2 q = vec2(p.x * 0.94 + p.y * 0.34, -p.x * 0.34 + p.y * 0.94);
            vec2 t = q / vec2(64.0, 118.0);
            vec2 celda = floor(t);
            vec2 f = fract(t);
            float r = h21(celda + 3.1);
            vec3 cultivo = r < 0.34 ? lin(vec3(0.30, 0.40, 0.18)) : r < 0.6 ? lin(vec3(0.18, 0.27, 0.12)) : r < 0.8 ? lin(vec3(0.62, 0.56, 0.36)) : lin(vec3(0.47, 0.38, 0.27));
            cultivo *= 0.82 + 0.32 * fbm(p * 0.09 + r * 10.0);
            cultivo *= 0.92 + 0.08 * sin(q.y * 1.6 + r * 6.0);
            float borde = smoothstep(0.0, 0.025, f.x) * smoothstep(1.0, 0.975, f.x) * smoothstep(0.0, 0.015, f.y) * smoothstep(1.0, 0.985, f.y);
            cultivo = mix(lin(vec3(0.38, 0.32, 0.24)), cultivo, borde);
            c = mix(c, cultivo, vMascara.y);
          }
          c = mix(c, lin(vec3(0.95, 0.95, 0.96)), smoothstep(1650.0, 1850.0, vPosM.y + n2 * 140.0));
          #ifdef USAR_ORTO
            vec2 uv = (p - uOrtoLim.xy) / (uOrtoLim.zw - uOrtoLim.xy);
            if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) c = texture2D(uOrto, vec2(uv.x, 1.0 - uv.y)).rgb;
          #endif
          return c;
        }`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb = colorTerreno();`);
  };
  const malla = new THREE.Mesh(geo, mat);
  malla.receiveShadow = true;
  return malla;
}
