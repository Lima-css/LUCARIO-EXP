# LUCARIO 2.5.4 — preservar plantilla original

- Solo plantilla: conserva intacto el formato completo generado automáticamente para el ticket, incluidos título, datos existentes, estado, número y asesor. No muestra el formulario de equipos.
- Autocompletado: muestra las secciones Equipo, Decodificador y Repetidor/Mesh y su OCR, sin modificar la plantilla al cambiar de modo.
- Aplicar equipos a plantilla rellena solo líneas de equipos cuyo valor está vacío y que correspondan a los tipos identificados. No sobrescribe valores existentes ni añade bloques de equipos artificiales.
- Los borradores de Completado/Irrelevante continúan gestionados únicamente por content.js.
- Cambiar de modo no reemplaza ni borra el texto del ticket.
- Simulador actualizado con las instrucciones correctas.
