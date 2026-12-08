// Núcleo 3D: renderer, cámara, controles, cielo, luces, ciclo día/noche,
// vuelos de cámara, encuadres, modo "vista de calle" y capturas para miniaturas.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { limites } from './geo.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const suave = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
let semilla = 7;
const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;

const PALETA = {
  dia: {
    cielo: '#6c9fd2', horizonte: '#efe0cc', suelo: '#e4d3bb',
    sol: '#fff1de', solI: 3.0, hemiCielo: '#dce9ff', hemiSuelo: '#c6a27f', hemiI: 1.1, exposicion: 1.0,
  },
  noche: {
    cielo: '#040918', horizonte: '#1a2442', suelo: '#0c1122',
    sol: '#8ea8ff', solI: 0.3, hemiCielo: '#3a4f8a', hemiSuelo: '#161a2a', hemiI: 0.34, exposicion: 1.05,
  },
};
for (const p of Object.values(PALETA)) for (const k in p) if (typeof p[k] === 'string') p[k] = new THREE.Color(p[k]);

const DIR_SOL = new THREE.Vector3(-0.55, 0.66, 0.5).normalize();

export function crearEscena(canvas, datos, { insets = () => ({ izq: 0, der: 0, arriba: 0, abajo: 0 }), movil = false } = {}) {
  const lim = datos.limites;
  const centro = new THREE.Vector3((lim.xmin + lim.xmax) / 2, 0, (lim.zmin + lim.zmax) / 2);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, movil ? 1.6 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(PALETA.dia.horizonte.clone(), 1400, 11000);

  const camera = new THREE.PerspectiveCamera(40, 1, 1, 40000);
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  const LIMITES_MAPA = { min: 14, max: 3400, polar: 1.38 };
  Object.assign(controls, { minDistance: LIMITES_MAPA.min, maxDistance: LIMITES_MAPA.max, maxPolarAngle: LIMITES_MAPA.polar });

  // ---------- cielo y estrellas ----------
  const uCielo = {
    cielo: { value: PALETA.dia.cielo.clone() },
    horizonte: { value: PALETA.dia.horizonte.clone() },
    suelo: { value: PALETA.dia.suelo.clone() },
  };
  const cielo = new THREE.Mesh(
    new THREE.SphereGeometry(30000, 32, 16),
    new THREE.ShaderMaterial({
      uniforms: uCielo,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 cielo; uniform vec3 horizonte; uniform vec3 suelo; varying vec3 vDir;
        void main() {
          float h = vDir.y;
          vec3 c = h > 0.0 ? mix(horizonte, cielo, pow(clamp(h * 1.5, 0.0, 1.0), 0.55)) : mix(horizonte, suelo, clamp(-h * 6.0, 0.0, 1.0));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  cielo.renderOrder = -1;
  cielo.frustumCulled = false;
  scene.add(cielo);
  const pe = [];
  for (let i = 0; i < 1600; i++) {
    const t = azar() * Math.PI * 2;
    const y = 0.06 + azar() * 0.94;
    const r = Math.sqrt(1 - y * y);
    pe.push(Math.cos(t) * r * 26000, y * 26000, Math.sin(t) * r * 26000);
  }
  const gEst = new THREE.BufferGeometry();
  gEst.setAttribute('position', new THREE.Float32BufferAttribute(pe, 3));
  const matEstrellas = new THREE.PointsMaterial({ color: '#fff', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const estrellas = new THREE.Points(gEst, matEstrellas);
  estrellas.frustumCulled = false;
  scene.add(estrellas);

  // ---------- luces (la sombra sigue a la cámara) ----------
  const hemi = new THREE.HemisphereLight(PALETA.dia.hemiCielo, PALETA.dia.hemiSuelo, PALETA.dia.hemiI);
  const sol = new THREE.DirectionalLight(PALETA.dia.sol, PALETA.dia.solI);
  sol.castShadow = true;
  const tamSombra = movil ? 1024 : 2048;
  sol.shadow.mapSize.set(tamSombra, tamSombra);
  sol.shadow.bias = -0.0003;
  sol.shadow.normalBias = 0.6;
  Object.assign(sol.shadow.camera, { near: 10, far: 6000 });
  scene.add(hemi, sol, sol.target);
  let tamActual = 0;
  function seguirSombra(centroSombra = controls.target, dist = camera.position.distanceTo(controls.target)) {
    const tam = clamp(dist * 0.7, 70, 1300);
    if (Math.abs(tam - tamActual) / tam > 0.06) {
      tamActual = tam;
      Object.assign(sol.shadow.camera, { left: -tam, right: tam, top: tam, bottom: -tam });
      sol.shadow.camera.updateProjectionMatrix();
    }
    const paso = (tamActual * 2) / tamSombra;
    const x = Math.round(centroSombra.x / paso) * paso;
    const z = Math.round(centroSombra.z / paso) * paso;
    sol.target.position.set(x, 0, z);
    sol.position.set(x, 0, z).addScaledVector(DIR_SOL, 3000);
  }

  // ---------- día / noche ----------
  let noche = 0;
  let nocheObjetivo = 0;
  const oyentesNoche = [];
  function aplicarNoche(t) {
    const D = PALETA.dia;
    const N = PALETA.noche;
    uCielo.cielo.value.lerpColors(D.cielo, N.cielo, t);
    uCielo.horizonte.value.lerpColors(D.horizonte, N.horizonte, t);
    uCielo.suelo.value.lerpColors(D.suelo, N.suelo, t);
    scene.fog.color.copy(uCielo.horizonte.value);
    sol.color.lerpColors(D.sol, N.sol, t);
    sol.intensity = D.solI + (N.solI - D.solI) * t;
    hemi.color.lerpColors(D.hemiCielo, N.hemiCielo, t);
    hemi.groundColor.lerpColors(D.hemiSuelo, N.hemiSuelo, t);
    hemi.intensity = D.hemiI + (N.hemiI - D.hemiI) * t;
    renderer.toneMappingExposure = D.exposicion + (N.exposicion - D.exposicion) * t;
    matEstrellas.opacity = suave(0.4, 1, t);
    for (const fn of oyentesNoche) fn(t);
  }

  // ---------- vuelos ----------
  let vuelo = null;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // ruta: vuelo "de cine" por puntos intermedios (vista de calle). La cámara sigue una curva
  // y mira siempre hacia otra curva de puntos de interés; se mueve a mano porque las
  // restricciones de OrbitControls de la vista de calle la arrastrarían por el suelo.
  const lerp = THREE.MathUtils.lerp;
  const _p = new THREE.Vector3();
  function volarA(pos, obj, duracion = 1300, alTerminar, { ruta = null, fov = null } = {}) {
    vuelo = {
      dp: camera.position.clone(),
      dobj: controls.target.clone(),
      pos: pos.clone(),
      obj: obj.clone(),
      t0: performance.now(),
      duracion: reducido() ? 1 : duracion,
      alTerminar,
      fov0: camera.fov,
      fov1: fov ?? camera.fov,
    };
    if (ruta) {
      vuelo.curvaPos = new THREE.CatmullRomCurve3([vuelo.dp, ...ruta.pos, vuelo.pos], false, 'centripetal');
      vuelo.curvaMira = new THREE.CatmullRomCurve3([vuelo.dobj, ...ruta.mira, ruta.miraFin ?? vuelo.obj], false, 'centripetal');
    }
  }
  function terminarFov() {
    if (vuelo && camera.fov !== vuelo.fov1) {
      camera.fov = vuelo.fov1;
      camera.updateProjectionMatrix();
    }
  }
  controls.addEventListener('start', () => {
    giro = null;
    if (vuelo && modo === 'mapa') {
      terminarFov();
      vuelo = null;
    }
  });

  // Posición de cámara que encuadra un área, dejando libre lo que tapan los paneles.
  function calcularEncuadre(puntos, { elevacion = 55, azimut = null, margen = 1.08, sinInsets = false, aspecto = null } = {}) {
    const b = limites(puntos);
    const c = new THREE.Vector3((b.xmin + b.xmax) / 2, 0, (b.zmin + b.zmax) / 2);
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    const asp = aspecto ?? w / h;
    const ins = sinInsets ? { izq: 0, der: 0, arriba: 0, abajo: 0 } : insets();
    const wu = Math.max(120, w - ins.izq - ins.der);
    const hu = Math.max(120, h - ins.arriba - ins.abajo);
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let az = azimut;
    if (az === null) {
      const d = new THREE.Vector3().subVectors(camera.position, controls.target);
      az = Math.atan2(d.x, d.z);
    }
    const el = THREE.MathUtils.degToRad(elevacion);
    // medidas del área en ejes de pantalla (ancho y profundidad vistos desde el azimut)
    const derecha = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    const adelante = new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az));
    let ancho = 0;
    let prof = 0;
    for (const [x, z] of puntos) {
      const dx = x - c.x;
      const dz = z - c.z;
      ancho = Math.max(ancho, Math.abs(dx * derecha.x + dz * derecha.z));
      prof = Math.max(prof, Math.abs(dx * adelante.x + dz * adelante.z));
    }
    const distH = (ancho * margen) / (tv * asp * (wu / w));
    const distV = (prof * margen * Math.sin(el)) / (tv * (hu / h));
    const dist = clamp(Math.max(distH, distV, 60), 60, LIMITES_MAPA.max);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const mpp = (2 * dist * tv) / h;
    const ox = (ins.izq - ins.der) / 2;
    const oy = (ins.arriba - ins.abajo) / 2;
    const obj = c.clone().addScaledVector(derecha, -ox * mpp).addScaledVector(adelante, (oy * mpp) / Math.max(0.3, Math.sin(el)));
    return { pos: obj.clone().addScaledVector(dir, dist), obj };
  }
  function encuadrar(puntos, opciones = {}, duracion = 1400) {
    const { pos, obj } = calcularEncuadre(puntos, opciones);
    volarA(pos, obj, duracion);
  }

  function zoom(factor) {
    const d = new THREE.Vector3().subVectors(camera.position, controls.target);
    const l = clamp(d.length() * factor, controls.minDistance, controls.maxDistance);
    volarA(controls.target.clone().addScaledVector(d.normalize(), l), controls.target, 450);
  }

  // ---------- vista de calle ----------
  let modo = 'mapa';
  let guardado = null;
  let calle = null;
  const OJO = 1.65;
  function entrarCalle(x, z, dx, dz, alturaSuelo = 0, alLlegar) {
    if (modo === 'mapa') guardado = { pos: camera.position.clone(), obj: controls.target.clone() };
    modo = 'calle';
    const ojo = new THREE.Vector3(x, alturaSuelo + OJO, z);
    const mira = ojo.clone().add(new THREE.Vector3(dx, -0.03, dz).normalize().multiplyScalar(0.6));
    Object.assign(controls, {
      enablePan: false,
      enableZoom: false,
      minDistance: 0.1,
      maxDistance: 2,
      minPolarAngle: 1.05,
      maxPolarAngle: 1.95,
      rotateSpeed: -0.35,
      zoomToCursor: false,
    });
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    // se acerca por detrás y desde arriba mirando el punto, y baja a la altura de los ojos
    const v = new THREE.Vector3(dx, -0.03, dz).normalize();
    const plano = new THREE.Vector3(dx, 0, dz).normalize();
    const alto = ojo.clone().addScaledVector(plano, -70).setY(alturaSuelo + 45);
    const suelo = ojo.clone().addScaledVector(plano, 25).setY(alturaSuelo);
    calle = { alto, suelo, horizonte: ojo.clone().addScaledVector(v, 50) };
    volarA(ojo, mira, 2600, alLlegar, { ruta: { pos: [alto], mira: [suelo], miraFin: calle.horizonte }, fov: 62 });
  }
  // gira la mirada en la calle (ángulo > 0: a la izquierda) sin mover al observador
  let giro = null;
  function girarCalle(angulo) {
    if (modo !== 'calle' || vuelo) return;
    const base = giro ? giro.v0.clone().applyAxisAngle(EJE_Y, giro.ang) : controls.target.clone().sub(camera.position);
    giro = { v0: base, ang: angulo, t0: performance.now(), duracion: reducido() ? 1 : 450 };
  }
  const EJE_Y = new THREE.Vector3(0, 1, 0);
  const _g = new THREE.Vector3();
  function salirCalle() {
    if (modo !== 'calle') return;
    modo = 'mapa';
    giro = null;
    Object.assign(controls, {
      enablePan: true,
      enableZoom: true,
      minDistance: LIMITES_MAPA.min,
      maxDistance: LIMITES_MAPA.max,
      minPolarAngle: 0,
      maxPolarAngle: LIMITES_MAPA.polar,
      rotateSpeed: 1,
      zoomToCursor: true,
    });
    controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
    controls.touches.ONE = THREE.TOUCH.PAN;
    if (guardado && calle) {
      // la mirada parte de hacia donde mira ahora (pudo girar en la calle), no del objetivo a 0.6 m
      const frente = controls.target.clone().sub(camera.position).setLength(50).add(camera.position);
      controls.target.copy(frente);
      volarA(guardado.pos, guardado.obj, 2200, null, { ruta: { pos: [calle.alto], mira: [calle.suelo] }, fov: 40 });
    } else if (guardado) volarA(guardado.pos, guardado.obj, 1500, null, { fov: 40 });
    else {
      camera.fov = 40;
      camera.updateProjectionMatrix();
    }
  }

  // ---------- capturas para miniaturas (se dibujan desde el mismo canvas) ----------
  const camCaptura = new THREE.PerspectiveCamera(40, 1, 1, 40000);
  // Las miniaturas siempre salen de día, aunque la persona esté viendo la noche.
  function capturar(puntos, { elevacion = 62, azimut = 0, ancho = 360, alto = 240, calle = null } = {}) {
    redimensionar();
    const nocheAntes = noche;
    if (nocheAntes) aplicarNoche(0);
    camCaptura.aspect = camera.aspect;
    let centroSombra;
    let dist;
    if (calle) {
      camCaptura.fov = 58;
      camCaptura.position.set(calle.x, calle.y + OJO, calle.z);
      camCaptura.lookAt(calle.x + calle.dx * 10, calle.y + OJO - 0.5, calle.z + calle.dz * 10);
      centroSombra = new THREE.Vector3(calle.x + calle.dx * 60, 0, calle.z + calle.dz * 60);
      dist = 160;
    } else {
      camCaptura.fov = 40;
      const { pos, obj } = calcularEncuadre(puntos, { elevacion, azimut, sinInsets: true, margen: 0.92, aspecto: ancho / alto });
      camCaptura.position.copy(pos);
      camCaptura.lookAt(obj);
      centroSombra = obj;
      dist = pos.distanceTo(obj);
    }
    camCaptura.updateProjectionMatrix();
    tamActual = 0;
    seguirSombra(centroSombra, dist);
    renderer.render(scene, camCaptura);
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    const cw = canvas.width;
    const ch = canvas.height;
    const escala = Math.min(cw / ancho, ch / alto);
    const sw = ancho * escala;
    const sh = alto * escala;
    lienzo.getContext('2d').drawImage(canvas, (cw - sw) / 2, (ch - sh) / 2, sw, sh, 0, 0, ancho, alto);
    tamActual = 0;
    if (nocheAntes) aplicarNoche(nocheAntes);
    // con el mapa ya en pantalla, la captura no debe asomarse ni un cuadro: se vuelve a dibujar la vista
    if (corriendo) {
      seguirSombra();
      renderer.render(scene, camera);
    }
    return lienzo.toDataURL('image/jpeg', 0.84);
  }

  // ---------- tamaño y bucle ----------
  function redimensionar() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pr = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  // En reposo (nadie toca el mapa y no hay vuelos) se dibuja a 30 cuadros por segundo en vez de
  // 60-120: los autos siguen andando y el celular no se calienta ni gasta batería de más.
  const alCuadro = [];
  let previo = performance.now();
  let corriendo = false;
  let activoHasta = 0;
  const REPOSO_MS = 1000 / 30;
  const despertar = () => (activoHasta = performance.now() + 2500);
  controls.addEventListener('change', despertar);
  for (const tipo of ['pointerdown', 'pointermove', 'wheel', 'touchstart']) canvas.addEventListener(tipo, despertar, { passive: true });
  function cuadro() {
    const ahora = performance.now();
    const ocupado = vuelo || giro || Math.abs(noche - nocheObjetivo) > 0.001 || ahora < activoHasta;
    if (!ocupado && ahora - previo < REPOSO_MS - 2) return;
    const dt = Math.min((ahora - previo) / 1000, 0.1);
    previo = ahora;
    redimensionar();
    if (vuelo) {
      const t = clamp((performance.now() - vuelo.t0) / vuelo.duracion, 0, 1);
      const k = ease(t);
      if (vuelo.curvaPos) {
        vuelo.curvaPos.getPoint(k, camera.position);
        vuelo.curvaMira.getPoint(k, _p);
        camera.lookAt(_p);
        controls.target.copy(t >= 1 ? vuelo.obj : _p);
      } else {
        camera.position.lerpVectors(vuelo.dp, vuelo.pos, k);
        controls.target.lerpVectors(vuelo.dobj, vuelo.obj, k);
      }
      if (vuelo.fov0 !== vuelo.fov1) {
        camera.fov = lerp(vuelo.fov0, vuelo.fov1, k);
        camera.updateProjectionMatrix();
      }
      if (t >= 1) {
        const fin = vuelo.alTerminar;
        vuelo = null;
        fin?.();
      }
    }
    if (giro) {
      const t = clamp((ahora - giro.t0) / giro.duracion, 0, 1);
      _g.copy(giro.v0).applyAxisAngle(EJE_Y, giro.ang * ease(t));
      controls.target.copy(camera.position).add(_g);
      if (t >= 1) giro = null;
    }
    if (modo === 'mapa') {
      controls.target.x = clamp(controls.target.x, lim.xmin - 900, lim.xmax + 1200);
      controls.target.z = clamp(controls.target.z, lim.zmin - 900, lim.zmax + 900);
      if (!vuelo) controls.target.y = 0;
    }
    if (vuelo?.curvaPos) camera.updateMatrixWorld();
    else controls.update();
    // las etiquetas HTML se proyectan con la cámara de ESTE cuadro, no la del anterior:
    // sin esto se quedan un cuadro atrás y "nadan" al mover el mapa
    camera.updateMatrixWorld();
    seguirSombra();
    if (Math.abs(noche - nocheObjetivo) > 0.001) {
      noche += (nocheObjetivo - noche) * (1 - Math.exp(-dt * 4));
      aplicarNoche(noche);
    }
    for (const fn of alCuadro) fn(dt);
    renderer.render(scene, camera);
  }

  return {
    renderer,
    scene,
    camera,
    controls,
    centro,
    alCuadro,
    iniciar: () => {
      corriendo = true;
      despertar();
      renderer.setAnimationLoop(cuadro);
    },
    despertar,
    redimensionar,
    volarA,
    encuadrar,
    calcularEncuadre,
    zoom,
    capturar,
    entrarCalle,
    salirCalle,
    girarCalle,
    get modo() {
      return modo;
    },
    get distancia() {
      return camera.position.distanceTo(controls.target);
    },
    setNoche: (v) => (nocheObjetivo = v ? 1 : 0),
    alCambiarNoche: (fn) => oyentesNoche.push(fn),
  };
}
