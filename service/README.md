# Servicio de Expenseo

Recibe los avisos del banco, extrae cada transacción y muestra la app web
instalable. Es un solo Cloudflare Worker con una base de datos D1.

| Carpeta | Contenido |
| --- | --- |
| `src/` | Worker: correo, avisos, API de la app e ingreso |
| `web/` | App (Preact y Vite), que se compila en `dist/` |
| `shared/` | Fechas, formato y cuentas del presupuesto, iguales en ambos lados |
| `migrations/` | Esquema de la base de datos |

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
| Compra No Exitosa | se guarda como `declined` y anula la compra que devuelve, si la hay |
| Pago Rechazado | se guarda como `declined`, sin transacción |

Los formatos salen de correos reales. Los datos de `test/fixtures/bbva.ts` son
inventados. Falta ver un retiro con tarjeta, una notificación de la app y una compra en otra
moneda: hasta entonces quedan como `unrecognized`.

BBVA no dice si la tarjeta es de crédito o débito, así que la compra se guarda
con `instrument = 'card'` y la app pregunta el tipo una vez por tarjeta. Mientras
tanto cuenta como débito.

## Cómo cuenta la app

- El presupuesto es la suma de los límites por categoría.
- Cada usuario empieza con seis categorías y puede agregar, cambiar o quitar las que
  quiera, hasta 20, y ordenarlas. Las demás tablas guardan el nombre, así que cambiarlo actualiza
  también movimientos, reglas, límites y pagos. Al quitar una, todo pasa a otra
  categoría, incluido su límite, y el presupuesto de cada mes queda igual.
- Una compra con crédito cuenta el día de la compra. Pagar la tarjeta no la suma
  otra vez.
- Algunos comercios, como los de viajes, cobran al inicio y otra vez al final, y
  devuelven un cobro. BBVA lo avisa con el mismo correo de una compra fallida. Si en
  las 3 horas anteriores hubo una compra con el mismo comercio, valor y tarjeta, esa
  compra queda como reversada y deja de contar. Si el aviso llega antes que el de la
  compra, no la anula. La persona puede volver a contarla.
- Retiros e ingresos no cuentan como gasto.
- Marcar un pago fijo crea un gasto. Cuando llega el aviso del banco, lo reemplaza.
- Lo que se le presta a alguien no cuenta como gasto. Se marca desde el envío o se anota
  a mano; si se anotó antes de que llegue el aviso del banco, el envío se une al préstamo
  cuando coinciden el valor, el nombre y el día, con uno de diferencia. BBVA no dice quién
  envía el dinero que entra, así que la persona elige qué préstamo paga ese ingreso.
- Lo que se aparta para una meta se descuenta de lo que queda libre.
- Si el banco lleva callado más de lo habitual para esa persona, Inicio lo avisa.

## Ingreso

Solo se entra con invitación y passkey; no hay contraseñas. El enlace sirve una vez
y vence en 24 horas. También sirve para volver a entrar si se pierden los
dispositivos.

```sh
pnpm invite https://app.example.com   # muestra el enlace una sola vez
pnpm wrangler d1 execute expenseo --local --file .invite.sql
```

## Probar en local

```sh
pnpm install
pnpm build
pnpm test
pnpm wrangler d1 migrations apply expenseo --local
pnpm provision mail.example.com   # muestra la dirección y la clave una sola vez
pnpm wrangler d1 execute expenseo --local --file .provision.sql
pnpm dev
```

`pnpm dev` compila la app y la sirve en http://localhost:8787. Las pruebas también
necesitan `dist/`: ejecuta `pnpm build` una vez antes de `pnpm test`. Con
`pnpm dev:web` la app se recarga sola mientras la editas.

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

## Desplegar

```sh
pnpm wrangler d1 migrations apply expenseo --remote
pnpm release --domain app.example.com
```

Pasa siempre `--domain`: el dominio no se guarda aquí porque el repositorio es
público. El despliegue también abre `POST /v1/notices` en ese dominio, protegido
con la clave de cada dispositivo.

Desde una sesión de Claude en la nube usa `pnpm release:inline` con el mismo
`--domain`. Allí falla la subida normal de archivos, así que ese comando los incluye
dentro del Worker.

El recordatorio diario de pagos necesita que la cuenta tenga un subdominio
`workers.dev`. Se crea al abrir por primera vez Workers & Pages en Cloudflare. La app
no lo usa.

Las notificaciones al celular son opcionales. Se activan con un secreto
`VAPID_JWK`, una clave privada P-256 en formato JWK:

```sh
node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(k=>crypto.subtle.exportKey("jwk",k.privateKey)).then(k=>console.log(JSON.stringify(k)))' \
  | pnpm wrangler secret put VAPID_JWK
```

Si la clave cambia, cada persona tiene que activar las notificaciones otra vez.

El repositorio es público: no subas avisos reales, direcciones ni claves.
