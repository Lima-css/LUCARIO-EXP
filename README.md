<div align="center">
  <img src="assets/lucario_icono.png" alt="Icono de Lucario" width="120">

  <h1>LUCARIO-EXP</h1>
  <p><strong>Panel para Laraigo que reúne ticket, plantillas, cierre y lectura de etiquetas de equipos en un solo lugar.</strong></p>

  <p>
    <a href="#-funciones">Funciones</a> ·
    <a href="#-instalación-en-edge">Instalación</a> ·
    <a href="#-simulador">Simulador</a> ·
    <a href="#-estructura">Estructura</a> ·
    <a href="docs/PRUEBAS.md">Guía de pruebas</a>
  </p>
</div>

---

## ✨ Funciones

Extensión Manifest V3 para Edge y Chrome. La versión vigente está en [`manifest.json`](manifest.json).

| Función | Qué hace | Código |
| --- | --- | --- |
| Panel de ticket | Respuestas operativas, plantillas, seguimiento y cierre (**Completado** / **Irrelevante**, **Cerrar ya** con confirmación, consulta adicional con plazo de 3 minutos) | [`src/content/`](src/content) |
| Escanear equipo | Lee serie y MAC desde una foto del chat con OCR local de texto (Tesseract); no lee códigos de barras | [`ocr/`](ocr), [`src/bridges/sac-bridge.js`](src/bridges/sac-bridge.js) |
| Historial SAC | Consulta por serie de ONT usando una sesión SAC abierta en otra pestaña | [`src/bridges/sac-bridge.js`](src/bridges/sac-bridge.js) |
| Consulta TOA | Busca un SOT usando una pestaña TOA (Oracle) abierta | [`src/toa/`](src/toa), [`src/background/`](src/background) |
| Notificaciones | Avisos de tickets nuevos y de cierres | [`src/background/`](src/background) |
| Activar / desactivar | Control por pestaña desde la barra del navegador | [`src/popup/`](src/popup) |

## 🚀 Instalación en Edge

1. Descarga o clona el repositorio.
2. Abre `edge://extensions` y activa **Modo de desarrollador** (si tu organización lo permite).
3. Pulsa **Cargar descomprimida** y elige la carpeta raíz, la que contiene `manifest.json`.
4. Recarga Laraigo. La primera vez pide nombre y cuenta de asesor; el perfil se guarda en el navegador.

En Chrome el procedimiento es el mismo desde `chrome://extensions`. Si hay otra versión de LUCARIO instalada, desactívala para que solo una gestione el ticket.

## 🧪 Simulador

El simulador reproduce una página guardada de Laraigo con datos ficticios y carga el `content.js` real. Desde la carpeta raíz:

```bash
py -m http.server 8765 --bind 127.0.0.1
```

Abre <http://127.0.0.1:8765/simulador/simulador.html>. En Linux o macOS usa `python3` en lugar de `py`. Las fotos de muestra para el OCR están en [`simulador/samples/`](simulador/samples). Más detalle en la [guía de pruebas](docs/PRUEBAS.md).

> No hagas pruebas de envío ni de cierre en tickets reales.

## 📁 Estructura

```
manifest.json        configuración de la extensión (se carga desde la raíz)
src/
  background/        service worker: notificaciones y consultas TOA / SAC
  content/           panel y lógica de tickets en Laraigo (content.js, styles.css)
  bridges/           page-bridge.js (página) y sac-bridge.js (SAC y OCR)
  toa/               captura y consulta en TOA
  popup/             popup de la barra del navegador
assets/              imágenes del panel; assets/icons/ con los iconos de la extensión
data/                catálogo de equipos de referencia (lo lee el OCR)
ocr/                 OCR local y componentes de terceros con sus licencias
simulador/           simulador, fotos de muestra (samples/) y página guardada (fixtures/)
docs/                guía de pruebas y notas de referencia
```

## 🔒 Privacidad y uso responsable

- **OCR.** Por defecto el escaneo es local (Tesseract.js) y la foto no sale del navegador. Si guardas tu clave personal de OCR.Space en el popup, el escaneo usa ese servicio como en Plantillas y la foto escaneada se envía a `api.ocr.space`. La clave se guarda solo en tu navegador (`chrome.storage.local`), nunca en el código. No se leen códigos de barras.
- La extensión puede enviar mensajes y cerrar tickets. Úsala solo con autorización y verifica el ticket antes de confirmar acciones.
- No incluyas datos de clientes ni credenciales en capturas, muestras o paquetes compartidos.

## 📜 Créditos y licencias

El OCR local usa [Tesseract.js](https://github.com/naptha/tesseract.js) y los modelos `tessdata_fast` (Apache-2.0) (Apache-2.0). Los textos de licencia están en [`ocr/`](ocr) y el resumen en [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

La licencia del código propio de LUCARIO-EXP está pendiente de definir.
