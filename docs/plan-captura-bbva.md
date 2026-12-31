# Plan: prueba de captura con BBVA

**Objetivo:** que 20 avisos reales de BBVA queden guardados con el monto y el
comercio correctos.

## En este cambio

- [x] Base de datos con usuarios, direcciones, claves, avisos y transacciones.
- [x] Recepción de correos reenviados, SMS y notificaciones.
- [x] Extracción de compras, pagos PSE y transferencias enviadas y recibidas, según
  correos reales de BBVA.
- [x] Compras y pagos rechazados guardados sin contarlos como gasto.
- [x] Tarjeta separada de cuenta (`instrument`).
- [x] Pruebas automáticas en GitHub Actions.

## Después, para completar la prueba

- [x] Agregar el retiro sin tarjeta.
- [ ] Agregar el retiro con tarjeta y las notificaciones de la app cuando haya ejemplos.
- [x] Preguntar en la app si cada tarjeta es de crédito o débito, porque el correo no lo dice.
- [x] Confirmar que se reconoce la firma de `bbvanet.com.co`.
- [x] Preparar el dominio de correo y la base de datos en Cloudflare.
- [x] Desplegar, con aprobación de Antonio. Por ahora solo recibe correos.
- [x] Configurar el reenvío.
- [ ] Activar la entrada de notificaciones, que se abre al desplegar la app con su dominio, y
  la automatización del iPhone.
- [ ] Medir el tiempo de CPU con correos reales: el plan gratuito da 10 ms.
- [ ] Comparar 20 avisos con los movimientos del banco.

## Fuera de esta prueba

IA para formatos desconocidos, unión de un
mismo gasto recibido por dos fuentes, otros bancos y borrado automático de
avisos antiguos. Si activas correo y notificaciones a la vez, cada gasto
aparecerá dos veces hasta que exista esa unión.
