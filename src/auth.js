// Verificación del ID token de Google y sesiones firmadas (cookie HttpOnly).
const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64u = {
  enc(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(str) {
    const p = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(p.padEnd(Math.ceil(p.length / 4) * 4, '='));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  },
};

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let certCache = { keys: null, at: 0 };

async function googleKeys(fetchImpl, force) {
  if (!force && certCache.keys && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetchImpl(CERTS_URL);
  if (!res.ok) throw new Error('No se pudieron obtener las llaves de Google.');
  const { keys } = await res.json();
  certCache = { keys, at: Date.now() };
  return keys;
}

export function resetCertCache() {
  certCache = { keys: null, at: 0 };
}

/** Devuelve { sub, email, name, picture } o lanza Error si el token no es válido. */
export async function verifyGoogleIdToken(idToken, clientId, fetchImpl = fetch, now = Date.now()) {
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID no está configurado.');
  const parts = typeof idToken === 'string' ? idToken.split('.') : [];
  if (parts.length !== 3) throw new Error('Token con formato inválido.');
  const [h, p, s] = parts;
  let header, payload;
  try {
    header = JSON.parse(dec.decode(b64u.dec(h)));
    payload = JSON.parse(dec.decode(b64u.dec(p)));
  } catch {
    throw new Error('Token con formato inválido.');
  }
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Algoritmo no permitido.');

  let keys = await googleKeys(fetchImpl, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await googleKeys(fetchImpl, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error('Llave de firma desconocida.');

  const key = await crypto.subtle.importKey(
    'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']
  );
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u.dec(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error('Firma inválida.');

  const sec = Math.floor(now / 1000);
  if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') throw new Error('Emisor inválido.');
  if (payload.aud !== clientId) throw new Error('El token es de otra aplicación.');
  if (typeof payload.exp !== 'number' || payload.exp <= sec) throw new Error('El token expiró.');
  if (payload.email_verified !== true) throw new Error('El correo de Google no está verificado.');
  if (!payload.sub || !payload.email) throw new Error('Token incompleto.');
  return { sub: payload.sub, email: String(payload.email).toLowerCase(), name: payload.name || '', picture: payload.picture || '' };
}

// ---- Sesiones ----
export const COOKIE = 'mv_session';
const SESSION_SECONDS = 7 * 24 * 3600;

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createSession(secret, uid, now = Date.now(), v = 0) {
  const body = b64u.enc(enc.encode(JSON.stringify({ uid, v, exp: Math.floor(now / 1000) + SESSION_SECONDS })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${b64u.enc(sig)}`;
}

/** Devuelve { uid, v } o null. */
export async function readSessionData(secret, token, now = Date.now()) {
  if (!secret || !token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64u.dec(sig), enc.encode(body));
    if (!ok) return null;
    const { uid, v = 0, exp } = JSON.parse(dec.decode(b64u.dec(body)));
    return Number.isInteger(uid) && exp > Math.floor(now / 1000) ? { uid, v } : null;
  } catch {
    return null;
  }
}

/** Devuelve el id de usuario o null. */
export const readSession = async (secret, token, now) => (await readSessionData(secret, token, now))?.uid ?? null;

export const sessionCookie = (token) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export function cookieValue(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export const adminEmails = (env) =>
  String(env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
