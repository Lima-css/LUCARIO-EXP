# OCR v2.5.8 (base de Plantillas)

- Preprocesamiento original adaptado de `src/panel/ocr-extension.js` de Plantillas: ampliar fotos pequeñas, escala de grises y contraste.
- Reglas de extracción original para ONT, decos y repetidores adaptadas dentro del namespace privado de LUCARIO.
- No se incluye OCR.Space, recorte manual, cropper, modal de recorte ni notificaciones.
- Selección 🎯 directamente de imágenes de Laraigo o del simulador.
- La primera lectura es sobre la foto completa. Solo si no se detecta el identificador y la foto es horizontal, se realiza una rotación automática para etiquetas giradas.
- No se modifican los borradores de plantillas ni la lógica de estados.
- `eng.traineddata.gz` incluido: a diferencia de la extensión de referencia, aquí se usa inglés porque no se incluye `spa.traineddata`.
- Validar en Chrome con fotos reales: la sintaxis no garantiza precisión OCR.
