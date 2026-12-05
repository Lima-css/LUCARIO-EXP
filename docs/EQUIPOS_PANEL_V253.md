# LUCARIO 2.5.3 - correcciones del panel equipos

- Solo plantilla: muestra únicamente N. TICKET y REALIZADO POR; el formulario de equipos queda oculto.
- Autocompletado: habilita Equipo, Decodificador y Repetidor/Mesh con botones OCR independientes y modelos sugeridos.
- Los borradores se mantienen de forma independiente por ticket mientras la pestaña permanece abierta.
- Selector OCR sin aviso intermedio: cuando se detecta texto llena el campo; si no hay lectura, muestra una indicación en la misma sección y permite escribirlo.
- OCR con detección automática de etiquetas claras, paso de mejora si falta el dato y rotaciones opcionales. No hay recorte manual.
- El autocompletado requiere pulsar «Aplicar equipos a plantilla» tras revisar identificadores. El OCR por sí solo no cierra tickets.
- La interfaz tiene desplazamiento vertical.
- En simulador.html, cargar imágenes de Laboratorio OCR como mensajes del técnico y seleccionarlas desde el chat.

IMPORTANTE: El OCR no se ha podido ensayar de extremo a extremo en el navegador de esta sesión por restricciones de navegación local. Revisar el comportamiento en Chrome antes del uso operativo.
