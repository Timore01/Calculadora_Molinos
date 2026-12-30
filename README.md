# Calculadora Molinos

Página de Molinos & Cía. para que un comprador calcule su pedido de fertilizantes. Es un solo archivo, `index.html`, sin instalación.

- **Sin cuenta:** elige producto y cantidad, y ve su lista y el total en soles.
- **Con cuenta:** ve el detalle por producto y genera la imagen del resumen.
- **Molinos:** quien tiene permiso ve el botón «Precios» y publica los precios en dólares.
- **Tipo de cambio:** venta SBS que publica el BCRP. Nadie lo edita en la página. El BCRP suele ir uno o dos días hábiles atrás; la página muestra la fecha del dato y no usa uno de más de 10 días.

## Estado

Con `FB_CFG = null` en `index.html`, la página está en modo de prueba: cuentas, precios y tipo de cambio ficticios o fijos.

## Ponerla en marcha

1. Crea un proyecto nuevo en Firebase, distinto al de las charlas.
2. Activa Authentication con correo y contraseña, y permite el registro libre: los compradores crean su propia cuenta.
3. Crea la base de Firestore y publica las reglas de `firestore.rules`.
4. Registra una app web y copia su `firebaseConfig` en `FB_CFG`.
5. En «Configuración del proyecto», «Cuentas de servicio», genera una clave privada y guárdala en GitHub como el secreto `FIREBASE_SERVICE_ACCOUNT`. Nunca la subas al repositorio.
6. Para dar permiso de precios a una persona, crea un documento en la colección `admins` cuyo ID sea su UID de Authentication.

## Automático

- `firebase-hosting.yml`: publica la página con cada cambio en `main`.
- `tipo-de-cambio.yml`: ejecuta `scripts/actualizar-tc.mjs` varias veces al día y guarda el dato en `publico/tc`.
