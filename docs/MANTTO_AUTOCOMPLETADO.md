# SOT Generación Mantto — autocompletado

Al seleccionar una plantilla **SOT Generación Mantto**, la extensión completa los campos `TECNICO:` y `CONTRATA:` a partir del mensaje inicial de la conversación, con la misma extracción utilizada en PEXT FTTH.

- `MOTIVO:` permanece sin cambios para completarlo manualmente.
- Si falta el nombre o la contrata, el campo queda vacío: no se inventa ningún dato.
- Si personalizaste la plantilla y esos campos ya tienen texto, la extensión no los sobrescribe.
- La detección sigue dependiendo de `Submotivo: Generación de Mantto` y no altera las respuestas, el cierre ni los códigos de autorización.

## Prueba de ejemplo

Mensaje del técnico:

```text
Hola, soy el técnico FLORES VEGA CESAR AUGUSTO del departamento
LIMA, de la contrata REDES DEL NORTE E.I.R.L., necesito ayuda del grupo
Submotivo: Generación de Mantto
```

Fragmento esperado en la plantilla:

```text
MOTIVO:
TECNICO: FLORES VEGA CESAR AUGUSTO
CONTRATA: REDES DEL NORTE E.I.R.L.
```

Si el ticket no contiene datos reconocibles, los campos siguen vacíos.
