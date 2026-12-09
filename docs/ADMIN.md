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

**Reglas importantes**
- Un testimonio solo se publica si está marcado "la persona dio su permiso" (la base de datos lo impone).
- Las cuentas admin salen de la variable `ADMIN_EMAILS`. Quitar un correo de la lista revoca el acceso en la siguiente solicitud.
- Las métricas cuentan registros e inicios de sesión de clientes. No se rastrean visitas anónimas.
- No se guardan contraseñas ni datos de pago. De Google solo se guarda: identificador, correo, nombre y foto.
- No está incluido (a propósito): agenda, reagendado y pagos. Siguen en el plan (`PLAN-DE-ACCION.md`, fases 2, 3 y 5). La base de datos y la autenticación ya están listas para recibirlos.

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
```bash
npm install
npx wrangler d1 create maria-visoso          # copia el database_id en wrangler.jsonc
npm run db:remote                            # aplica migrations/0001_init.sql
```
En `wrangler.jsonc` rellena `GOOGLE_CLIENT_ID` y `ADMIN_EMAILS` (correos de Google de Mari y de quien administre, separados por coma). Luego crea el secreto de sesión:
```bash
openssl rand -base64 48 | npx wrangler secret put SESSION_SECRET
npm run deploy
```

### 3. Probar en local
```bash
cp .dev.vars.example .dev.vars               # rellena los valores; está en .gitignore
npm run db:local
npx wrangler dev --port 8787
npm test                                     # pruebas de token y sesión
```
Para la prueba de API completa (`tests/api.smoke.mjs`), inserta dos usuarios en la base local (uno admin con un correo de `ADMIN_EMAILS` y un cliente), inicia `wrangler dev --port 8799` y ejecuta `SESSION_SECRET=<el de .dev.vars> node tests/api.smoke.mjs`.

## Seguridad en breve
- El token de Google se verifica en el Worker: firma RS256 contra las llaves públicas de Google, emisor, audiencia, vencimiento y correo verificado.
- La sesión es una cookie `HttpOnly`, `Secure`, `SameSite=Lax`, firmada con HMAC y vigente 7 días.
- Las solicitudes que modifican datos exigen que `Origin` sea el propio sitio.
- El panel construye la interfaz con `textContent`, nunca con HTML de la base de datos.
- Pendiente recomendable: aviso de privacidad (se guardan nombre, correo y foto de Google) y una política de conservación de datos.
