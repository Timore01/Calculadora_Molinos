# Calculadora Molinos

Página de Molinos & Cía. para que un comprador calcule su pedido de fertilizantes. Es un solo archivo, `index.html`, sin instalación.

- **Sin cuenta:** elige producto y cantidad, y ve su lista y el total en soles.
- **Con cuenta:** ve el detalle por producto y genera la imagen del resumen.
- **Vendedor:** quien tiene permiso escribe el precio en dólares en el mismo formulario y pulsa «Guardar precio». También puede cambiar varios a la vez en «Lista de precios».
- **Tipo de cambio:** venta de la SBS. Nadie lo edita en la página. Con el secreto `DECOLETA_TOKEN` se pide por fecha a [Decolecta](https://decolecta.gitbook.io/docs/servicios/integrations-1); sin él, o si falla, se lee del BCRP, que trae el mismo dato uno o dos días hábiles después. La página muestra la fecha del dato y no usa uno de más de 10 días.

## Estado

Usa el proyecto de Firebase `calculadora-molinos`: https://calculadora-molinos.web.app. En la vista previa de Claude o al abrir el archivo suelto, la página funciona en modo de prueba, con cuentas y precios ficticios.

## Ponerla en marcha

1. Crea un proyecto nuevo en Firebase, distinto al de las charlas.
2. Activa Authentication con correo y contraseña, y permite el registro libre: los compradores crean su propia cuenta.
3. Crea la base de Firestore y publica las reglas de `firestore.rules`.
4. Registra una app web y copia su `firebaseConfig` en `FB_REAL`.
5. En «Configuración del proyecto», «Cuentas de servicio», genera una clave privada y guárdala en GitHub como el secreto `FIREBASE_SERVICE_ACCOUNT`. Nunca la subas al repositorio.
6. Crea una cuenta en [Decolecta](https://decolecta.com/profile/), genera un token y guárdalo en GitHub como el secreto `DECOLETA_TOKEN`.
7. Para dar permiso de precios a una persona, crea un documento en la colección `admins` cuyo ID sea su UID de Authentication.

## Automático

- `firebase-hosting.yml`: publica la página con cada cambio en `main`.
- `tipo-de-cambio.yml`: ejecuta `scripts/actualizar-tc.mjs` varias veces al día y guarda el dato en `publico/tc`.
