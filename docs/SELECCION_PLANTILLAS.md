# Selección automática de plantillas

La selección utiliza el campo `Submotivo:` como categoría del ticket y el campo `Servicio:` para determinar su operación cuando corresponde. No se debe interpretar «Cambio de plan», «Cambio de equipo», «Traslado» ni «Mesh» como submotivos autónomos que activen una plantilla.

| Submotivo | Servicio | Plantilla |
| --- | --- | --- |
| Activaciones | FTTH/HFC - Activación u otro servicio sin operación específica | Activación |
| Activaciones | FTTH/HFC - Cambio de equipo | Cambio de equipo |
| Activaciones | FTTH/HFC - Cambio de plan | Cambio de plan |
| Activaciones | FTTH/HFC - Traslado externo | Traslado externo |
| Activaciones | FTTH/HFC - Traslado interno | Traslado interno |
| Activaciones | FTTH - Accesorio adicional | Activación Mesh |
| Activaciones | FTTH - Entrega Mesh | Activación Mesh |
| Activaciones | FTTH - Baja de accesorio | Desactivación Mesh |
| Registro de Mesh | FTTH - Entrega Mesh | Activación Mesh |
| Registro de Mesh | FTTH - Baja de accesorio | Desactivación Mesh |
| Reenvío de señal | Cualquier servicio | Reenvío |
| Consulta de cintillos | FTTH | Cintillos FTTH |
| Consulta de cintillos | HFC | Cintillos HFC |
| Generación de Mantto | Cualquier servicio | Generación de Mantto |
| Derivación a PEXT | FTTH | Selector de PEXT FTTH |
| Derivación a PEXT | HFC | Selector de PEXT HFC |

Los submotivos no reconocidos no generan una plantilla automáticamente. Los submotivos `Registro de Mesh` sin una operación Mesh reconocida en `Servicio:` tampoco generan una plantilla por defecto.

Para cintillos y PEXT se sigue aplicando la detección de tecnología (FTTH/HFC) existente, incluida su búsqueda de respaldo en el texto del ticket.
