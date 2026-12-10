# Panel de administración e inicio de sesión con Google

## Qué incluye

| Ruta | Para quién | Qué hace |
|---|---|---|
| `/cuenta/` | Clientes | Inicio de sesión con Google. La persona queda **en revisión** hasta que Mari la aprueba o rechaza. |
| `/admin/` | Administración | Resumen y métricas, clientes (aprobar, rechazar, eliminar), próximas fechas, testimonios, vales de regalo y ajustes del sitio. |
| `/blog/` | Público | Lista de artículos y lectura de cada uno (`/blog/?id=…`), publicados desde el panel. |
| `/api/*` | Sitio | Worker con base de datos D1. La landing lee fechas, testimonios, WhatsApp y enlace del libro desde `/api/public/config`; `public/data/config.js` queda como respaldo. |

**Secciones editables desde el panel (pedido de Mari, 9 dic 2026)**
- Menú: Sobre mí, Recursos Gratuitos, Blog, Libro, Agendar. "Mi cuenta" pasó al pie de página.
- **Sobre mí:** el texto se edita en *Ajustes*. El de por defecto es provisional y solo usa datos que Mari dio en el chat; hay que pedirle su biografía y una foto.
- **Recursos Gratuitos:** tarjetas con título, descripción y enlace https (PDF, video, carpeta). Sin recursos publicados se muestra un aviso con enlace a WhatsApp.
- **Blog:** artículos en texto plano (párrafos separados por una línea en blanco). Sin artículos publicados se muestra un aviso.
- Lo publicado puede tardar hasta 30 segundos en verse en el sitio (caché breve).

**Servicios y solicitudes**
- *Servicios*: cada uno es una checklist (tipo de reunión, modalidad, horario, extras o los grupos que quieras). Puede ser **personalizable** o **paquete fijo**. Se puede pegar completa, ver la vista previa y duplicar.
- Formato: `# Grupo (uno|varios, obligatorio)`, `- opción`, `* opción marcada`, `+150` suma pesos, `+100%` suma ese porcentaje del costo base.
- Sin costo base el servicio sale "a cotizar". Si el precio depende de combinar dos opciones (por ejemplo, presencial cuesta distinto en 1 a 1 que en equipo), crea un servicio para cada caso.
- *Solicitudes*: lo que envían desde `/servicios/` (no requiere cuenta; máximo 3 por contacto por hora). No aparta horario ni cobra por sí sola.

**Reglas importantes**
- Un testimonio solo se publica si está marcado "la persona dio su permiso" (la base de datos lo impone).
- Las cuentas admin salen de la variable `ADMIN_EMAILS`. Quitar un correo de la lista revoca el acceso en la siguiente solicitud.
- Las métricas cuentan registros e inicios de sesión de clientes. No se rastrean visitas anónimas.
- No se guardan contraseñas ni datos de tarjeta (los procesa Stripe). De Google solo se guarda: identificador, correo, nombre y foto.
- No está incluido (a propósito): agenda y reagendado. Siguen en el plan (`PLAN-DE-ACCION.md`).

## Puesta en marcha

### 1. Crear el Client ID de Google
1. Entra a [Google Cloud Console](https://console.cloud.google.com/) y crea un proyecto (por ejemplo, "María Visoso").
2. **APIs y servicios → Pantalla de consentimiento de OAuth**: tipo *Externo*, nombre de la app "María C. Visoso", correo de soporte, y los alcances por defecto (`email`, `profile`, `openid`). Publica la app (estado *En producción*) para que cualquier persona pueda entrar; en modo *Prueba* solo entran los correos que agregues.
3. **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**.
4. En **Orígenes de JavaScript autorizados** agrega cada dirección desde donde se mostrará el botón:
   - `https://maria-visoso.<tu-subdominio>.workers.dev`
   - el dominio propio cuando exista (por ejemplo `https://mariavisoso.com`)
   - `http://localhost:8787` para pruebas locales
5. No hace falta URI de redireccionamiento ni *client secret*: se usa el botón de Google Identity Services y el Worker verifica el token.
6. Copia el **Client ID** (termina en `.apps.googleusercontent.com`).

### 2. Base de datos y configuración
La base D1 `maria-visoso` ya existe y tiene aplicadas las migraciones 0001 a 0004. Falta:
1. `GOOGLE_CLIENT_ID` en `wrangler.jsonc`.
2. En Cloudflare, en el Worker, *Settings → Variables and Secrets*, dos secretos: `SESSION_SECRET` (32 caracteres o más) y `ADMIN_EMAILS` (correos separados por coma).

Cuando haya una migración nueva, ejecuta `npm run db:remote` antes de desplegar.

### 3. Probar en local
```bash
cp .dev.vars.example .dev.vars               # rellena los valores; está en .gitignore
npm run db:local
npx wrangler dev --port 8787
npm test                                     # pruebas de token y sesión
```
Para la prueba de API completa (`tests/api.smoke.mjs`), inserta dos usuarios en la base local (uno admin con un correo de `ADMIN_EMAILS` y un cliente), inicia `wrangler dev --port 8799` y ejecuta `SESSION_SECRET=<el de .dev.vars> node tests/api.smoke.mjs`.

## Cobros con Stripe

**Cómo funciona**
1. La persona envía su solicitud en `/servicios/`.
2. Mari la revisa en *Solicitudes*, escribe el monto y pulsa **Cobrar**.
3. Envía el link (botones *Copiar link*, *WhatsApp* o *Correo*). Quien entró con Google también lo ve en `/cuenta/`.
4. La persona paga en Stripe Checkout. El estado cambia a *pagado* solo cuando Stripe lo confirma.

**Conectar Stripe** (la cuenta debe ser de Mari: el dinero llega al titular)
1. En el panel de Stripe, en *modo de prueba*, copia la llave secreta (`sk_test_…`).
2. *Developers → Webhooks → Add endpoint*: URL `https://<tu-sitio>/api/stripe/webhook`, con los eventos `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` y `charge.refunded`. Copia el *signing secret* (`whsec_…`).
3. En Cloudflare, *Settings → Variables and Secrets*, crea los secretos `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET`. No los escribas en el repositorio ni los mandes por chat.
4. En el panel del sitio, *Ajustes*, enciende **Pagos en línea activos**.
5. Prueba con la tarjeta `4242 4242 4242 4242` (fecha futura, CVC cualquiera). Después repite los pasos 1 a 3 con las llaves reales.

Los meses sin intereses se activan en el panel de Stripe (solo cuentas de México y tarjetas de crédito mexicanas): https://docs.stripe.com/payments/meses-sin-intereses/accept-a-payment

Los reembolsos se hacen en el panel de Stripe; el sitio actualiza el estado con el webhook.

## Seguridad en breve
- El token de Google se verifica en el Worker: firma RS256 contra las llaves públicas de Google, emisor, audiencia, vencimiento y correo verificado.
- La sesión es una cookie `HttpOnly`, `Secure`, `SameSite=Lax`, firmada con HMAC y vigente 7 días.
- Las solicitudes que modifican datos exigen que `Origin` sea el propio sitio.
- El panel construye la interfaz con `textContent`, nunca con HTML de la base de datos.
- Pendiente recomendable: aviso de privacidad (se guardan nombre, correo y foto de Google) y una política de conservación de datos.
