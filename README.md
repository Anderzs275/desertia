# Masterplan 3D de lotes (ejemplo)

Showroom interactivo hecho con **three.js** y **Vite**. Al compilarlo quedan archivos estáticos
(HTML, JS, CSS, JSON), así que **funciona en cualquier hosting compartido** (cPanel, Hostinger, etc.).
El servidor no necesita Node ni un VPS.

## Qué trae

**Navegación por niveles**, como un masterplan comercial:

- **Master plan:** todo el proyecto. La etapa en venta se ve en azul y las demás se marcan como
  *Próximamente*, con candado y un botón "Avísame" que abre WhatsApp.
- **Etapa:** zonas con su tarjeta (imagen, "21 disponibles · desde US$ 13,000", rango de precios), cámaras
  de vistas de calle con su cono de visión, galería de vistas, leyenda y fecha del inventario.
- **Zona:** tablero de lotes por manzana con el color de su estado. Al pasar por un número del tablero,
  el lote se marca en el mapa ("LOTE A1-09"), y al pasar por un lote del mapa se marca en el tablero.
  Desde la vista de zona, cada lote muestra su número en el mapa, siempre derecho hacia la cámara.
- **Ficha del lote:**
  - Estado, manzana, área, medidas, precio contado, US$/m² y etiquetas (esquina, frente a avenida…).
  - **Simulador de financiamiento:** inicial y número de cuotas.
  - **Plano con cotas en metros** y flecha al norte.
  - **Vista desde la calle** del propio lote.
  - **PDF** de la ficha, **Compartir** (enlace directo al lote) y **WhatsApp** con el mensaje ya escrito,
    incluido el financiamiento elegido.

Además:

- **Vistas de calle en 3D** a la altura de una persona, desde las cámaras del mapa o desde cualquier lote.
- **Miniaturas generadas por el propio 3D** al cargar, sin fotos ni renders que mantener.
- **Filtros** por estado, zona, área mínima y precio máximo, con la lista de resultados.
- **Día / noche** con postes encendidos y ventanas iluminadas.
- **Autos de ambiente** circulando por las vías (carril derecho, faros encendidos de noche), en `src/autos.js`.
- **Entorno completo:** desierto erosionado, valle con río y chacras, carretera, parque con anfiteatro,
  laguna, plazas, palmeras y viviendas referenciales.
- **Enlaces directos:** `#etapa-1`, `#zona-Z1`, `#lote-A1-05`.
- **Celular:** el panel pasa a una hoja inferior.
- **Respaldo 2D** en SVG si el equipo no soporta WebGL (también con `?2d`); en ese caso three.js no se descarga.
- **Rendimiento:** soporta miles de lotes. Todos se dibujan en una sola malla y las casas, árboles y
  postes van instanciados. En reposo el 3D baja a 30 cuadros por segundo (menos batería en celulares),
  y las miniaturas de zonas y vistas se dibujan después de cargar, sin alargar la pantalla de inicio.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173
npm run lotes      # regenera masterplan.json e inventario.csv de ejemplo
npm run validar    # revisa masterplan e inventario (también corre antes de cada build)
```

## Publicar en hosting compartido

```bash
npm run build      # valida los datos y genera la carpeta dist/
```

1. Sube **todo el contenido de `dist/`** a `public_html/` (o a una subcarpeta) por FTP o con el
   Administrador de archivos de cPanel.
2. Incluye `.htaccess`: viene dentro de `dist/`, pero es un archivo oculto y algunos programas FTP no lo
   muestran. Registra tipos de archivo y activa la compresión y la caché.
3. Recomendado: Cloudflare (gratis) delante del dominio.

## Configuración: `src/config.js`

- `urlSitio`: dirección pública con https (p. ej. `https://desertia.pe`). Sin ella no hay imagen al compartir.
- `urlInventario`: de dónde sale el estado y el precio de cada lote (ver más abajo).
- `tipoCambio`: si lo pones (p. ej. `3.75`), la ficha muestra también el precio aproximado en soles.
- `analitica`: `ga4` (`G-…`) y/o `metaPixel`. Con solo poner el identificador se mide:
  `ver_etapa`, `ver_zona`, `ver_lote`, `simular_cuotas`, `contacto_whatsapp`, `contacto_correo`,
  `abrir_contacto`, `enviar_contacto`, `descargar_ficha`, `compartir_lote` y `vista_calle`. En Meta,
  WhatsApp y correo cuentan como *Contact*, la ficha abierta como *ViewContent* y el formulario
  enviado como *Lead* (el único, para que las campañas optimicen por personas que dejan sus datos).
