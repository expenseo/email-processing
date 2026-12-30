export interface Sample {
  subject: string;
  body: string;
}

// The layout matches real BBVA emails. Every name, amount, date and number is invented.
const FOOTER =
  "Gracias por utilizar nuestros Canales Transaccionales. Como medida adicional de seguridad te recordamos la importancia de cambiar periódicamente tus claves de accesos a todos nuestros canales.";

export const purchase: Sample = {
  subject: "Compra Exitosa",
  body: `Hola,
Ana
Ref:10000001
En BBVA nos transformamos para poner en tus manos todas las oportunidades del mundo. A continuación encuentras el comprobante de la transacción que realizaste.
Detalles de la operación:
Tarjeta terminada en: *1234
Fecha de la operación: 2026-12-28
Establecimiento: Tienda ejemplo*sr uno
Valor: $45,900.00
Hora: 22:15
${FOOTER}`,
};

export const declinedPurchase: Sample = {
  subject: "Compra No Exitosa",
  body: `Hola,
Ana
Ref:10000001
Tu compra en Tienda ejemplo no fue exitosa y no se te debitó dinero. Intenta realizar la compra nuevamente más tarde.
Detalles de la operación:
Tarjeta terminada en: *1234
Fecha de la operación: 2026-12-28
Valor: $3,500.00
Hora: 12:05
${FOOTER}`,
};

export const declinedPayment: Sample = {
  subject: "Pago Rechazado",
  body: `Hola,
Ana
Ref:10000001
Tu pago en Viajes ejemplo*dl fue rechazado. Revisa tu saldo en BBVA móvil o usa otro medio de pago.
Detalles de la operación:
Tarjeta terminada en: *1234
Fecha de la operación: 2026-11-09
Valor: $ 9,500.00
Hora: 15:02
${FOOTER}`,
};

export const sent: Sample = {
  subject: "Tu envío con llave fue exitoso",
  body: `BBVA Logo
El envío se completó correctamente
Ana , tu envío a través de Bre-B fue exitoso. La llave *****0000 recibió el valor que le enviaste.
Detalles de la operación
Fecha y hora
2026/12/27 13:40
Valor enviado
$ 1.234.000,00
Persona que recibe
PERSONA EJEMPLO
Entidad que recibe
Banco ejemplo
Tipo de llave
Documento de identidad
Cuenta origen
*****5678
Código de operación
00000000000000000EJEMPLO`,
};

export const received: Sample = {
  subject: "Recibiste una transferencia",
  body: `BBVA
Recibiste una transferencia
Te enviaron una transferencia desde BANCO EJEMPLO. La verás reflejada en tu Cuenta de ahorro terminada en *5678.
Detalles de la transferencia
Valor
$ 2.345.678,00
Desde donde se envía
BANCO EJEMPLO
Donde lo recibiste
Cuenta de ahorro *5678
Fecha y hora
28/12/2026 10:13 a.m.
Referencia
000000000000001`,
};

export const pse: Sample = {
  subject: "BBVA Net - Pagos PSE",
  body: `Ref: 10000001
Hola
Estamos contigo en cada paso, por eso te informamos el resumen de tu transacción.
Tipo de transacción:
Pago PSE
Cuenta terminada en:
*5678
Fecha de la operación:
2026-12-05
Establecimiento:
SERVICIOS EJEMPLO
Valor:
$75,000.00
Hora:
12:30
Recuerda que:
Nunca te contactaremos solicitando tus claves o códigos de activación.`,
};

export const withdrawal: Sample = {
  subject: "BBVA Retiro en Cajero Automatico sin Tarjeta",
  body: `Ref: 10000001
Estimado (a) Cliente:
Te informamos que el día 2026-12-29 a las 18:05, realizaste un retiro sin tarjeta de la cuenta terminada en 78 por un valor de $200,000.00, a través de nuestro servicio de Cajeros Automáticos.
Gracias por utilizar nuestros Canales Transaccionales, y como medida adicional de seguridad te recordamos la importancia de cambiar periódicamente tus claves de acceso a todos nuestros canales.`,
};

export const marketing: Sample = {
  subject: "Conoce nuestra nueva tarjeta",
  body: "BBVA: pide tu tarjeta con cupo desde $1,000,000.00. Aplican condiciones.",
};
