# OCR local de Windows para Lucario

El botón 🎯 conserva el flujo actual: selecciona la imagen completa del chat. Si el host está instalado, Lucario envía los bytes al OCR integrado de Windows mediante Native Messaging; Windows devuelve el texto y Lucario identifica la serie/CM MAC. La imagen no se sube a un servicio externo ni se guarda.

## Instalación (Chrome o Edge en Windows)

1. Carga Lucario como extensión desempaquetada y copia su ID desde `chrome://extensions` o `edge://extensions`.
2. Abre PowerShell y ejecuta, desde esta carpeta:

   ```powershell
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install-LucarioOcr.ps1 -ExtensionId ID_DE_LUCARIO -Browser Both
   ```

   Para limitar el registro a un navegador, cambia `Both` por `Chrome` o `Edge`.
3. Reinicia el navegador o vuelve a cargar Lucario. En Laraigo, pulsa 🎯 y selecciona la foto completa.

Windows OCR usa los idiomas instalados en el perfil. Si indica que el OCR no está disponible, instala un paquete de idioma con capacidades de OCR desde Configuración de Windows.

## Desinstalar

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Uninstall-LucarioOcr.ps1
```

El host recibe solamente la imagen que el usuario selecciona después de activar 🎯. El puente está limitado al ID de extensión proporcionado durante la instalación. Sin el host registrado, Lucario mantiene su OCR local incluido como respaldo.
