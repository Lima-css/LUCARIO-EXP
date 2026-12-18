# Lucario EXP · Estado para retomar

- Rama: PRUEBAS. Manifest V3.
- Último trabajo: el Historial SAC dentro de Autocompletado se ve igual que el panel Historial SAC.
- Archivos: src/content/content.js (lcSacTableView, lcInitInlineSac) y src/content/styles.css.
- Decisión: la tabla de SAC usa table-layout fixed. Su contenedor debe ser un bloque normal; con width max-content la tabla se estira a 1.000.000 px y parece vacía.
- Luces de estado: assets/status-light-red16.png y status-light-green16.png a 12 px. assets/status-light-green-glow.png quedó sin uso.
- Botones HFC EMTA y FTTH ONT: mismo alto (30 px) que + Deco y + Repetidor.
- Plantilla / motivo: "Registro de equipo" ya no aparece en el desplegable; la detección automática sigue vigente.
- Widget: solo esquinas inferiores; el panel SAC abre en el lado opuesto; siempre en modo autocompletado.
- Verificado: node --check en content.js y prueba en Edge headless con la tabla real (1585 px, columnas iguales al panel). Los estilos de SAC eran aproximados.
- Pendiente: confirmar la vista con SAC abierto.
- Pendiente aparte: borrar las tareas de prueba Lucario-WakeTest-* (requiere administrador).
- Commit y push solo cuando se solicite.
