# Contador diario y Navidad LUCARIO

## Numeración

La numeración es independiente por código de asesor y día, según `America/Lima`. Se reinicia al comenzar un nuevo día; el primer código es 1, con letra A, y luego se alternan A/B.

## Cambio de computadora

En **Códigos**, ajusta manualmente **Códigos usados hoy** y presiona **Guardar**. Si llevas dos códigos usados, escribe `2` para que el próximo sea `3`. El campo permite aumentar y disminuir el contador del día, incluido devolverlo a `0`. No hay botones de exportar/importar.

**Advertencia:** reducir el contador puede reproducir un código que ya se haya enviado o comunicado. El asesor debe comprobar qué números se utilizaron efectivamente. El contador no se sincroniza entre computadoras; no generes códigos simultáneamente en dos PCs sin coordinar la secuencia.

## Tema navideño

Se refuerzan las luces de cabecera, los copos estáticos, los acentos invernales y la decoración de la tarjeta de cierre. Se preservan la identidad azul/cian de LUCARIO y los colores funcionales de los botones. El tema está implementado con CSS estático: no agrega videos, bibliotecas, recursos externos, intervalos ni animaciones continuas.

## Comprobaciones recomendadas

1. Ajustar un contador de 6 a 4, guardar y comprobar que la siguiente vista previa indique el código número 5.
2. Cambiar de día (o simular la fecha con un entorno de pruebas) y comprobar reinicio a 1.
3. Probar Reenvío de señal para confirmar que el generador sigue visible y las plantillas se insertan sin líneas en blanco.
4. Verificar los botones de cierre, envío, copia y temporizador, y comprobar que el tema no oculte controles.
