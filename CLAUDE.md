# Lucario EXP · Guía para Claude Code

Responde en español y de forma breve. Al retomar una tarea, usa el resumen de @CONTEXTO.md y contrástalo con el código actual. No necesitas recuperar el chat anterior.

## Antes de editar

- Comprueba la rama y los cambios locales con `git status -sb`. Respeta el trabajo sin confirmar. No cambies de rama por tu cuenta.
- Consulta `git log -1 --oneline`. Si el último commit es de documentación o no explica el problema, usa `git log -1 --oneline -- <ruta>` y revisa solo el diff relevante. Si no hay Git, trabaja con la copia disponible y avisa de esa limitación.
- Localiza la función afectada con una búsqueda dirigida. Lee únicamente los fragmentos necesarios. Amplía la revisión si hay dependencias concretas. No cargues todo el repositorio, el historial ni las imágenes de prueba.

## Al trabajar

- Haz cambios mínimos. Conserva la interfaz y los flujos ajenos al pedido. Si solo se pide un análisis, no escribas archivos.
- Resuelve directamente las tareas pequeñas. Para trabajo extenso, considera Antigravity solo si está disponible, autorizado y aporta valor. Evita análisis duplicados. No compartas credenciales, datos de clientes ni capturas de producción.
- Verifica el cambio con pruebas específicas. Para JavaScript compatible usa `node --check <archivo>`. Para cambios de comportamiento prueba el caso afectado en el simulador con datos ficticios. No envíes mensajes ni cierres tickets reales.

## Al terminar

- Si hubo cambios y el alcance lo permite, reemplaza el resumen de CONTEXTO.md con el estado vigente. Mantén un máximo de 20 líneas. Incluye objetivo, archivos, decisiones, pruebas realizadas, pendientes y siguiente paso. Distingue cambios locales de los ya confirmados. No inventes hashes ni copies conversaciones.
- Informa qué cambió, qué se verificó y qué falta. Haz commit o push solo cuando se solicite. Si se pide un commit, incluye solo los archivos de la tarea y el resumen actualizado.
