# OCR v2 — escaneo rápido + selector de equipos

- El botón 🎯 activa solamente un cursor para seleccionar una fotografía de Laraigo. No aparece ningún aviso de progreso.
- Tesseract inglés se precarga al empezar a seleccionar. El escaneo hace una pasada original limitada a 1650 px en su lado mayor y una pasada por una región central automática hasta 2100 px solo si falta MAC o serie. Tercer intento excepcional para imágenes horizontales giradas sin datos. No hay cinco pasadas obligatorias, ni recorte manual ni servicio externo.
- El formulario posterior permite corregir MAC (con `:` automáticos), serie, categoría y modelo. Modelos HFC / FTTH provienen del catálogo JSON; decos incluyen SEI800AMX, SEI800AMXPE, B866V2 y B866V2-H; mesh incluye ZXHN H3601P y Huawei K562E-10.
- Regla de decos: prefijo de serial GZ -> familia SEI800AMX; ZTEATV -> B866V2 como sugerencia inicial. El sufijo -H no se deduce del prefijo: hay que seleccionarlo si corresponde.
- Modos: «Solo plantilla» añade los datos al texto de la plantilla. «Autocompletar campos y plantilla» hace lo mismo y además rellena el SN/MAC del formulario de autorización SI está abierto; no abre formularios ni consume códigos.
- Cambio de estado: «Mantener estado actual» por defecto; Completado / Irrelevante solo cuando el usuario elige explícitamente, usando los botones existentes para respetar los borradores por ticket.
- Todo es modificable antes de aplicar. No se hace envío directo al chat ni cierre automático.
- La lectura OCR puede confundirse con varios MAC o SN (GPON SN, WiFi MAC, etc.); se exige validación humana.

## Pruebas pendientes

Validación visual y de precisión en un navegador real con fotos en Laraigo, incluidas imágenes rotadas y reducidas a miniaturas. La prueba de sintaxis JavaScript no demuestra precisión de OCR ni disponibilidad de imágenes protegidas.
