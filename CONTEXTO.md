# Lucario EXP · Estado para retomar

- Rama: PRUEBAS. Manifest V3. Último commit confirmado: 14fca27.
- Cambios locales sin confirmar:
  - Deco HFC/FTTH: en filas de deco la serie manda. M = DECO HFC (pide UA); otra = DECO IPTV. Aplica aunque el tipo se fijara con "+ Deco" o fichas. Archivo: src/content/content.js (decoKindFromSerial, addRow > update).
  - Cierre instantáneo: el ticket sale de la bandeja y el chat se deselecciona antes de la API; si falla, se resincroniza. Archivo: src/bridges/page-bridge.js (CLOSE_TICKET, hideClosedTicketLocally).
  - Plantilla + 3 min: el timeout de envío ya no reenvía por XHR (causaba mensaje duplicado y ruta DOM lenta). Resultado incierto: no reintenta. Timeouts: puente 15 s, panel 17 s. Archivos: page-bridge.js (apiPostJson, SEND_API_REPLY), content.js (sendMessageViaApi).
  - Registro de tiempos en consola: [LUCARIO-TIEMPO] (plantilla, aviso 3 min, API).
- Pruebas: node --check OK en ambos. Deco en simulador con Playwright: OK. Cierre y envío con arnés Node (puente simulado, sin Laraigo): OK; incluido servidor colgado (1 llamada, sin XHR, incierto a 15 s).
- Sin probar en Laraigo real: cierre, plantilla y 3 min.
- Pendiente: medir en Laraigo con la consola abierta y leer los [LUCARIO-TIEMPO]. Si la API tarda ~20 s, el cuello de botella es el servidor.
- Decisión pendiente: adelantar la clasificación al elegir motivo, para que "Cerrar ya" haga una sola llamada.
- Commit y push solo cuando se solicite.
