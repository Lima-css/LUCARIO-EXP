# TOA para LUCARIO V13

- Usa Microsoft Edge con Laraigo y Oracle TOA abiertos y TOA autenticado.
- Recarga ambas pestañas después de instalar la extensión.
- **Paso obligatorio de activación:** realiza al menos una búsqueda normal de SOT desde la propia interfaz de TOA. LUCARIO aprende el formato vivo de la petición dentro de esa pestaña; no guarda ni comparte tokens ni cookies.
- Abre un ticket con campo `SOT:` en Laraigo. Debajo de la cabecera Cierre aparece el estado (actividad `started` preferida) y tipo de trabajo, recuperados del resultado de búsqueda. El botón ↻ reintenta.
- No utiliza tokens, cookies ni identificadores copiados de los HAR de ejemplo.
- Si cierras o recargas TOA debes realizar una nueva búsqueda manual para volver a aprender el formato.
- La búsqueda automática reproduce la estructura capturada de la petición y **depende** de que los tokens y validaciones sigan siendo válidos. No está comprobada contra TOA real; si el servidor cambia el formato o valida cada búsqueda de forma distinta se mostrará un error o una indicación de búsqueda manual.
- El nombre del tipo mostrado se obtiene del prefijo `identifier` antes del código de trabajo (ej. `HFC Instalación`). Los HAR no contienen una tabla fiable que convierta `aworktype` a la denominación completa; no se inventan nombres. Los colores se aproximan por `astatus` y NO representan exactamente el color configurado en la interfaz TOA.
- Solo se transmite a Laraigo el estado y el tipo de actividad; no la dirección, cliente ni los datos de autenticación.
- Para comprobar con seguridad: buscar una SOT en TOA, abrirla en Laraigo, validar texto y ⟳, y probar también una SOT no encontrada.
