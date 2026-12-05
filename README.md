<div align="center">
  <img src="icon128.png" alt="Icono de LUCARIO EXP" width="88">

  <h1>LUCARIO EXP</h1>
  <p><strong>Asistente de atención de tickets para Laraigo</strong></p>
  <p>📦 Versión <strong>2.5.9</strong> · 🌐 Chrome y Edge · 🧩 Manifest V3</p>
  <p><a href="#instalación">Instalación</a> · <a href="#flujo-de-uso">Flujo de uso</a> · <a href="#laboratorio-de-pruebas">Simulador</a></p>
</div>

---

## 🎫 Funciones

LUCARIO EXP reúne en un solo panel el contexto de la conversación, las respuestas y plantillas, el seguimiento y el cierre de tickets.

| Función | Comportamiento |
| --- | --- |
| Identificación de tickets | Obtiene la conversación seleccionada y contextualiza la información del ticket. |
| Respuesta operativa | Construye respuestas según el contexto y ofrece mecanismos de envío desde la plataforma. |
| Control de duplicados | Incluye verificaciones para reducir envíos repetidos en una conversación. |
| Gestión de plantillas | Permite editar, guardar, restaurar, copiar y enviar plantillas. |
| Seguimiento | Detecta mensajes y cambios relevantes durante la atención. |
| Consulta adicional | Envía el aviso de consulta adicional y registra un plazo de tres minutos. |
| Cierre clasificado | Permite seleccionar **Completado** o **Irrelevante** como resultado de atención. |
| Cierre manual | Solicita confirmación antes de ejecutar **Cerrar ya**. |
| Cancelación | Permite cancelar el cierre automático del ticket correspondiente. |
| Notificaciones | Utiliza notificaciones del navegador en los flujos previstos por la extensión. |
| Simulador | Proporciona un entorno local para revisar interacciones sin utilizar tickets reales. |

## 🧭 Flujo de uso

1. Abrir Laraigo e ingresar tu nombre y código de asesor si es la primera vez. El perfil se guarda en el navegador y habilita el panel.
2. Seleccionar un ticket.
3. Revisar los datos detectados y los mensajes de la conversación.
4. Utilizar las respuestas operativas o las plantillas, según corresponda.
5. Seleccionar el resultado de cierre y completar la información necesaria.
6. Enviar, si corresponde, la consulta adicional e iniciar la espera de tres minutos.
7. Permitir que se cumplan las condiciones de cierre o utilizar **Cerrar ya** con confirmación.

## 📦 Instalación

1. Descarga el proyecto con **Code → Download ZIP** y extrae el archivo.
2. Abrir `chrome://extensions` o `edge://extensions`.
3. Activar **Modo de desarrollador**.
4. Seleccionar **Cargar descomprimida** y elegir la carpeta que contiene `manifest.json`.
5. Abrir Laraigo con una sesión autorizada.

## 🗂️ Archivos principales

- `manifest.json`: permisos, registro de scripts y configuración de la extensión.
- `content.js`: obtención de contexto del ticket, operaciones de respuesta, plantillas, seguimiento y cierre.
- `page-bridge.js`: canal de interacción con el contexto de la página.
- `background.js`: tareas del navegador y comunicaciones en segundo plano.
- `popup.html`, `popup.js`, `popup.css`: activación y administración desde la barra del navegador.
- `styles.css`: reglas de presentación de los controles.
- `simulador.html`, `simulador.js`: pruebas locales de funcionamiento.
- `docs/ARQUITECTURA.md`: componentes y secuencia operacional.
- `docs/PRUEBAS.md`: lista de pruebas funcionales.
- `docs/SELECCION_PLANTILLAS.md`: reglas de clasificación por Submotivo y Servicio.
- `docs/CAMBIOS.md`: registro de cambios de mantenimiento.

## 🛡️ Consideraciones operativas

La extensión puede emitir mensajes y cerrar tickets. Utilizar únicamente con autorización y verificar el ticket seleccionado antes de confirmar acciones. No incluir datos de clientes ni credenciales en paquetes compartidos.

**Estado de validación:** el propietario informa que ya probó las funciones de operación. En la preparación de este paquete se comprobó la sintaxis de los scripts, sin repetir pruebas reales contra Laraigo.

## 🧪 Laboratorio de pruebas

Abre `simulador.html` y utiliza el panel **PRUEBAS LUCARIO**. Consulta la [guía del simulador](docs/SIMULADOR.md) para el catálogo de pruebas y las limitaciones.

## 🔑 Código de autorización

Para tickets con `Submotivo: Reenvío de señal`, el panel Cierre incorpora un formulario de código y SN/MAC que prepara la plantilla en el editor existente. Consulta [`docs/CODIGOS_AUTORIZACION.md`](docs/CODIGOS_AUTORIZACION.md) para reglas y pruebas.

### Contador diario y cambio de computadora

El generador de autorización reinicia el consecutivo cada día según la hora de Perú. Para continuar en otra computadora sin perder la secuencia, utiliza **Códigos → Códigos usados hoy** y ajusta el contador al total ya emitido. Consulta la [guía del contador diario](docs/CONTADOR_Y_NAVIDAD.md) para la guía y las limitaciones.
