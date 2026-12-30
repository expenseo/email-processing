# Servicio de Expenseo

Recibe los avisos del banco, los guarda y extrae cada transacción. Es un solo
Cloudflare Worker con una base de datos D1. La versión de prueba está desplegada y
por ahora solo recibe correos: `POST /v1/notices` funciona únicamente en local.

- **Correo:** cada usuario tiene una dirección privada y reenvía ahí los correos
  del banco desde cualquier proveedor que lo permita.
- **SMS y notificaciones:** una automatización de Atajos los envía a
  `POST /v1/notices` con la clave del dispositivo.

Todo aviso se guarda antes de extraerlo. Si no se reconoce, queda como
`unrecognized` y no se pierde. Una entrega repetida no crea duplicados.

## Qué lee de BBVA

| Asunto del correo | Resultado |
| --- | --- |
| Compra Exitosa | compra con tarjeta |
| BBVA Net - Pagos PSE | pago desde la cuenta |
| Tu envío con llave fue exitoso | transferencia enviada |
| Recibiste una transferencia | ingreso |
| BBVA Retiro en Cajero Automatico sin Tarjeta | retiro desde la cuenta |
| Compra No Exitosa, Pago Rechazado | se guarda como `declined`, sin transacción |

Los formatos salen de correos reales. Los datos de `test/fixtures/bbva.ts` son
inventados. Falta ver un retiro con tarjeta, una notificación de la app y una compra en otra
moneda: hasta entonces quedan como `unrecognized`.

BBVA no dice si la tarjeta es de crédito o débito, así que la compra se guarda
con `instrument = 'card'`. La app tendrá que preguntar el tipo de cada tarjeta.

## Probar en local

```sh
pnpm install
pnpm test
pnpm wrangler d1 migrations apply expenseo --local
pnpm provision mail.example.com   # muestra la dirección y la clave una sola vez
pnpm wrangler d1 execute expenseo --local --file .provision.sql
pnpm dev
```

Enviar una notificación de prueba:

```sh
curl -X POST http://localhost:8787/v1/notices \
  -H "Authorization: Bearer $DEVICE_KEY" \
  -d '{"source":"notification","sender":"BBVA","text":"Compra Exitosa\nTarjeta terminada en: *1234 Fecha de la operación: 2026-12-28 Establecimiento: Tienda ejemplo Valor: $45,900.00 Hora: 10:15","receivedAt":"2026-12-28T10:15:20-05:00"}'
```

`source` es `sms` o `notification`. `receivedAt` distingue dos compras iguales de
un mismo aviso enviado dos veces.

## Qué queda para revisión

`needs_review` vale 1 si falta la fecha o si el remitente no está verificado. Un
correo se considera verificado cuando Cloudflare confirma la firma DKIM del
banco. Los SMS y las notificaciones siempre quedan para revisión.

El repositorio es público: no subas avisos reales, direcciones ni claves.
