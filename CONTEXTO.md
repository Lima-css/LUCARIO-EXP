# Lucario EXP · Estado para retomar

- Rama: PRUEBAS. Manifest V3, versión 2.6.23. Último commit: 6e5d531.
- Objetivo vigente: restaurar las notificaciones nativas (ticket nuevo y avisos) que no llegaban al usuario.
- Causa: en src/background/background.js las dos llamadas a chrome.notifications.create usaban iconUrl relativo ("assets/icons/icon128.png"); Edge abortaba con "Unable to download all specified images".
- Cambio local sin commit: iconUrl: chrome.runtime.getURL("assets/icons/icon128.png") en las líneas 69 y 114. Único archivo tocado.
- Verificado: node --check OK en background.js, content.js y page-bridge.js. Prueba aislada del service worker con chrome simulado: crea el aviso, título y cuerpo correctos, ticket duplicado responde duplicate sin repetir, shyNotify usa la misma URL absoluta.
- Verificado en navegador ajeno: chrome.runtime.getURL en la consola del service worker muestra la notificación; el navegador de este PC no carga esa copia.
- Permisos: notifications presente en manifest.json; assets/icons/icon128.png válido (PNG 128x128).
- Disparador revisado: page-bridge envía ASSIGNED_TICKETS al cambiar la lista ASIGNADO y content.js notifica sin exigir el modo Vigilando.
- Pendiente: replicar el cambio en la copia que carga Edge (C:\Users\limale\... no existe en este PC) y pulsar Recargar; borrar chrome.storage.local 'lucario_notified_tickets' porque los avisos fallidos quedaron registrados 24 h.
- Pendiente aparte: borrar las tareas de prueba Lucario-WakeTest-* (requiere administrador).
- Sin commit ni push hasta que se solicite.
