# Revisión contra OWASP Top 10:2025 (10 dic 2026)

Lista: https://owasp.org/Top10/2025/0x00_2025-Introduction/

El Top 10 es una guía de riesgos, **no una certificación**. Esto es una revisión de código y pruebas hechas por el mismo equipo que lo desarrolló; no sustituye una auditoría externa ni ASVS.

| Categoría | Estado | Qué hay | Qué falta |
|---|---|---|---|
| A01 Control de acceso | Probado | Todo `/api/admin` responde 401/403; origen obligatorio al modificar; link de pago de 192 bits | — |
| A02 Configuración | Corregido | CSP, HSTS, anti-iframe, Permissions-Policy, nosniff | Verificar el botón real de Google con la CSP |
| A03 Cadena de suministro | Mejorado | `npm audit` sin vulnerabilidades, lockfile, GitHub Actions y Dependabot | Fijar acciones por SHA; el script de Google no admite SRI |
| A04 Criptografía | Revisado | Sin contraseñas; sesión HMAC-SHA256; firma de Google y Stripe verificadas; HTTPS | `SESSION_SECRET` aleatorio de 32+ caracteres en Cloudflare |
| A05 Inyección | Corregido | SQL parametrizado, `textContent`, enlaces solo https; correo estricto para `mailto:` | — |
| A06 Diseño inseguro | Mejorado | Monto fijado en el servidor; topes por contacto, por IP y global | Muchas IP aún pueden llenar el tope global (añadir Turnstile si pasa) |
| A07 Autenticación | Corregido | Cerrar sesión revoca todas las cookies de esa cuenta; límite por IP | Verificación en dos pasos en la cuenta de Google de Mari |
| A08 Integridad | Probado | Webhook firmado con tolerancia de 5 min y estados que no retroceden | — |
| A09 Registro y alertas | **Parcial** | Eventos de seguridad en Workers Logs, sin datos personales ni tokens | **No hay alertas**; la retención de registros es corta |
| A10 Condiciones excepcionales | Probado | Errores genéricos, límite de tamaño, JSON inválido da 400 | — |

## Pendiente fuera del código
- Aviso de privacidad (se guardan nombre, contacto y una huella de la IP).
- Activar 2FA en GitHub, Cloudflare, Google y Stripe.
- Proteger la rama `main`: cada push se publica aunque fallen las pruebas.

Pruebas: `npm test` (`tests/seguridad.test.mjs`).
