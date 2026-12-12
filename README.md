<div align="center">
  <img src="icon128.png" alt="Icono de LUCARIO EXP" width="88">

  <h1>LUCARIO EXP</h1>
  <p><strong>Asistente de atención de tickets para Laraigo</strong></p>
  <p>Extensión Manifest V3 para Edge y Chrome · la versión vigente está en <code>manifest.json</code></p>
</div>

---

## Propósito

LUCARIO EXP añade a Laraigo un panel con el contexto del ticket, respuestas operativas, plantillas, seguimiento y cierre. También lee etiquetas de equipos (serie, MAC) desde las fotos del chat con OCR incluido en la extensión.

## Funciones principales

| Función | Dónde está |
| --- | --- |
| Panel de ticket, respuestas, plantillas, seguimiento y cierre (**Completado** / **Irrelevante**, **Cerrar ya** con confirmación, consulta adicional con plazo de 3 minutos) | `content.js`, `styles.css` |
| Escanear equipo: lectura de serie y MAC desde una foto del chat (Tesseract + ZXing) | `ocr/`, `sac-bridge.js` |
| Historial SAC por serie de ONT, usando una sesión SAC abierta en otra pestaña | `sac-bridge.js` |
| Consulta de SOT en TOA (Oracle) usando una pestaña TOA abierta | `toa-capture.js`, `toa-listener.js`, `background.js` |
| Notificaciones de tickets nuevos y avisos | `background.js` |
| Activar o desactivar el módulo por pestaña | `popup.html`, `popup.js` |

## Instalación en Edge

1. Descarga o clona el repositorio.
2. Abre `edge://extensions` y activa **Modo de desarrollador** (si tu organización lo permite).
3. Pulsa **Cargar descomprimida** y elige la carpeta que contiene `manifest.json`.
4. Recarga Laraigo. La primera vez pide nombre y cuenta de asesor; el perfil se guarda en el navegador.

En Chrome el procedimiento es el mismo desde `chrome://extensions`. Si hay otra versión de LUCARIO instalada, desactívala para que solo una gestione el ticket.

## Probar con el simulador

El simulador (`simulador/`) reproduce una página guardada de Laraigo con datos ficticios y carga el `content.js` real.

```bash
py -m http.server 8765 --bind 127.0.0.1
```

Ejecútalo desde la carpeta raíz del repositorio y abre <http://127.0.0.1:8765/simulador/simulador.html>. En Linux o macOS usa `python3` en lugar de `py`.

Las fotos de muestra para el OCR están en `simulador/samples/`. La guía completa de pruebas está en [`docs/PRUEBAS.md`](docs/PRUEBAS.md). No hagas pruebas de envío ni de cierre en tickets reales.

## Estructura

```
manifest.json            configuración, permisos y scripts de la extensión
background.js            service worker: notificaciones, consultas TOA y SAC
content.js               panel y lógica de tickets en Laraigo
page-bridge.js           puente con el contexto de la página
sac-bridge.js            historial SAC y orquestación del OCR
toa-*.js                 captura y consulta en TOA
popup.*                  popup de la barra del navegador
styles.css, assets/      estilos e imágenes del panel
data/                    catálogo de equipos de referencia (cargado por el OCR)
ocr/                     OCR local y componentes de terceros (con sus licencias)
simulador/               simulador, muestras de fotos (samples/) y página guardada (fixtures/)
docs/                    guía de pruebas y notas de referencia
```

## Privacidad y consideraciones operativas

- **OCR en nube como respaldo.** El OCR se ejecuta localmente primero. Si no obtiene un identificador claro, la extensión instalada envía la foto reducida a `api.ocr.space`. El manifest declara ese dominio. El simulador carga el mismo `ocr/scan.js`, así que también puede usar ese respaldo: en él usa solo las fotos de muestra.
- La extensión puede enviar mensajes y cerrar tickets: úsala solo con autorización y verifica el ticket antes de confirmar acciones.
- No incluyas datos de clientes ni credenciales en capturas, muestras o paquetes compartidos.

## Licencias

Los componentes de terceros del OCR y sus avisos están en [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) y en `ocr/`. La licencia del código propio está pendiente de definir.
