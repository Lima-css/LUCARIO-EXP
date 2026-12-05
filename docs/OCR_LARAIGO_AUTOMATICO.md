# Selector 🎯 y OCR local (LUCARIO 2.5.0)

- Botón 🎯 en plantilla de ticket y en campos SN/MAC a retirar/instalar.
- Solo selecciona imágenes existentes en la página Laraigo; sin carga desde PC, sin Ctrl+V y sin recorte manual.
- Captura con clic en la fotografía, y permite cancelar con Esc.
- Reconocimiento local Tesseract.js, datos de idioma inglés y motor WASM incluidos dentro de LUCARIO.
- Intentos automáticos progresivos x1, x2, x3, x4 y x5; variantes de contraste y binarización; en x4/x5 usa zonas automáticas de la imagen. Limitación de tamaño de lienzo para evitar consumo excesivo.
- Se detiene anticipadamente al obtener MAC con confianza suficiente o MAC y serie; si hay duda permite revisar y corregir los campos antes de insertar.
- Resuelve modelo por prefijo MAC del catálogo de referencia previamente guardado cuando existe asociación. Es inferencia y debe comprobarse con la etiqueta real.
- No modifica ni carga archivos de la extensión Plantillas.
- No incorpora nube OCR ni APIs externas.

## Verificaciones necesarias

Esta versión fue validada estáticamente (JavaScript, manifiesto, contenido ZIP); no se ha probado con una sesión Laraigo real. Si Laraigo emplea imágenes renderizadas como `background-image` sin `<img>`, deberán adaptarse los selectores de captura a esa estructura. El zoom no permite recuperar información que no esté registrada en la foto original.
