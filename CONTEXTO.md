# Lucario EXP · Estado para retomar

- Rama: PRUEBAS. Manifest V3. Último commit: bbbf567.
- Confirmado en Laraigo real: el cierre es inmediato.
- Confirmado en Laraigo real (tiempos): envío normal ~1 s (API 600 ms + plantilla + aviso). Demoras de ~15 s ocurren cuando el servidor no responde (TIMEOUT).
- Plantilla + 3 min y Consulta · 3 min: envío por la caja del chat (domFirst), en ese orden; la cuenta de 3 min empieza al final. Archivo: src/content/content.js (pasteAndSendSingleMessage, domFirst).
- Deco HFC/FTTH: M = DECO HFC (pide UA); otra = DECO IPTV. Archivo: src/content/content.js (decoKindFromSerial).
- Cierre instantáneo: el ticket sale de la bandeja antes de la API; si falla, se resincroniza. Archivo: src/bridges/page-bridge.js (CLOSE_TICKET).
- Cierre con reintento: 2 s y 5 s, solo ante NETWORK_ERROR o TIMEOUT; no verifica antes si el ticket sigue abierto. Archivo: src/content/content.js (shyCloseTicket).
- Pendiente: tras un fallo el ticket no reaparece en la bandeja sin recargar, porque el sondeo no despacha a Redux.
- Log de diagnóstico: [LUCARIO-TIEMPO] (tiempos) y "respuesta no válida" con código y texto de error (sin contenido del chat).
- Pruebas: node --check OK. Simulador (Playwright): deco, plantilla + 3 min en orden y Consulta · 3 min, un envío cada uno. Cierre en simulador no concluyente (el simulador reemplaza el puente).
- Pendiente en Laraigo real: confirmar que el envío por caja del chat no se duplica ni cae en otro chat.
- Pendiente de decisión: reintento automático con el mismo uuid (solo si el servidor descarta duplicados por uuid) y cambiar el timeout de 15 s.
- Tema laraigo-temas: el fix de login (62f67cd en main) evita marcar el panel de Lucario como tarjeta de login.
- Commit y push solo cuando se solicite.
