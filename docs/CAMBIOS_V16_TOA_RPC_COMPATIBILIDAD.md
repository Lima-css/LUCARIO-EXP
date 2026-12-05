# Cambios en LUCARIO V16

- RPC: primero usa el campo etiquetado del texto del técnico; si no existe, obtiene **Teléfono** del panel del contacto abierto (`.jss184`, etiqueta `.jss191`), nunca "Teléfono alternativo" ni el número del canal.
- Simulador: escenarios TOA ficticios para Iniciada, Pendiente, Suspendida, Completada, No realizada, Cancelada, Fuera de TOA, SOT no encontrada, pestaña ausente y autenticación. El estado y la categoría son independientes.
- Compatibilidad: claves privadas para la caché del puente y su nonce, para no compartir almacenamiento con Plantillas. La extensión ajena no se modifica.
- Catálogo: `data/catalogo_equipos_referencia.json` y `data/REFERENCIA_MODELOS_Y_CONVERSION.js.txt` son referencias **inactivas**. No están conectadas a la interfaz ni al manifest. Contienen modelos HFC/FTTH, ONT Huawei/ZTE, decos IPTV/HFC, repetidores, prefijos MAC/OUI y las reglas de cálculo MAC.

## Limitación
La simulación no verifica respuesta real de TOA. Los hooks de red de extensiones distintas siguen pudiendo competir en casos externos; aislar sus claves evita una colisión de almacenamiento comprobada, pero no garantiza compatibilidad absoluta.
