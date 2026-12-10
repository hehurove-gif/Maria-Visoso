// Llamadas mínimas a Stripe (sin SDK) y verificación de la firma del webhook.
import { HttpError } from './http.js';

const enc = new TextEncoder();
const API = 'https://api.stripe.com/v1';

// { a: { b: 1 }, c: [x] }  →  a[b]=1&c[0]=…
export function formulario(obj, prefijo, out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const clave = prefijo ? `${prefijo}[${k}]` : k;
    if (typeof v === 'object') formulario(v, clave, out);
    else out.append(clave, String(v));
  }
  return out;
}

export async function stripe(env, ruta, { datos, idempotencia } = {}) {
  const headers = { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` };
  if (idempotencia) headers['Idempotency-Key'] = idempotencia;
  let body;
  if (datos) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = formulario(datos).toString();
  }
  // El detalle queda en los registros del Worker; a la persona solo se le dice qué hacer.
  const fallo = (detalle, estado) => {
    console.error('Stripe:', ruta, estado || '', detalle);
    return Object.assign(new HttpError(502, 'No pudimos conectar con el sistema de pagos. Intenta de nuevo en unos minutos.'), { stripeStatus: estado });
  };
  let r;
  try {
    r = await fetch(API + ruta, { method: datos ? 'POST' : 'GET', headers, body });
  } catch (e) {
    throw fallo(e.message);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fallo(j.error?.message, r.status);
  return j;
}

const hex = (s) => Uint8Array.from(s.match(/.{2}/g), (x) => parseInt(x, 16));

/** Verifica la cabecera Stripe-Signature sobre el cuerpo sin modificar. */
export async function firmaValida(cuerpo, cabecera, secreto, ahora = Date.now()) {
  const partes = String(cabecera || '').split(',').map((p) => p.split('='));
  const t = partes.find(([k]) => k === 't')?.[1];
  if (!t || !/^\d+$/.test(t) || Math.abs(ahora / 1000 - Number(t)) > 300) return false;
  const llave = await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [k, v] of partes) {
    if (k === 'v1' && /^[0-9a-f]{64}$/.test(v) && await crypto.subtle.verify('HMAC', llave, hex(v), enc.encode(`${t}.${cuerpo}`))) return true;
  }
  return false;
}
