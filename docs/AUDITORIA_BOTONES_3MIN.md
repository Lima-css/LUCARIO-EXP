# Auditoría de botones, envíos y cierre automático — LUCARIO V13

## Problemas corregidos

1. **Doble envío en el respaldo DOM**: al simular Enter se invocaba también `requestSubmit`, lo cual podía provocar dos envíos. Se conserva solo el evento Enter.
2. **Botón incorrecto**: el selector de respaldo escogía el último botón situado cerca de la caja, aunque no fuera «Enviar». Se eliminó esa búsqueda por cercanía; únicamente se permite un botón que tenga indicios explícitos de envío.
3. **API sin confirmación**: cuando la API tardaba más de 9,5 segundos, se interpretaba el tiempo agotado como fallo definitivo y se intentaba de nuevo por DOM. Ahora ese resultado es «desconocido» y se exige comprobar el chat antes de reintentar.
4. **Cambio de chat durante un envío**: el respaldo DOM vuelve a comprobar el ticket/conversación antes de escribir y enviar.
5. **Remitente ambiguo**: un `userid` positivo no es prueba de que el mensaje sea del asesor. Para iniciar la cuenta atrás por mensaje en vivo se exige `usertype: agent/asesor`. La misma restricción se aplica al reconocimiento del asesor en el historial.
6. **Cierre automático sin confirmación del servidor**: antes de cerrar, se exige una lectura exitosa y actualizada de las interacciones; si no hay verificación, el ticket no se cierra automáticamente y queda como vencido.

## Comportamiento que se conserva

- Botón «Consulta adicional · 3 min»: envía el aviso y activa la cuenta después de confirmar el envío.
- Cierre manual: requiere pulsar «Cerrar ya» y confirmar.
- Cierre automático: continúa a los 3 minutos siempre que el técnico no haya respondido, el ticket esté completo, la automatización no esté cancelada y la verificación del historial sea correcta.
- Plantillas, códigos, respuesta automática, simulador y módulo TOA permanecen en el proyecto.

## Pruebas efectuadas

- Sintaxis JavaScript: todos los archivos `.js` pasaron `node --check`.
- Pruebas de regresión con Node VM: Enter sin `requestSubmit`, identificación del asesor, ausencia de clic en botones cercanos arbitrarios, timeout sin reintento DOM, confirmación manual por ticket, bloqueo del cierre con historial no verificable, cierre permitido tras verificación correcta.
- Integridad ZIP.

## Limitaciones

No se ha ejecutado una sesión real de Laraigo ni una consulta autenticada de TOA en el navegador del usuario. La prueba de simulación no equivale a validar el comportamiento operativo en Edge, particularmente con el formato real de mensajes y controles del sitio. Se recomienda probar con un ticket de prueba antes de habilitar el cierre automático en la cuenta de trabajo.
