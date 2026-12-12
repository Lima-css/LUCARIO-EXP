LUCARIO-EXP · Guía de pruebas para Edge

(Texto conservado de LEEME-PRUEBAS.txt, escrito para la versión 2.6.16. La versión actual está en manifest.json. Solo se actualizó la ruta del simulador y se añadió la nota sobre el respaldo en nube.)

1. Extrae el ZIP. Conserva la versión anterior, pero desactívala para que solo una extensión gestione el ticket.
2. En edge://extensions, activa Modo de desarrollador si tu organización lo permite, selecciona Cargar descomprimida y abre la carpeta LUCARIO-EXP, que contiene manifest.json.
3. Recarga Laraigo. Al entrar a Laraigo por primera vez, escribe tu nombre y cuenta E. En Códigos → Editar perfil de asesor podrás cambiarlos sin reinstalar.

Para probar en un ticket ficticio:
- Autocompletado → Aplicar campos a la plantilla: coloca la línea del equipo inmediatamente bajo su encabezado, sin líneas vacías. No envía por sí solo.
- Solo plantilla mantiene los espacios originales para editar a mano.
- Escanear equipo (🎯): el cursor permite hacer clic directamente en una imagen del chat (se resalta al pasar); al elegirla se analiza la imagen completa y se rellena el campo. Esc cancela. No se elige ninguna imagen automáticamente ni se abre un recortador.
- Para el simulador con OCR, inicia desde la carpeta raíz del repositorio (la que contiene manifest.json): py -m http.server 8765 --bind 127.0.0.1
  Luego abre http://127.0.0.1:8765/simulador/simulador.html. Usa datos ficticios.
- No hagas pruebas de envío ni de cierre en un ticket real.

FOTOS DE EQUIPO EN EL SIMULADOR
- Laboratorio → Simular al técnico → Fotos para escanear: 7 casos.
- Pulsa una muestra para adjuntarla al ticket simulado. Después selecciónala dentro del chat con Escanear equipo.
- La descripción de cada muestra indica qué dato se espera. Se han tapado credenciales y códigos QR; las fotos se conservan como casos de prueba locales.
- Los casos de lado, con varios identificadores y con etiquetas distintas son pruebas de detección, no resultados garantizados.

HISTORIAL SAC
- En la extensión basta con dejar la sesión autorizada de SAC abierta en otra pestaña o ventana del mismo perfil de Edge. No pegues un enlace. En SAC de la extensión escribe la SN de la ONT y pulsa Consultar.
- Acción y Fecha. La columna Acción incluye el icono original de éxito o fallo a la izquierda del texto.
- El simulador utiliza exclusivamente casos ficticios: prueba con ZTEG12345678.

OCR DE EQUIPOS
- Pulsa 🎯 y haz clic en la foto del chat. El motor sigue el flujo de plantillas-extension: una sola pasada de Tesseract sobre la imagen completa y extracción por tipo de equipo; no corrige giros ni inclinaciones y no hace reintentos. Una cadena solo numérica se toma como C MAC únicamente si el tipo elegido es EMTA. No lee códigos de barras. Si no hay un valor fiable, el campo no cambia.
- OCR: local por defecto. Con una clave de OCR.Space guardada en el popup, el texto sale de OCR.Space (como en Plantillas) y local queda de respaldo. Sin clave no se envía ninguna foto.
- Repetidores: ZTEY y ZTE0 se completan como ZXHN H3601P; una serie que empieza por 4 se completa como K562E-10 solo si elegiste Repetidor.
- Deco IPTV: el autocompletado incluye solo la serie y el modelo. Deco HFC conserva la serie, la UA y el modelo.
