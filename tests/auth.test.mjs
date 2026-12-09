import test from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyGoogleIdToken, createSession, readSession, resetCertCache, b64u,
} from '../src/auth.js';

const enc = new TextEncoder();
const CLIENT = 'cliente-123.apps.googleusercontent.com';

async function setup() {
  resetCertCache();
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true, ['sign', 'verify']
  );
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const fakeFetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  const sign = async (payload, header = { alg: 'RS256', kid: 'k1', typ: 'JWT' }) => {
    const h = b64u.enc(enc.encode(JSON.stringify(header)));
    const p = b64u.enc(enc.encode(JSON.stringify(payload)));
    const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(`${h}.${p}`));
    return `${h}.${p}.${b64u.enc(s)}`;
  };
  return { fakeFetch, sign };
}

const good = (o = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT, sub: '42', email: 'Mari@Example.com',
  email_verified: true, name: 'Mari', picture: 'https://x/y.png', exp: Math.floor(Date.now() / 1000) + 600, ...o,
});

test('acepta un token válido y normaliza el correo', async () => {
  const { fakeFetch, sign } = await setup();
  const u = await verifyGoogleIdToken(await sign(good()), CLIENT, fakeFetch);
  assert.equal(u.sub, '42');
  assert.equal(u.email, 'mari@example.com');
});

for (const [nombre, over] of [
  ['audiencia equivocada', { aud: 'otra-app' }],
  ['emisor equivocado', { iss: 'https://evil.example' }],
  ['token vencido', { exp: Math.floor(Date.now() / 1000) - 5 }],
  ['correo sin verificar', { email_verified: false }],
]) {
  test(`rechaza ${nombre}`, async () => {
    const { fakeFetch, sign } = await setup();
    await assert.rejects(verifyGoogleIdToken(await sign(good(over)), CLIENT, fakeFetch));
  });
}

test('rechaza firma alterada', async () => {
  const { fakeFetch, sign } = await setup();
  const t = await sign(good());
  const [h, , s] = t.split('.');
  const p = b64u.enc(enc.encode(JSON.stringify(good({ email: 'admin@example.com' }))));
  await assert.rejects(verifyGoogleIdToken(`${h}.${p}.${s}`, CLIENT, fakeFetch), /Firma inv/);
});

test('rechaza alg distinto de RS256 y llaves desconocidas', async () => {
  const { fakeFetch, sign } = await setup();
  await assert.rejects(verifyGoogleIdToken(await sign(good(), { alg: 'none', kid: 'k1' }), CLIENT, fakeFetch), /Algoritmo/);
  await assert.rejects(verifyGoogleIdToken(await sign(good(), { alg: 'RS256', kid: 'otra' }), CLIENT, fakeFetch), /Llave/);
});

test('sesión: ida y vuelta, expiración y manipulación', async () => {
  const secret = 'x'.repeat(40);
  const tok = await createSession(secret, 7);
  assert.equal(await readSession(secret, tok), 7);
  assert.equal(await readSession('y'.repeat(40), tok), null);
  assert.equal(await readSession(secret, tok, Date.now() + 8 * 24 * 3600 * 1000), null);
  const [b, s] = tok.split('.');
  const forged = b64u.enc(enc.encode(JSON.stringify({ uid: 1, exp: 9999999999 })));
  assert.equal(await readSession(secret, `${forged}.${s}`), null);
  assert.equal(await readSession(secret, 'basura'), null);
});
