# Arquitectura funcional

## Componentes

- **`content.js`:** coordinación del ticket activo, análisis del contexto, generación y envío de respuestas, configuración de plantillas, estado del seguimiento y acciones de cierre.
- **`page-bridge.js`:** integración con las funciones disponibles en el contexto de ejecución de Laraigo.
- **`background.js`:** procesamiento de eventos del navegador y notificaciones.
- **`popup.js`:** controles generales de activación.
- **`simulador.js`:** lógica del entorno de simulación.

## Flujo de una atención

1. **Captura del ticket:** identificar la conversación seleccionada y consultar los datos disponibles.
2. **Análisis y respuesta:** identificar el contexto y preparar la operación de respuesta apropiada.
3. **Prevención de duplicados:** comprobar el estado de los mensajes previos antes de realizar determinados envíos.
4. **Gestión de plantillas:** cargar el texto adecuado y permitir su envío, copia o edición.
5. **Seguimiento:** observar nuevas respuestas y actualizar el estado de atención.
6. **Clasificación:** registrar el resultado como Completado o Irrelevante.
7. **Consulta adicional:** registrar el envío del aviso y mantener un temporizador de 180 000 ms, con las comprobaciones adicionales definidas por el módulo.
8. **Finalización:** efectuar el cierre cuando corresponda o mediante confirmación de cierre manual.

## Reglas de mantenimiento

- No cambiar IDs de elementos, mensajes internos, nombres de eventos, claves persistentes ni contratos de integración sin actualizar sus consumidores.
- Mantener el estado y los temporizadores separados por ticket.
- Conservar las validaciones de duplicados y la confirmación del cierre manual.
- Probar el envío y el cierre con tickets de prueba después de modificar la lógica operativa.
