// Geometría 2D en el plano (x, z), en metros. Sin dependencias: la usan
// el generador de datos (Node) y el visor (navegador).

export function areaConSigno(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i];
    const [x2, z2] = p[(i + 1) % p.length];
    s += x1 * z2 - x2 * z1;
  }
  return s / 2;
}

export const area = (p) => Math.abs(areaConSigno(p));

export function centroide(p) {
  const a = areaConSigno(p);
  if (Math.abs(a) < 1e-6) {
    return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  }
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i];
    const [x2, z2] = p[(i + 1) % p.length];
    const k = x1 * z2 - x2 * z1;
    cx += (x1 + x2) * k;
    cz += (z1 + z2) * k;
  }
  return [cx / (6 * a), cz / (6 * a)];
}

// Desplaza el contorno de un polígono: d > 0 lo agranda, d < 0 lo achica (esquinas a inglete).
export function desplazar(p, d) {
  const s = Math.sign(areaConSigno(p)) || 1;
  const n = p.length;
  const normal = (a, b) => {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    return [(s * dz) / l, (-s * dx) / l];
  };
  return p.map((cur, i) => {
    const n1 = normal(p[(i - 1 + n) % n], cur);
    const n2 = normal(cur, p[(i + 1) % n]);
    let mx = n1[0] + n2[0];
    let mz = n1[1] + n2[1];
    const l = Math.hypot(mx, mz) || 1;
    mx /= l;
    mz /= l;
    const k = d / Math.max(0.35, mx * n1[0] + mz * n1[1]);
    return [cur[0] + mx * k, cur[1] + mz * k];
  });
}

export function dentro([x, z], p) {
  let adentro = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i];
    const [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) adentro = !adentro;
  }
  return adentro;
}

export function distSegmento([x, z], [ax, az], [bx, bz]) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

export function distPolilinea(pt, pts) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distSegmento(pt, pts[i], pts[i + 1]));
  return d;
}

export function distPoligono(pt, p) {
  if (dentro(pt, p)) return 0;
  let d = Infinity;
  for (let i = 0; i < p.length; i++) d = Math.min(d, distSegmento(pt, p[i], p[(i + 1) % p.length]));
  return d;
}

export function largo(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return s;
}

// Remuestrea una polilínea con puntos cada `paso` metros (conserva los extremos).
export function remuestrear(pts, paso) {
  const salida = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(l / paso));
    for (let k = 1; k <= n; k++) salida.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return salida;
}

// Curva suave (Catmull-Rom) que pasa por los puntos de control.
export function curva(ctrl, pasos = 12) {
  const salida = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let k = 0; k < pasos; k++) {
      const t = k / pasos;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      salida.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  salida.push(ctrl[ctrl.length - 1]);
  return salida;
}

// Devuelve los tramos de la polilínea que quedan dentro del polígono.
export function recortar(pts, poligono, paso = 3) {
  const densa = remuestrear(pts, paso);
  const tramos = [];
  let actual = [];
  for (const p of densa) {
    if (dentro(p, poligono)) actual.push(p);
    else if (actual.length) {
      if (actual.length > 1) tramos.push(actual);
      actual = [];
    }
  }
  if (actual.length > 1) tramos.push(actual);
  return tramos;
}

export function limites(puntos) {
  let xmin = Infinity;
  let xmax = -Infinity;
  let zmin = Infinity;
  let zmax = -Infinity;
  for (const [x, z] of puntos) {
    if (x < xmin) xmin = x;
    if (x > xmax) xmax = x;
    if (z < zmin) zmin = z;
    if (z > zmax) zmax = z;
  }
  return { xmin, xmax, zmin, zmax };
}

export const lado = (p, i) => Math.hypot(p[(i + 1) % p.length][0] - p[i][0], p[(i + 1) % p.length][1] - p[i][1]);

// Marco local de un lote: frente (dos primeros vértices) y dirección hacia el fondo.
export function marcoLote(lote) {
  const p = lote.poligono;
  const [cx, cz] = centroide(p);
  const fx = (p[0][0] + p[1][0]) / 2;
  const fz = (p[0][1] + p[1][1]) / 2;
  let ux = p[1][0] - p[0][0];
  let uz = p[1][1] - p[0][1];
  const lu = Math.hypot(ux, uz) || 1;
  ux /= lu;
  uz /= lu;
  // hacia adentro: perpendicular al frente que apunta al centro del lote
  let ix = -uz;
  let iz = ux;
  if ((cx - fx) * ix + (cz - fz) * iz < 0) {
    ix = -ix;
    iz = -iz;
  }
  return { cx, cz, fx, fz, ux, uz, ix, iz };
}


// Corrige el sentido de cada triángulo para que su cara frontal mire hacia su normal.
// Con DoubleSide three.js invierte la normal en las caras traseras: sin esto
// la mitad de las superficies planas se iluminarían "desde abajo" y saldrían oscuras.
// pos: [x,y,z,...] por vértice (triángulos sueltos); nor: igual, o null = todas hacia arriba.
export function orientarTriangulos(pos, nor = null) {
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2];
    const ux = pos[t + 3] - ax, uy = pos[t + 4] - ay, uz = pos[t + 5] - az;
    const vx = pos[t + 6] - ax, vy = pos[t + 7] - ay, vz = pos[t + 8] - az;
    const gx = uy * vz - uz * vy;
    const gy = uz * vx - ux * vz;
    const gz = ux * vy - uy * vx;
    const d = nor ? gx * nor[t] + gy * nor[t + 1] + gz * nor[t + 2] : gy;
    if (d >= 0) continue;
    for (let k = 0; k < 3; k++) {
      const a = t + 3 + k;
      const b = t + 6 + k;
      [pos[a], pos[b]] = [pos[b], pos[a]];
      if (nor) [nor[a], nor[b]] = [nor[b], nor[a]];
    }
  }
  return pos;
}
