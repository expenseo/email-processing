# Servicio de Expenseo

Recibe los avisos del banco, los guarda y extrae cada transacción. Es un solo
Cloudflare Worker con una base de datos D1. **Todavía no está desplegado.**

- **Correo:** cada usuario tiene una dirección privada y reenvía ahí los correos
  del banco desde cualquier proveedor que lo permita.
- **SMS y notificaciones:** una automatización de Atajos los envía a
  `POST /v1/notices` con la clave del dispositivo.

Todo aviso se guarda antes de extraerlo. Si no se reconoce, queda como
`unrecognized` y no se pierde. Una entrega repetida no crea duplicados.

> ⚠️ Los textos de BBVA en `test/fixtures/bbva.ts` son **inventados**. Hay que
> ajustar `src/parsers/bbva.ts`, incluidos los dominios del remitente, con
> avisos reales anonimizados antes de confiar en los resultados.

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
  -d '{"source":"notification","sender":"BBVA","text":"...","receivedAt":"2026-12-28T10:15:20-05:00"}'
```

`source` es `sms` o `notification`. `receivedAt` distingue dos compras iguales de
un mismo aviso enviado dos veces.

## Qué queda para revisión

`needs_review` vale 1 si falta la fecha o si el remitente no está verificado. Un
correo se considera verificado cuando Cloudflare confirma la firma DKIM del
banco. Los SMS y las notificaciones siempre quedan para revisión.

El repositorio es público: no subas avisos reales, direcciones ni claves.
