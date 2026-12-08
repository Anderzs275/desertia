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
  postes van instanciados.

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173
npm run lotes      # regenera public/data/masterplan.json de ejemplo
```

## Publicar en hosting compartido

```bash
npm run build      # genera la carpeta dist/
```

1. Sube **todo el contenido de `dist/`** a `public_html/` (o a una subcarpeta) por FTP o con el
   Administrador de archivos de cPanel.
2. Incluye `.htaccess`: viene dentro de `dist/`, pero es un archivo oculto y algunos programas FTP no lo
   muestran. Registra tipos de archivo y activa la compresión y la caché.
3. Recomendado: Cloudflare (gratis) delante del dominio.

## Configuración: `src/config.js`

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

## Los datos: `public/data/masterplan.json`

El visor solo lee este JSON. Contiene:

| Clave | Qué es |
| --- | --- |
| `proyecto` | nombre y fechas (`geometria`, `catalogo`, `inventario`) que se muestran como corte publicado |
| `etapas` | `id`, `nombre`, `estado` (`venta` / `proximamente`), `poligono`, `etiqueta` (punto del rótulo) |
| `zonas` | `id`, `nombre`, `etapa`, `poligono`, `etiqueta`, `manzanas` |
| `lotes` | `id` (`A1-05`), `manzana`, `numero`, `etapa`, `zona`, `area`, `frente`, `fondo`, `esquina`, `frenteA`, `poligono`, `precio`, `estado`, `construida` |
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
2. **Inventario:** el estado y el precio de cada lote pueden venir de un Excel o Google Sheets exportado
   a CSV, o de un pequeño PHP en el mismo hosting que lea la base de datos y devuelva el JSON. Para
   eso cambia `urlDatos` en `config.js`.
3. **Imagen real:** si tienes el render aéreo del masterplan, configúralo como `ortofoto`.

## Estructura

```
src/
  main.js        arranque: carga datos, elige 3D o 2D
  ui.js          interfaz: niveles, panel, filtros, ficha, menú, enlaces
  ficha.js       ficha del lote, simulador, plano con cotas, hoja PDF
  vista3d.js     mundo 3D, etiquetas, cámaras, selección, miniaturas
  escena.js      renderer, cámara, cielo, luces, vuelos, vista de calle
  terreno.js     relieve, valle, río, chacras, ortofoto
  urbanismo.js   vías, veredas, plazas, parques, hitos, árboles, postes
  lotes3d.js     lotes, números, casas, resaltado
  plano2d.js     respaldo 2D en SVG
  geo.js         geometría 2D compartida
scripts/generar-lotes.mjs   genera el masterplan de ejemplo
public/data/masterplan.json
```
