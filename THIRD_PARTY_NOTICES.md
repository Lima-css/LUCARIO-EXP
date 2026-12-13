# Avisos de terceros

LUCARIO EXP incluye componentes de terceros en `ocr/` para leer etiquetas de equipos de forma local. Los textos de licencia y los avisos originales se conservan sin cambios junto a esos componentes. La librería ZXing-WASM (lector de códigos de barras) se retiró del proyecto junto con sus avisos, porque ya no se distribuye.

| Componente | Archivos en `ocr/` | Licencia y avisos |
| --- | --- | --- |
| Tesseract.js (cliente y worker) | `tesseract.min.js`, `worker.min.js` | Apache-2.0: `LICENSE-TESSERACT.txt`. Aviso del bundler (regenerator-runtime, MIT): `tesseract.min.js.LICENSE.txt` |
| Tesseract core (WASM) | `tesseract-core-simd.wasm.js` | Apache-2.0: `LICENSE-CORE.txt` |
| Modelos de idioma tessdata_fast (inglés y español) | `eng.traineddata.gz`, `spa.traineddata.gz` | Apache-2.0: `NOTICE-ENG.txt`, `NOTICE-SPA.txt` |

## Contenido de prueba sin licencia verificada

La carpeta `simulador/fixtures/` (antes `AMERICA MOVIL_files/`) contiene una página guardada del navegador usada solo para el simulador local. Su origen y licencia no están documentados en el repositorio. No debe redistribuirse fuera del uso interno de pruebas hasta que se confirme.

## Licencia del código propio

El código original de LUCARIO EXP está sujeto a la licencia propietaria del archivo [`LICENSE`](LICENSE). Esa licencia no cubre componentes de terceros ni sustituye los términos de los archivos `LICENSE` y `NOTICE` que los acompañan; sus licencias y avisos siguen aplicando.
