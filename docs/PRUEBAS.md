# Guía de pruebas de LUCARIO-EXP

Esta guía describe comprobaciones manuales en Edge o Chrome y el simulador local. Usa datos ficticios; no pruebes envíos ni cierres en tickets reales.

## Preparar la extensión

1. Carga la carpeta raíz, donde está `manifest.json`, desde `edge://extensions` o `chrome://extensions` con Modo de desarrollador activado.
2. Recarga Laraigo y configura el perfil de asesor de prueba.
3. Confirma que el popup puede activar y pausar LUCARIO para la pestaña.

## Ejecutar el simulador

Desde la raíz del repositorio:

```bash
# Windows
py -m http.server 8765 --bind 127.0.0.1

# Linux o macOS
python3 -m http.server 8765 --bind 127.0.0.1
```

Abre <http://127.0.0.1:8765/simulador/simulador.html>. El simulador usa datos ficticios y Tesseract local; no envía las fotos de muestra a OCR.Space.

## Casos sugeridos

- **Plantillas:** comprueba que los campos se apliquen al bloque correcto y que la vista previa conserve el texto previsto.
- **OCR:** pulsa 🎯, selecciona una foto del chat y revisa el valor antes de continuar. **Esc** cancela la selección. En la extensión instalada la imagen se intenta leer con OCR.Space y, si falla la red, con Tesseract local; el simulador usa solo OCR local.
- **Etiquetas:** usa muestras de ONT, EMTA, deco y repetidor, incluidas las fotos giradas. La detección depende de la calidad y la orientación de la imagen.
- **Historial SAC:** en la extensión, deja abierta una sesión SAC autorizada en el mismo perfil. El simulador usa filas ficticias.
- **TOA:** usa los escenarios simulados disponibles; la extensión consulta una pestaña TOA abierta.
- **Notificaciones y cierre:** valida los flujos en el simulador y confirma cualquier acción en la interfaz antes de usarla en un entorno autorizado.

## Fotos de prueba

Las muestras están en [`simulador/samples/`](../simulador/samples). El simulador muestra ocho casos de imagen identificados. Trátalos como material interno de pruebas; no añadas fotos con credenciales, códigos QR o datos identificables de clientes.
