# LUCARIO OCR - arreglo de simulador

- Arreglada la resolucion de assets (Tesseract worker, WASM, eng.traineddata.gz, y catalogo): `chrome.runtime.getURL()` en la extension, URL relativa en localhost.
- Eliminada la nota azul bajo la modalidad Solo plantilla.
- Solo plantilla: mantiene sin cambios la plantilla original generada por LUCARIO.
- Autocompletado: habilita campos y selector OCR para equipo/decodificador/mesh.
- Si falla OCR, inspeccionar F12 > Console, filtro `LUCARIO OCR`.
- Servidor: ejecutar `python -m http.server 8765` desde carpeta LUCARIO-EXP y abrir `/simulador.html`.
- No se han hecho pruebas de extremo a extremo en el navegador; validar lectura de etiquetas reales y revisar caracteres.
