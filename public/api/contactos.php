<?php
// Receptor de contactos para hosting compartido (cPanel, Hostinger…): guarda cada contacto en
// una base SQLite dentro de api/datos/ (protegida por .htaccess). No necesita crear MySQL.
//
// Uso: en src/config.js pon urlContactos: 'api/contactos.php', compila y sube dist/.
// Descargar los contactos en Excel (CSV): https://tusitio.pe/api/contactos.php?exportar=TU_CLAVE

// ---- ajustes ----
const CLAVE_EXPORTAR = '';  // pon una clave larga para poder descargar el CSV; vacío = desactivado
const AVISAR_A = '';        // correo que recibe un aviso por cada contacto; vacío = sin aviso
const MAX_POR_HORA = 10;    // envíos por IP y hora (frena robots y spam)

const COLUMNAS = [
  'nombre', 'telefono', 'correo', 'mensaje', 'lote', 'etapa', 'zona', 'area', 'precio',
  'inicial', 'cuotas', 'cuota', 'origen', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
  'utm_term', 'gclid', 'fbclid', 'referencia', 'pagina', 'acepta', 'proyecto',
];

function responder(int $codigo, array $datos): void {
  http_response_code($codigo);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($datos, JSON_UNESCAPED_UNICODE);
  exit;
}

function base(): PDO {
  $dir = __DIR__ . '/datos';
  if (!is_dir($dir)) mkdir($dir, 0750, true);
  // por si el .htaccess no se subió (el FTP a veces oculta los archivos que empiezan con punto)
  if (!file_exists("$dir/.htaccess")) {
    file_put_contents("$dir/.htaccess", "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order allow,deny\n  Deny from all\n</IfModule>\n");
  }
  $db = new PDO("sqlite:$dir/contactos.sqlite");
  $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
  $cols = implode(', ', array_map(fn($c) => "$c TEXT", COLUMNAS));
  $db->exec("CREATE TABLE IF NOT EXISTS contactos (id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT NOT NULL, ip TEXT, $cols)");
  return $db;
}

$ipHash = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . __FILE__); // la IP no se guarda tal cual

// ---- descargar CSV ----
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  $clave = (string)($_GET['exportar'] ?? '');
  if (CLAVE_EXPORTAR === '' || !hash_equals(CLAVE_EXPORTAR, $clave)) responder(404, ['ok' => false]);
  $filas = base()->query('SELECT id, fecha, ' . implode(', ', COLUMNAS) . ' FROM contactos ORDER BY id DESC');
  header('Content-Type: text/csv; charset=utf-8');
  header('Content-Disposition: attachment; filename="contactos-' . date('Y-m-d') . '.csv"');
  header('Cache-Control: no-store');
  $out = fopen('php://output', 'w');
  fwrite($out, "\xEF\xBB\xBF"); // BOM: Excel muestra bien las tildes
  fputcsv($out, array_merge(['id', 'fecha'], COLUMNAS), ';');
  foreach ($filas as $f) {
    // evita que Excel ejecute fórmulas escritas en el formulario
    fputcsv($out, array_map(fn($v) => preg_match('/^[=+\-@]/', (string)$v) ? "'$v" : $v, $f), ';');
  }
  exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') responder(405, ['ok' => false, 'error' => 'Método no permitido']);

// ---- guardar contacto ----
$d = json_decode(file_get_contents('php://input', false, null, 0, 20000), true);
if (!is_array($d)) responder(400, ['ok' => false, 'error' => 'Datos inválidos']);

$v = [];
foreach (COLUMNAS as $c) $v[$c] = mb_substr(trim((string)($d[$c] ?? '')), 0, 500);
$v['telefono'] = preg_replace('/[^\d+]/', '', $v['telefono']);
if ($v['nombre'] === '' || strlen(ltrim($v['telefono'], '+')) < 7) {
  responder(422, ['ok' => false, 'error' => 'Faltan nombre o teléfono']);
}
if ($v['correo'] !== '' && !filter_var($v['correo'], FILTER_VALIDATE_EMAIL)) $v['correo'] = '';

try {
  $db = base();
  $q = $db->prepare("SELECT COUNT(*) FROM contactos WHERE ip = ? AND fecha > ?");
  $q->execute([$ipHash, gmdate('c', time() - 3600)]);
  if ($q->fetchColumn() >= MAX_POR_HORA) responder(429, ['ok' => false, 'error' => 'Demasiados envíos, intenta más tarde']);

  $cols = implode(', ', COLUMNAS);
  $marcas = implode(', ', array_fill(0, count(COLUMNAS), '?'));
  $db->prepare("INSERT INTO contactos (fecha, ip, $cols) VALUES (?, ?, $marcas)")
     ->execute(array_merge([gmdate('c'), $ipHash], array_values($v)));
} catch (Throwable $e) {
  error_log('contactos.php: ' . $e->getMessage());
  responder(500, ['ok' => false, 'error' => 'No se pudo guardar']);
}

if (AVISAR_A !== '') {
  $asunto = 'Nuevo contacto: ' . $v['nombre'] . ($v['lote'] !== '' ? ' · lote ' . $v['lote'] : '');
  $cuerpo = implode("\n", array_map(fn($c) => "$c: {$v[$c]}", array_filter(COLUMNAS, fn($c) => $v[$c] !== '')));
  @mail(AVISAR_A, '=?UTF-8?B?' . base64_encode($asunto) . '?=', $cuerpo, "Content-Type: text/plain; charset=UTF-8");
}

responder(200, ['ok' => true]);
