# Reconocimiento de plantillas con imagen

La extensión reconoce el texto de una plantilla del asesor aunque el mensaje también incluya una imagen, siempre que Laraigo exponga ese texto en `interactiontext`, `caption`, `text` o los campos anidados equivalentes. Se ignoran las URLs de imágenes sin plantilla.

## Prueba local

1. Abre `simulador.html` con la extensión cargada.
2. Crea o abre un ticket de prueba.
3. En el panel de pruebas pulsa **Enviar plantilla + imagen (asesor)**.
4. Comprueba que el editor de Cierre contiene el texto de la plantilla, no el enlace de la imagen.
5. Repite sin adjunto y verifica que los mensajes simples siguen reconociéndose.

El esquema exacto de mensajes mixtos en la instancia real puede variar; para casos no cubiertos será necesario un ejemplo anonimizado de la estructura.
