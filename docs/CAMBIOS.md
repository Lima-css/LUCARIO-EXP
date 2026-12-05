# Ajuste de plantillas — 2.4.8.3

- Eliminada la selección directa por submotivos no previstos: Cambio de plan, Cambio de equipo, Traslado y Mesh.
- La clasificación de esos trabajos depende de los campos `Submotivo: Activaciones` / `Registro de Mesh` y `Servicio:`.
- Se conservan los demás módulos de respuesta, seguimiento, temporizadores y cierre.
- Añadida la tabla funcional de selección de plantillas.

# Registro de cambios

## Versión 2.4.8.3 — Organización funcional

- Documentación centrada en las operaciones de respuesta, plantillas, seguimiento y cierre.
- Descripción del flujo de atención y de las responsabilidades de los módulos.
- Lista de pruebas funcionales para una nueva validación operativa.
- Conservación del código de ejecución de la versión organizada, con sus contratos de integración.

## Comprobaciones de empaquetado

- Sintaxis de JavaScript revisada.
- Estructura del paquete ZIP revisada.
- No se realizaron cambios adicionales en las funciones de ejecución en esta revisión de documentación.

## Corrección de casos del simulador
- Tickets iniciales, aleatorios y generados desde el panel utilizan una única tabla de combinaciones válidas de `Submotivo` y `Servicio`.
- Eliminados los submotivos independientes de cambio de equipo, cambio de plan, traslado y activación Mesh en la simulación.
- Se preservan las reglas de `content.js` y las funciones de pruebas de mensajes, evidencias, temporizador y cierre.

- Se retiraron los botones de exportar/importar del contador diario; ahora permite disminuirlo manualmente.
- Se reforzó el tema navideño en toda la interfaz con CSS estático.


## Contador y Navidad (26/11/2026)
- Retirado el texto informativo inferior del contador diario.
- Nuevo botón «Reiniciar» con confirmación dentro del panel: fija en cero el contador del asesor en el día actual; el siguiente código será 1.
- Aumento de decoración navideña solo con CSS estático, sin temporizadores ni recursos externos.
- La numeración sigue siendo local al navegador y al asesor; reiniciar puede reutilizar números anteriores.

## Corrección del simulador: Reenvío de señal
- Se corrigió la conservación de plantillas predeterminadas antiguas (por ejemplo, PEXT) cuando el ticket actual corresponde a otro submotivo.
- Se respetan las plantillas editadas manualmente.
- Los tickets nuevos de simulación usan una secuencia persistente para no reutilizar números después de recargar la página.
- La detección sigue usando los campos `Submotivo` y `Servicio`; no se modificaron las reglas de clasificación ni las funciones de cierre.

## 2.4.9 — TOA: servicio / subtipo y ticket en autorización
- **Fuera de TOA:** el panel muestra solo `TECNOLOGÍA - SERVICIO` (línea `SERVICIO:` de la plantilla, sin el `[código]` ni `/SIAC`), p. ej. `FTTH - MIGRACION TECNOLOGICA DE HFC A FTTH`.
- **Actividades normales:** Instalación / Mantenimiento / Cambio de plan → `TECNOLOGÍA - Tipo` y debajo el Sub Tipo sin el código previo al guion (`FTTH - Instalación` / `1PLAY INTERNET`). Cualquier otro tipo (p. ej. migración) → solo `TECNOLOGÍA - SERVICIO` (campo Acciones Orden), sin Sub Tipo.
- Si TOA no entrega ese dato en la búsqueda, se lee de las respuestas que TOA carga al abrir la SOT en la misma pestaña (solo memoria; nada sale de TOA salvo el texto final). Pulsa ↻ después de abrirla.
- La consola de la pestaña TOA registra los **nombres** de los campos de la fila (sin valores) para diagnóstico.
- La plantilla de **Código de autorización** ahora empieza con `TICKET: <número>`.