- `urlContactos`: a dónde va el formulario *Quiero que me contacten* (ver **Base de contactos** abajo).

- `nombre`, `lema`, `ubicacion`, `correo`.
- `whatsapp`: número en formato internacional sin `+` (el de ejemplo es ficticio: **cámbialo**).
- `financiamiento`: inicial mínima, plazos, plazo sugerido, gasto social por cuota e interés mensual
  (0 = sin interés; si es mayor que 0 se usa cuota francesa).
- `colores`: color de cada estado.
- `ortofoto`: para cubrir el terreno con el render o la foto aérea real del proyecto:

  ```js
  ortofoto: { url: 'img/ortofoto.webp', xmin: -700, zmin: -750, xmax: 1300, zmax: 1100 },
  ```

  Las coordenadas son las del masterplan en metros, las mismas del CAD. Pon la imagen en `public/img/`.

## Base de contactos (formulario *Quiero que me contacten*)

El formulario se abre desde la ficha de cada lote, desde el panel del master plan y desde el menú.
Pide nombre, celular, correo y mensaje (opcionales) y la aceptación del tratamiento de datos
(Ley 29733). Con cada contacto se guarda también el **lote**, el **financiamiento simulado** y
**de qué anuncio vino** (`utm_source`, `utm_campaign`…, `gclid`, `fbclid`), para saber qué campaña
trae clientes. Tras enviar, se ofrece seguir por WhatsApp.

Elige dónde se guardan, en `urlContactos` de `src/config.js`:

- **Google Sheets (lo más simple):** sigue las instrucciones de `scripts/contactos-google-sheets.gs`.
  Los contactos aparecen como filas en una hoja que el equipo de ventas puede compartir y filtrar,
  con aviso opcional por correo.
- **El mismo hosting (PHP):** `urlContactos: 'api/contactos.php'`. Guarda en SQLite dentro de
  `api/datos/` (bloqueada a la web por `.htaccess`), limita los envíos por IP y puede avisar por
  correo. Para bajar los contactos a Excel, pon una clave en `CLAVE_EXPORTAR` y abre
  `https://tusitio.pe/api/contactos.php?exportar=TU_CLAVE`.
- **Sin configurar (`null`):** modo demostración. El formulario funciona, pero los contactos solo
  quedan en el navegador de quien prueba (`localStorage` → `contactos-demo`).

En `npm run dev` el PHP no se ejecuta: pruébalo ya subido al hosting, o usa Google Sheets.

## Vista previa al compartir (WhatsApp, Facebook)

El título y la descripción salen de `config.js` al compilar. Para la imagen:

1. Con `npm run dev`, abre `http://localhost:5173/?captura-og` en una ventana grande (1280 px o más):
   se descarga `og.jpg` (1200×630) del propio 3D. También puedes usar un render propio de ese tamaño.
2. Guárdala en `public/img/og.jpg`, pon `urlSitio` en `config.js` y vuelve a compilar.

WhatsApp guarda la vista previa en caché: si cambias la imagen, tarda en verse en enlaces ya compartidos.

## El inventario: `public/data/inventario.csv`

El estado y el precio van aparte de la geometría: actualizar precios es subir un archivo de pocos KB,
sin tocar el masterplan. Es un CSV que se abre y se guarda desde Excel:

```
id;estado;precio
A1-01;vendido;30000
A1-02;disponible;29000
```

- Separador `;` o `,`. Los precios aceptan `30000`, `30,000` o `US$ 30.000`.
- Estados: `disponible`, `separado`, `vendido`, `consultar` (también entiende `reservado`, `libre`…).
- Solo los lotes de etapas en venta: los de etapas *próximamente* no hace falta ponerlos.
- Un lote de una etapa en venta que falte en el archivo se muestra como *Consultar*.
- Si el archivo no carga, el masterplan se muestra igual, con todo en *Consultar* y un aviso.
- La fecha "Inventario al…" es la de la última subida del archivo.

