# AGENTS.md — instrucciones para Codex

## Contexto del proyecto
Extensión LUCARIO EXP para Laraigo (Chrome/Edge, Manifest V3). Gestiona tickets, plantillas, envío, temporizador, TOA, cierre y simulador.

## Reglas de trabajo
- Antes de editar, revisar este archivo, el README (si existe), el estado de Git, los commits recientes relevantes y solo los archivos relacionados con la tarea.
- No leer todo el repositorio de manera indiscriminada. Ampliar el alcance únicamente si hay dependencias necesarias.
- Realizar cambios mínimos y localizados. No reescribir, eliminar ni renombrar funcionalidades ajenas a la solicitud.
- Mantener la compatibilidad con el comportamiento existente y evitar regresiones; no incluir refactors no solicitados.
- No suponer que un comportamiento documentado ya está implementado: comprobar el código actual.
- Ejecutar las comprobaciones disponibles que correspondan al cambio. Si no pueden ejecutarse, declararlo expresamente.
- No exponer secretos, credenciales, tokens, datos personales ni contenido de producción en logs o commits.
- No realizar push, despliegues ni cambios destructivos adicionales sin que la tarea lo requiera claramente.

## Consideraciones específicas
- Respetar lógica de detección del ticket/SOT, prevención de duplicados y estados Completado/Irrelevante; probar cierre y envío en simulador antes de afirmar que funcionan.

## Entrega y continuidad
- Informar archivos cambiados, motivo, pruebas ejecutadas, resultados y riesgos pendientes.
- Cuando se solicite transferir a otro chat o tarea de Codex, producir un resumen técnico breve: objetivo, archivos modificados, decisiones, cambios confirmados en Git y siguiente paso concreto.
- Usar el código en la rama actual como fuente de verdad; el historial de conversación y los resúmenes solo aportan contexto.
