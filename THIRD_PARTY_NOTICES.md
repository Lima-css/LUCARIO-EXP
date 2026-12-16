# Avisos de terceros

LUCARIO EXP incluye componentes de terceros para el respaldo local del reconocimiento de etiquetas. Los avisos y licencias se agrupan en `licenses/third-party/` o permanecen junto al paquete que los requiere.

| Componente | Archivos incluidos | Licencia y aviso |
| --- | --- | --- |
| Tesseract.js (cliente y worker) | `ocr/vendor/tesseract/tesseract.min.js`, `ocr/vendor/tesseract/worker.min.js` | Apache-2.0: `licenses/third-party/tesseract/LICENSE-TESSERACT.txt`. Aviso MIT del bundler: `ocr/vendor/tesseract/tesseract.min.js.LICENSE.txt`. |
| Tesseract core (WASM) | `ocr/vendor/tesseract/tesseract-core-simd.wasm.js` | Apache-2.0: `licenses/third-party/tesseract/LICENSE-CORE.txt`. |
| Modelos `tessdata_fast` (inglés y español) | `ocr/models/eng.traineddata.gz`, `spa.traineddata.gz` | Apache-2.0: `licenses/third-party/tesseract/NOTICE-ENG.txt`, `NOTICE-SPA.txt`. |

## Datos de prueba

`simulador/fixtures/` contiene una página guardada para el simulador local. El origen y los términos de redistribución de esa captura no están confirmados; se conserva para pruebas internas.

## Código original de LUCARIO

El código original cuyos derechos pertenecen a LUCARIO EXP está sujeto a la licencia propietaria de [`LICENSE`](LICENSE). Los archivos y materiales sujetos a licencias propias de terceros quedan excluidos y conservan sus términos originales.
