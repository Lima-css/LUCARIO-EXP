# Autocompletado de derivaciones PEXT FTTH

Al seleccionar **SIN SERVICIO** o **NIVELES FUERA DE RANGO** en una derivación PEXT FTTH, el editor completa automáticamente los siguientes campos de la plantilla:

- **TÉCNICO**: se toma del formato del ticket cuando aparece como `Hola, soy el técnico NOMBRE del departamento ...`.
- **CONTRATA**: se extrae de `de la contrata EMPRESA, necesito ayuda ...`.
- **RPC TEC**: se utiliza solamente si la conversación incluye un campo etiquetado `RPC TEC:`, `Teléfono del técnico:` o `Celular del técnico:`. Si no aparece, se deja vacío.
- **OBS**: `FAT SIN SERVICIO` o `FAT CON NIVELES FUERA DE RANGO`, según la opción elegida.

No se rellenan datos inventados, ni se reemplazan campos que el usuario ya haya escrito o valores predefinidos de una plantilla personalizada.

## Pruebas

1. En el simulador, selecciona **PEXT FTTH** y crea un ticket nuevo.
2. Elige **SIN SERVICIO** y comprueba los campos automáticos.
3. Elige **NIVELES FUERA DE RANGO** y comprueba el nuevo texto de OBS.
4. Edita la plantilla manualmente y verifica que LUCARIO no sobrescribe los cambios.
5. Prueba con un formato sin `RPC TEC:` y verifica que se conserve vacío.

**Alcance:** solamente PEXT FTTH; las plantillas de HFC y los demás submotivos se mantienen sin modificaciones.
