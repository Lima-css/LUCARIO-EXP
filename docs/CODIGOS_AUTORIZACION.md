# Códigos de autorización — Reenvío de señal

## Funcionamiento

El botón **Código de autorización** aparece en **Cierre** únicamente cuando el formato del ticket contiene `Submotivo: Reenvío de señal` (sin depender del campo `Servicio`).

En la franja **Cod. asesor** puedes configurar el identificador de asesor. El valor inicial es `E758940`.

Al pulsar el botón, rellena **SN/MAC a retirar**, **SN/MAC a instalar** y el **Motivo** de la lista, o selecciona **Otro** para introducir el motivo manualmente. Al confirmar **Generar plantilla**, se genera el siguiente consecutivo y se inserta la plantilla en el **editor existente de Cierre**; después puedes usar los botones existentes **Copiar plantilla** o **Enviar plantilla**.

## Formato de plantilla (sin líneas vacías)

```text
MESA MULTISKILL HITSS - CODIGO AUTORIZACION
SE AUTORIZA CÓDIGO: 1E75894026112026A
SN/MAC A RETIRAR:
ABC123456
SN/MAC A INSTALAR:
XYZ987654
MOTIVO: EQUIPO NO REGISTRA
REALIZADO POR: EDUARDO LIMA
```

El código tiene la forma `[CONSECUTIVO][COD_ASESOR][DDMMAAAA][LETRA]`, donde la fecha se obtiene de la zona horaria `America/Lima`. Los números impares llevan `A` y los pares `B`. El contador no se reinicia al cambiar el día.

## Secuencia, cancelación y anulación

- **Cancelar** el formulario no consume números ni cambia el editor.
- **Generar plantilla** confirma y guarda el siguiente consecutivo de manera local; no significa que el sistema corporativo haya autorizado el código.
- **Anular último código del ticket** marca el código como anulado y, si está en el editor sin cambios, retira esa plantilla; **no reutiliza el número**, evitando duplicados con códigos ya comunicados.
- El contador se guarda en el almacenamiento local del sitio (navegador y perfil). No se garantiza una secuencia única entre equipos, perfiles o navegadores y no hay coordinación central. No borres los datos del sitio si necesitas conservar el contador.
- El código de autorización mostrado se calcula según el patrón solicitado; la validez real depende del procedimiento y permisos de tu organización.

## Pruebas sugeridas

1. Ticket con `Submotivo: Activaciones`: el botón debe estar oculto.
2. Ticket con `Submotivo: Reenvío de señal`: el botón debe aparecer.
3. Abrir y cancelar formulario: el consecutivo debe seguir igual.
4. Completar campos y generar: el editor debe contener exactamente ocho líneas, sin líneas en blanco.
5. Generar dos códigos confirmados: consecutivos y letras alternados.
6. Anular un código: no puede reutilizarse el número.
7. Recargar la página: el consecutivo debe continuar.
8. Verificar envío y copia por los controles ya existentes.

## Confirmación de anulación

La acción **Anular último código del ticket** abre una confirmación dentro del panel de LUCARIO, con botones **Cancelar** y **Anular código**. No utiliza el cuadro de confirmación nativo del navegador. La secuencia confirmada no se reduce y los códigos anulados no se reutilizan.


## Anulación y reutilización del último consecutivo

- Si se anula el último código generado (por ejemplo, 4) y no existe un código posterior, el siguiente vuelve a ser 4.
- Si ya existe un código 5, anular el 4 no rebobina la numeración, ya que podría duplicar códigos utilizados.
- No anules para reutilizar códigos que ya fueron comunicados o enviados a otros sistemas; la extensión no puede verificar su uso externo.
- El contador sigue siendo local al navegador, no una secuencia centralizada entre dispositivos.
