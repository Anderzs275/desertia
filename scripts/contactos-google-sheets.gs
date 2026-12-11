/**
 * Receptor de contactos en Google Sheets (gratis, sin servidor).
 *
 * Instalación (5 minutos):
 *  1. Crea una hoja de cálculo en Google Sheets, p. ej. "Contactos Desertia".
 *  2. Extensiones → Apps Script. Borra lo que haya y pega este archivo completo. Guarda.
 *  3. (Opcional) Pon un correo en AVISAR_A para recibir un aviso por cada contacto.
 *  4. Implementar → Nueva implementación → tipo "Aplicación web".
 *       Ejecutar como: Yo · Quién tiene acceso: Cualquier persona.
 *     Autoriza los permisos que pide Google.
 *  5. Copia la URL que termina en /exec y pégala en src/config.js → urlContactos. Compila y sube.
 *
 * Si cambias este código, vuelve a implementar: Implementar → Gestionar implementaciones → editar →
 * Versión: nueva. La URL no cambia.
 */

const AVISAR_A = ''; // p. ej. 'ventas@desertia.pe' · vacío = sin aviso por correo
const HOJA = 'Contactos';

// Columnas en el orden en que se muestran. Lo que llegue y no esté aquí se ignora.
const COLUMNAS = [
  'fecha', 'nombre', 'telefono', 'correo', 'mensaje', 'lote', 'etapa', 'zona', 'area', 'precio',
  'inicial', 'cuotas', 'cuota', 'origen', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
  'utm_term', 'gclid', 'fbclid', 'referencia', 'pagina', 'acepta', 'proyecto',
];

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (!d.nombre || !d.telefono) return responder({ ok: false, error: 'Faltan nombre o teléfono' });

    const libro = SpreadsheetApp.getActiveSpreadsheet();
    const hoja = libro.getSheetByName(HOJA) || libro.insertSheet(HOJA);
    if (hoja.getLastRow() === 0) {
      hoja.appendRow(COLUMNAS);
      hoja.setFrozenRows(1);
      hoja.getRange(1, 1, 1, COLUMNAS.length).setFontWeight('bold');
    }
    // fecha del servidor (la del navegador puede estar mal); el "'" evita que Sheets convierta
    // teléfonos y textos que empiezan con =, + o - en fórmulas o números
    const fila = COLUMNAS.map((c) => {
      if (c === 'fecha') return new Date();
      const v = d[c] == null ? '' : String(d[c]).slice(0, 500);
      return /^[=+\-@]/.test(v) ? "'" + v : v;
    });
    const candado = LockService.getScriptLock();
    candado.waitLock(10000);
    try {
      hoja.appendRow(fila);
    } finally {
      candado.releaseLock();
    }

    if (AVISAR_A) {
      MailApp.sendEmail(
        AVISAR_A,
        `Nuevo contacto: ${d.nombre}${d.lote ? ' · lote ' + d.lote : ''}`,
        COLUMNAS.filter((c) => d[c]).map((c) => `${c}: ${d[c]}`).join('\n') + `\n\nHoja: ${libro.getUrl()}`,
      );
    }
    return responder({ ok: true });
  } catch (err) {
    return responder({ ok: false, error: String(err) });
  }
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