Antes de subirlo, `npm run validar` lista filas con lotes inexistentes, estados mal escritos o lotes
sin precio. También acepta otro archivo: `node scripts/validar.mjs public/data/masterplan.json mi-inventario.csv`.

**Desde Google Sheets:** *Archivo → Compartir → Publicar en la web → CSV* y pega ese enlace en
`urlInventario`. Los cambios en la hoja se ven en el sitio en unos minutos (Google tarda en
republicar), sin subir nada. Abre el sitio una vez después de configurarlo para confirmar que carga.

## Los datos: `public/data/masterplan.json`

El visor solo lee este JSON. Contiene:

| Clave | Qué es |
| --- | --- |
| `proyecto` | nombre y fechas (`geometria`, `catalogo`) que se muestran como corte publicado |
| `etapas` | `id`, `nombre`, `estado` (`venta` / `proximamente`), `poligono`, `etiqueta` (punto del rótulo) |
| `zonas` | `id`, `nombre`, `etapa`, `poligono`, `etiqueta`, `manzanas` |
| `lotes` | `id` (`A1-05`), `manzana`, `numero`, `etapa`, `zona`, `area`, `frente`, `fondo`, `esquina`, `frenteA`, `poligono`, `construida` (estado y precio van en el inventario; con `urlInventario: null` se leen de aquí) |
| `vias` | ejes con `tipo` (`calle`, `avenida`, `acceso`, `carretera`, `rotonda`) y `ancho` |
| `parques`, `bosques`, `hitos` | áreas verdes, arboledas, anfiteatro, laguna, oficina de ventas, portal |
| `vistas` | cámaras de calle: `pos`, `dir`, `nombre`, `etapa` |
| `entorno` | río y valle |

Coordenadas en **metros** (x hacia el este, z hacia el sur). Los polígonos de los lotes empiezan por
el lado del frente.

### Cómo pasar el proyecto real

1. **Geometría:** exporta del AutoCAD los lotes, manzanas y ejes de vías (DXF o GeoJSON). Un script
   como `scripts/generar-lotes.mjs` los convierte a este JSON. Ese script hoy dibuja un proyecto de
   ejemplo; se reemplaza por un lector del DXF real.
2. **Inventario:** ver *El inventario* arriba: CSV de Excel, Google Sheets publicada, o un pequeño PHP
   en el mismo hosting que lea la base de datos y devuelva el CSV o JSON (`urlInventario`).
3. **Revisión:** `npm run validar` antes de publicar.
4. **Imagen real:** si tienes el render aéreo del masterplan, configúralo como `ortofoto`.

## Estructura

```
src/
  main.js        arranque: carga geometría e inventario, elige 3D o 2D
  inventario.js  lee el CSV/JSON del inventario y lo aplica a los lotes
  analitica.js   Google Analytics 4 y píxel de Meta (si están configurados)
  contactos.js   formulario "Quiero que me contacten" y envío a la base de contactos
  ui.js          interfaz: niveles, panel, filtros, ficha, menú, enlaces
  ficha.js       ficha del lote, simulador, plano con cotas, hoja PDF
  vista3d.js     mundo 3D, etiquetas, cámaras, selección, miniaturas
  escena.js      renderer, cámara, cielo, luces, vuelos, vista de calle
  terreno.js     relieve, valle, río, chacras, ortofoto
  urbanismo.js   vías, veredas, plazas, parques, hitos, árboles, postes
  lotes3d.js     lotes, números, casas, resaltado
  plano2d.js     respaldo 2D en SVG
  geo.js         geometría 2D compartida
scripts/generar-lotes.mjs   genera el masterplan y el inventario de ejemplo
scripts/validar.mjs         revisa los datos antes de publicar
scripts/contactos-google-sheets.gs  receptor de contactos para Google Sheets (Apps Script)
public/api/contactos.php    receptor de contactos para hosting con PHP (SQLite)
public/data/masterplan.json geometría
public/data/inventario.csv  estado y precio
```
