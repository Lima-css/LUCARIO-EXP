LUCARIO-EXP · Guía de pruebas para Edge

(Texto conservado de LEEME-PRUEBAS.txt, escrito para la versión 2.6.16. La versión actual está en manifest.json. Solo se actualizó la ruta del simulador y se añadió la nota sobre el respaldo en nube.)

1. Extrae el ZIP. Conserva la versión anterior, pero desactívala para que solo una extensión gestione el ticket.
2. En edge://extensions, activa Modo de desarrollador si tu organización lo permite, selecciona Cargar descomprimida y abre la carpeta LUCARIO-EXP, que contiene manifest.json.
3. Recarga Laraigo. Al entrar a Laraigo por primera vez, escribe tu nombre y cuenta E. En Códigos → Editar perfil de asesor podrás cambiarlos sin reinstalar.

Para probar en un ticket ficticio:
- Autocompletado → Aplicar campos a la plantilla: coloca la línea del equipo inmediatamente bajo su encabezado, sin líneas vacías. No envía por sí solo.
- Solo plantilla mantiene los espacios originales para editar a mano.
- Escanear equipo → clic en una foto del chat (o arrastrar un recuadro): se abre la foto original en un recortador con zoom (rueda), recuadro ajustable y desplazamiento (botón derecho); Enter escanea y Esc cancela. El OCR usa los píxeles originales de la foto; si no se puede acceder a ella, se usa la captura visible de la zona arrastrada.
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
- Pulsa Escanear equipo y elige una foto del chat. Recorta la línea de la serie o de la C MAC (la etiqueta explicativa no es obligatoria; el recorte puede estar girado o tener códigos de barras cerca). Una cadena solo numérica se toma como C MAC únicamente si el tipo elegido es EMTA. Lee solo los caracteres visibles (no lee códigos de barras), localmente. Si el valor no es fiable, el campo no cambia y se usa el respaldo en nube.
- Respaldo en nube: si el OCR local no obtiene un identificador claro, la extensión envía la foto reducida a api.ocr.space (ocr/scan.js). El simulador carga el mismo ocr/scan.js, así que también puede usar ese respaldo (se comprobó al probar la foto ont-huawei-hg8145x6-13). Usa solo las fotos de muestra y evita fotos con datos de clientes.
- Repetidores: ZTEY y ZTE0 se completan como ZXHN H3601P; una serie que empieza por 4 se completa como K562E-10 solo si elegiste Repetidor.
- Deco IPTV: el autocompletado incluye solo la serie y el modelo. Deco HFC conserva la serie, la UA y el modelo.
