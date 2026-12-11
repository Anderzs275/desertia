// Formulario "Quiero que me contacten": guarda a cada interesado en la base de contactos.
// Envía los datos a CONFIG.urlContactos (Google Sheets con Apps Script, o api/contactos.php
// en el mismo hosting). Sin urlContactos funciona en modo demostración: guarda en este navegador.
import { CONFIG, formatoUSD, num, enlaceWhatsApp, mensajeLote } from './config.js';
import { registrar } from './analitica.js';

const $ = (s) => document.querySelector(s);
const CLAVE_DEMO = 'contactos-demo';

// De dónde vino la persona: se guarda al entrar, porque los anuncios ponen utm_* en el enlace
// y luego la navegación por el masterplan cambia la dirección.
const CAMPOS_ORIGEN = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'];
function origenVisita() {
  try {
    const guardado = JSON.parse(sessionStorage.getItem('origen-visita') ?? 'null');
    if (guardado) return guardado;
    const q = new URLSearchParams(location.search);
    const o = Object.fromEntries(CAMPOS_ORIGEN.filter((k) => q.get(k)).map((k) => [k, q.get(k).slice(0, 200)]));
    o.referencia = document.referrer.slice(0, 300);
    sessionStorage.setItem('origen-visita', JSON.stringify(o));
    return o;
  } catch {
    return {};
  }
}

// El teléfono se guarda solo con dígitos y "+", para poder llamar o escribir por WhatsApp
const limpiarTelefono = (t) => t.replace(/[^\d+]/g, '');

async function enviar(datos) {
  if (!CONFIG.urlContactos) {
    const lista = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? '[]');
    lista.push(datos);
    localStorage.setItem(CLAVE_DEMO, JSON.stringify(lista));
    console.info(`[contactos] Modo demostración: ${lista.length} contacto(s) guardados en este navegador (localStorage "${CLAVE_DEMO}"). Configura urlContactos para guardarlos de verdad.`);
    return;
  }
  // text/plain evita la consulta previa de CORS: así funciona igual con Google Apps Script y con PHP
  const r = await fetch(CONFIG.urlContactos, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(datos),
  });
  const res = await r.json().catch(() => ({}));
  if (!r.ok || !res.ok) throw new Error(res.error || `HTTP ${r.status}`);
}

export function iniciarContactos() {
  origenVisita();
  const dlg = $('#dlg-contacto');
  const form = $('#form-contacto');
  const btn = form.querySelector('[type="submit"]');
  const error = $('#contacto-error');
  let contexto = {};

  // abrirContacto({ lote, plan, origen }): lote y plan son opcionales
  function abrirContacto({ lote = null, plan = null, origen = 'menu' } = {}) {
    contexto = { lote, plan, origen };
    $('#contacto-paso-form').hidden = false;
    $('#contacto-paso-gracias').hidden = true;
    error.hidden = true;
    btn.disabled = false;
    const sobre = $('#contacto-sobre');
    if (lote) {
      const precio = lote.precio && lote.estado !== 'vendido' ? ` · ${formatoUSD.format(lote.precio)}` : '';
      const fin = plan ? ` · ${formatoUSD.format(plan.inicial)} inicial en ${plan.plazo} cuotas` : '';
      sobre.textContent = `Lote ${lote.id} · ${num.format(lote.area)} m²${precio}${fin}`;
      sobre.hidden = false;
    } else sobre.hidden = true;
    dlg.showModal();
    registrar('abrir_contacto', { origen, ...(lote ? { lote: lote.id } : {}) });
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.hidden = true;
    const fd = new FormData(form);
    // campo trampa: invisible para personas, los robots lo llenan
    if (fd.get('sitio_web')) return mostrarGracias();
    const telefono = limpiarTelefono(String(fd.get('telefono')));
    if (telefono.replace('+', '').length < 7) {
      form.telefono.setCustomValidity('Escribe un teléfono válido');
      form.telefono.reportValidity();
      return;
    }
    const { lote, plan, origen } = contexto;
    const datos = {
      fecha: new Date().toISOString(),
      proyecto: CONFIG.nombre,
      nombre: String(fd.get('nombre')).trim(),
      telefono,
      correo: String(fd.get('correo')).trim(),
      mensaje: String(fd.get('mensaje')).trim(),
      lote: lote?.id ?? '',
      etapa: lote?.etapa ?? '',
      zona: lote?.zona ?? '',
      area: lote?.area ?? '',
      precio: lote?.precio ?? '',
      inicial: plan?.inicial ?? '',
      cuotas: plan?.plazo ?? '',
      cuota: plan?.cuota ?? '',
      origen,
      acepta: fd.get('acepta') ? 'sí' : 'no',
      pagina: location.href,
      ...origenVisita(),
    };
    btn.disabled = true;
    btn.textContent = 'Enviando…';
    try {
      await enviar(datos);
      registrar('enviar_contacto', { origen, lote: datos.lote || undefined, precio: lote?.precio ?? undefined });
      form.reset();
      mostrarGracias();
    } catch (e) {
      console.warn('[contactos]', e);
      error.hidden = false;
      $('#contacto-error-wa').href = enlaceWhatsApp(lote ? mensajeLote(lote) : `Hola, quiero información sobre ${CONFIG.nombre}.`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enviar';
    }
  });
  form.telefono.addEventListener('input', () => form.telefono.setCustomValidity(''));

  function mostrarGracias() {
    const { lote } = contexto;
    $('#contacto-paso-form').hidden = true;
    $('#contacto-paso-gracias').hidden = false;
    $('#contacto-wa').href = enlaceWhatsApp(lote ? mensajeLote(lote) : `Hola, acabo de dejar mis datos en la web de ${CONFIG.nombre}.`);
    $('#contacto-paso-gracias button').focus();
  }

  // no se cierra al tocar fuera: se perdería lo escrito. Se cierra con el botón o con Esc.
  dlg.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-accion="cerrar-contacto"]')) dlg.close();
  });

  return abrirContacto;
}
