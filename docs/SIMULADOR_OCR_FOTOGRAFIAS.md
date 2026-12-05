# Simulador OCR con fotos reales de referencia

`simulador.html` ahora carga `tesseract.min.js` y `lucario-ocr.js`, muestra cinco imágenes reales en el panel **PRUEBAS LUCARIO > Laboratorio OCR 🎯** y puede adjuntarlas al chat de prueba.

## Uso

1. Abre una terminal dentro de la carpeta `LUCARIO-EXP`.
2. Ejecuta `python -m http.server 8765`.
3. Abre `http://localhost:8765/simulador.html` en Chrome/Edge.
4. Abre o crea un ticket en el simulador.
5. En **Laboratorio OCR 🎯**, pulsa una foto o **Añadir las 5 fotos al ticket abierto**.
6. En el panel LUCARIO pulsa **🎯 Escanear equipo** y selecciona la fotografía desde la conversación ficticia.
7. Comprueba los campos MAC, serie y modelo y confirma solamente si los caracteres son correctos.

Las imágenes no se envían fuera del equipo. `simulador.html` no conecta con un Laraigo real. No uses `file://`, dado que los workers de OCR pueden fallar por restricciones de origen local. El motor Tesseract local puede tardar en iniciar. La validación estática no equivale a una prueba de OCR en navegador: los resultados concretos no están garantizados.

Fotos: decodificador Claro SEI800AMX (distancias y orientaciones distintas) y ONT ZTE ZXHN F6600P. Se conservan como muestras únicamente en el simulador, no se agregan al selector real de Laraigo.
