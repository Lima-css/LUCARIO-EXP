<div align="center">
  <img src="assets/lucario_icono.png" alt="LUCARIO-EXP" width="112">
  <h1>🐺 LUCARIO-EXP</h1>
  <p><strong>Asistente de gestión de tickets para Laraigo</strong></p>
  <p>Extensión para Edge y Chrome · Manifest V3 · Interfaz en español</p>
  <p>
    <img src="https://img.shields.io/badge/Edge%20%7C%20Chrome-Manifest%20V3-2563eb?logo=microsoftedge&logoColor=white" alt="Edge y Chrome, Manifest V3">
    <img src="https://img.shields.io/badge/licencia-propietaria-7c3aed" alt="Licencia propietaria">
  </p>
</div>

---

## ✨ Funciones principales

| Área | Qué incluye |
| --- | --- |
| 🎫 **Tickets** | Panel de atención, plantillas operativas, respuestas, seguimiento y cierre con confirmación. |
| 🏷️ **Equipos** | Escaneo de una imagen seleccionada en el chat para extraer serie, MAC y modelo. |
| 🔎 **Historial SAC** | Consulta una serie de ONT usando una sesión SAC abierta en otra pestaña del mismo perfil. |
| 🛰️ **TOA** | Consulta información de instalación mediante una pestaña TOA abierta. |
| 🔔 **Avisos** | Notificaciones de tickets y cierres. |
| 🎛️ **Control** | Activa o pausa LUCARIO por pestaña desde el botón de la extensión. |
| 🧪 **Simulador** | Entorno local para practicar flujos sin enviar ni cerrar tickets reales. |

## 🚀 Instalación

1. Descarga o clona el repositorio y conserva su estructura de carpetas.
2. Abre `edge://extensions` o `chrome://extensions`.
3. Activa **Modo de desarrollador** y selecciona **Cargar descomprimida**.
4. Elige la carpeta raíz del proyecto: debe contener `manifest.json`.
5. Abre Laraigo y completa el perfil de asesor cuando LUCARIO lo solicite.

Si ya tienes otra versión de LUCARIO instalada, desactívala para evitar que dos extensiones atiendan el mismo ticket.

## 📷 Escaneo de equipos

1. Pulsa **🎯 Escanear** en el campo del equipo.
2. Haz clic en la imagen del chat que contiene la etiqueta; **Esc** cancela la selección.
3. Revisa el valor y el modelo detectados antes de continuar.

En la extensión instalada, la imagen seleccionada se envía a `api.ocr.space` para el reconocimiento. Si el servicio no responde, LUCARIO usa Tesseract local como respaldo. No se leen códigos de barras.

> **Privacidad de OCR:** las imágenes escaneadas con la extensión instalada salen del navegador cuando se usa OCR.Space. La clave está integrada en el paquete de la extensión; no es un secreto protegido y puede recuperarse de los archivos de la extensión.

## 🧪 Simulador

El simulador corre localmente y usa casos de ejemplo. Su OCR trabaja localmente con Tesseract; no envía las fotos del simulador a OCR.Space.

Desde la raíz del repositorio, inicia un servidor local:

```bash
# Windows
py -m http.server 8765 --bind 127.0.0.1

# Linux o macOS
python3 -m http.server 8765 --bind 127.0.0.1
```

Abre <http://127.0.0.1:8765/simulador/simulador.html>. Las muestras de equipos están en [`simulador/samples/`](simulador/samples). El simulador no debe usarse para enviar ni cerrar tickets reales.

## 🔐 Privacidad y permisos

- El perfil del asesor y preferencias de Laraigo se guardan en el almacenamiento local del sitio o de la extensión.
- El OCR de la extensión instalada envía a OCR.Space la imagen elegida y la clave integrada en LUCARIO. Si falla la conexión, se intenta el motor local.
- Las consultas SAC y TOA usan sesiones abiertas en el navegador. No pegues enlaces de sesión ni incluyas datos de clientes en capturas o muestras.
- Revisa [`manifest.json`](manifest.json) para ver los permisos y dominios que solicita la extensión.
- La carpeta `simulador/fixtures/` contiene una página guardada usada para pruebas. Su licencia de redistribución no está confirmada; mantenla para pruebas internas.

## 🗂️ Estructura del proyecto

```text
.
├── assets/                  Imágenes e iconos de LUCARIO
├── data/                    Catálogo de equipos
├── docs/                    Guías y referencias
├── licenses/third-party/    Licencias y avisos de componentes externos
├── ocr/
│   ├── engine.html          Página OCR fuera de pantalla
│   ├── engine.js            Flujo OCR y extracción
│   ├── models/              Modelos de idioma
│   └── vendor/tesseract/    Tesseract.js, worker y core WASM
├── simulador/
│   ├── fixtures/            Página guardada para el simulador
│   └── samples/             Fotos de ejemplo
├── src/
│   ├── background/          Service worker
│   ├── bridges/             Integración con Laraigo, SAC y OCR
│   ├── content/             Panel e interfaz de Laraigo
│   ├── popup/               Ventana de control
│   └── toa/                 Integración de TOA
├── LICENSE                 Licencia del código original de LUCARIO
├── THIRD_PARTY_NOTICES.md  Resumen de avisos externos
└── manifest.json           Punto de entrada de la extensión
```

## ⚖️ Licencia y créditos

El código original de LUCARIO-EXP está bajo la licencia propietaria de [`LICENSE`](LICENSE). Esta licencia no cubre software ni materiales de terceros. Sus avisos se conservan en [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), en [`licenses/third-party/`](licenses/third-party/) o junto al archivo correspondiente.

El motor incluye Tesseract.js, Tesseract core y modelos `tessdata_fast` bajo avisos Apache-2.0. El paquete de Tesseract.js también incluye un aviso MIT para `regenerator-runtime`. La licencia de LUCARIO no reemplaza ni modifica esos términos.

## 🧭 Documentación

- [Guía de pruebas](docs/PRUEBAS.md)
- [Referencia de modelos y conversiones](docs/reference/equipment-models-and-conversions.js.txt)
- [Convención de mensajes de commit](docs/COMMIT_CONVENTION.md)
- [Avisos de terceros](THIRD_PARTY_NOTICES.md)
