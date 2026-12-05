# Laboratorio de pruebas de LUCARIO EXP

## Inicio
1. Extraer el ZIP completo, sin separar `simulador.html` de `simulador.js`, `content.js`, `styles.css` y `AMERICA MOVIL_files`.
2. Abrir `simulador.html` en Chrome o Edge, preferiblemente en un perfil sin sesión real de Laraigo.
3. Pulsar **PRUEBAS LUCARIO** en la parte inferior izquierda.
4. Seleccionar caso y pulsar **Crear y abrir ticket seleccionado**.

## Qué se puede probar
- Generación de tickets ficticios con combinaciones válidas de Servicio y Submotivo (todos los casos predefinidos usan submotivos válidos).
- Respuesta automatizada y selección de plantilla por reglas reales de `content.js`.
- Mensajes de técnico, fotografías ficticias y eventos de video.
- Plantilla escrita por asesor, aviso completo/corto de tres minutos, selección de cierre y confirmación manual.
- Adelanto del reloj virtual en 10 segundos, 1 minuto, 2 minutos o 3 minutos y 10 segundos.
- Ausencia o llegada de respuesta durante la cuenta atrás, así como errores simulados en el cierre.
- Registro de eventos emitidos y solicitudes de cierre.

## Procedimiento recomendado para cierre automático
1. Generar ticket limpio. Seleccionarlo.
2. Confirmar que aparece una plantilla válida en el panel de LUCARIO o enviarla con su botón. Alternativamente, usar **Enviar plantilla de ejemplo**.
3. Confirmar el tipo de cierre y enviar el aviso de 3 minutos.
4. Pulsar +1 o +2 minutos; comprobar que no se cierra todavía.
5. Pulsar hasta superar los tres minutos; dar 1–3 segundos a los intervalos del navegador para evaluar la regla.
6. Repetir generando otro ticket, pero usando **Técnico responde** antes del vencimiento; no debería cerrarse automáticamente.

## Alcance y limitaciones
- Simula un servidor de Laraigo en el navegador; no interactúa con un backend real.
- La extensión usa `Date.now()` para los tres minutos y el simulador adelanta esa hora virtual. Los `setTimeout` de corta duración siguen siendo temporizadores de tiempo real.
- Las imágenes son archivos ficticios del simulador; el video es un evento simulado, no un archivo de video auténtico.
- Las respuestas automáticas pueden requerir unos segundos reales para concluir su secuencia.
- Para probar el cierre real se necesita la plataforma oficial, no este simulador.
- En caso de extraer archivos y abrir con `file://`, los permisos y políticas del navegador pueden afectar algunos recursos; usar un servidor local estático para pruebas más consistentes.

## Corrección de formatos de ticket
- El catálogo del panel es la fuente única para Servicio y Submotivo, también para los tickets iniciales y aleatorios.
- Cambios de equipo, cambios de plan y traslados se expresan en `Servicio:` con `Submotivo: Activaciones`.
- Entrega y baja Mesh se expresan en `Servicio:` con `Submotivo: Registro de Mesh` (o Activaciones cuando corresponda).
- No se generan submotivos autónomos de operaciones; se conserva intacta la lógica operativa de `content.js`.
