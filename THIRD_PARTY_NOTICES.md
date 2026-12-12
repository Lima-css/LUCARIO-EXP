# Avisos de terceros

LUCARIO EXP incluye componentes de terceros en `ocr/` para leer etiquetas de equipos de forma local. Los textos de licencia y los avisos originales se conservan sin cambios en esa carpeta; este archivo solo los indica. La librería ZXing-WASM (lector de códigos de barras) se retiró del proyecto junto con sus avisos, porque ya no se distribuye.

| Componente | Archivos en `ocr/` | Licencia y avisos |
| --- | --- | --- |
| Tesseract.js (cliente y worker) | `tesseract.min.js`, `worker.min.js` | Apache-2.0: `LICENSE-TESSERACT.txt`. Aviso del bundler (regenerator-runtime, MIT): `tesseract.min.js.LICENSE.txt` |
| Tesseract core (WASM) | `tesseract-core-simd.wasm.js` | Apache-2.0: `LICENSE-CORE.txt` |
| Modelos de idioma tessdata_fast (inglés y español) | `eng.traineddata.gz`, `spa.traineddata.gz` | Apache-2.0: `NOTICE-ENG.txt`, `NOTICE-SPA.txt` |

## Recortador de fotos (`assets/vendor/cropper/`)

| Componente | Archivos | Licencia y avisos |
| --- | --- | --- |
| Cropper.js v1.5.13 (Chen Fengyuan) | `cropper.min.js`, `cropper.min.css` | MIT: `LICENSE-CROPPER.txt` |
| Flujo de recorte, zoom y desplazamiento adaptado de `plantillas-extension` (AnGeLJoHnLl), reutilizado con autorización de la persona responsable del proyecto | `src/content/content.js` (funciones `lcOcrCropperModal` y `lcOcrCrop`) | MIT: `LICENSE-plantillas-extension.txt` |
| Lectura OCR, preprocesado y extractores por tipo de equipo adaptados de `plantillas-extension` (AnGeLJoHnLl), reutilizados con autorización de la persona responsable del proyecto | `ocr/engine.js` | MIT: `assets/vendor/cropper/LICENSE-plantillas-extension.txt` |

## Contenido de prueba sin licencia verificada

La carpeta `simulador/fixtures/` (antes `AMERICA MOVIL_files/`) contiene una página guardada del navegador usada solo para el simulador local. Su origen y licencia no están documentados en el repositorio. No debe redistribuirse fuera del uso interno de pruebas hasta que se confirme.

## Licencia del código propio

Pendiente de definir. El código propio de LUCARIO EXP todavía no tiene licencia en el repositorio.
