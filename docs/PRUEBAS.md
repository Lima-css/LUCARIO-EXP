# Lista de pruebas funcionales

Las casillas sirven para ejecutar una nueva ronda de pruebas. No implican que se hayan ejecutado en esta entrega.

- [ ] Cargar la extensión sin errores.
- [ ] Activar y desactivar la extensión desde el popup.
- [ ] Seleccionar un ticket y verificar que se muestra su contexto correcto.
- [ ] Generar una respuesta y comprobar el destinatario antes de enviar.
- [ ] Enviar un mensaje desde la acción correspondiente y verificar su aparición en la conversación.
- [ ] Comprobar que los controles antirrepetición evitan envíos no deseados.
- [ ] Guardar, restaurar y copiar una plantilla.
- [ ] Enviar una plantilla y comprobar que se envía realmente, en vez de dejarse únicamente escrita.
- [ ] Registrar Completado y comprobar la clasificación de cierre.
- [ ] Registrar Irrelevante y comprobar la clasificación de cierre.
- [ ] Enviar el aviso de consulta adicional y verificar el inicio de la cuenta de tres minutos.
- [ ] Comprobar el comportamiento al recibir una respuesta durante la espera.
- [ ] Verificar las condiciones del cierre automático.
- [ ] Ejecutar Cerrar ya y verificar la solicitud de confirmación.
- [ ] Cancelar el cierre automático y verificar que no se ejecuta después.
- [ ] Cambiar de ticket y comprobar que el estado no se mezcla con otro.
- [ ] Comprobar las notificaciones y el control de duplicados.

## Selección de plantillas

- [ ] Activaciones + Cambio de plan/equipo/traslado => plantilla específica.
- [ ] Registro de Mesh + Entrega Mesh / Baja de accesorio => plantilla Mesh correspondiente.
- [ ] Cambio de plan/equipo/traslado/Mesh como submotivo independiente => sin plantilla automática.
- [ ] Reenvío, Mantto, Cintillos y PEXT => rutas existentes.

## Editor de plantillas en mayúsculas

1. Abrir un ticket y escribir texto en minúsculas en el cuadro de plantilla: debe convertirse a mayúsculas sin mover el cursor de lugar.
2. Pegar texto mixto en el cuadro: debe convertirse a mayúsculas.
3. Abrir configuración, editar una plantilla con texto mixto, guardarla y volverla a abrir: debe estar en mayúsculas.
4. Pulsar **Copiar plantilla**: el portapapeles debe contener el texto en mayúsculas.
5. Pulsar **Enviar plantilla** en el simulador: debe enviarse el texto en mayúsculas.
6. Si un userscript externo modifica la caja de chat de Laraigo después de la inserción, desactivar ese userscript para el sitio o excluir el área de redacción, pues una transformación posterior es ajena al panel de LUCARIO.
