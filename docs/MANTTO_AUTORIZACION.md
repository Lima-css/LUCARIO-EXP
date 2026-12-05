# SOT Mantenimiento y autorización

Con `Submotivo: Generación de Mantto`, la plantilla SOT Mantto se autocompleta con TÉCNICO y CONTRATA. También se habilita **Código de autorización**. En este caso, el formulario pide solo **SN/MAC a retirar** y **Motivo**; no muestra ni exige SN/MAC a instalar, ni lo incluye en el texto final.

Al generar el código, la plantilla de autorización se añade **debajo de SOT Mantto en el mismo editor**, separada por una línea en blanco para distinguir los dos formatos. El botón **Solo plantilla SOT Mantto** permite volver a la plantilla de mantenimiento que estaba preparada, sin consumir otro consecutivo.

Con `Submotivo: Reenvío de señal` el formulario sigue solicitando retirar e instalar. Un código se consume solo al confirmar la generación; cancelar no lo consume.

**Pruebas manuales:** verificar ambas categorías, cambiar de ticket, generar código, volver a Mantto y comprobar los consecutivos. El código de asesor continúa siendo configurable.
