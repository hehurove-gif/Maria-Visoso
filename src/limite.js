// Límite por IP en las rutas que escriben o llaman a terceros (binding de Cloudflare, aproximado).
import { HttpError } from './http.js';

const LIMITADAS = [/^\/api\/auth\//, /^\/api\/public\/solicitudes$/, /^\/api\/public\/pago\//];

export const ipDe = (request) => request.headers.get('CF-Connecting-IP');

export async function limitar(request, env, pathname) {
  const ip = ipDe(request);
  const grupo = LIMITADAS.findIndex((r) => r.test(pathname));
  if (grupo < 0 || !ip || !env.LIMITE) return;
  const { success } = await env.LIMITE.limit({ key: `${ip}:${grupo}` });
  if (!success) throw new HttpError(429, 'Demasiados intentos. Espera un minuto.');
}

export async function huella(env, ip) {
  const datos = new TextEncoder().encode(`${env.SESSION_SECRET || ''}:${ip}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', datos));
  return Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
