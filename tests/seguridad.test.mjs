// Pruebas ligadas al OWASP Top 10:2025.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crear, SERVICIO, SOLICITUD } from './helpers.mjs';

async function conServicio(env) {
  const t = await crear(env);
  const r = await t.call('/api/admin/servicios', { method: 'POST', como: 'admin', body: SERVICIO });
  return { ...t, id: r.data.id };
}

test('A01: todo /api/admin exige sesión (401) y rol de administración (403)', async () => {
  const t = await crear();
  const rutas = ['users', 'metrics', 'ajustes', 'servicios', 'solicitudes', 'eventos', 'testimonios', 'recursos', 'articulos', 'vales'];
  for (const r of rutas) {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      const ruta = `/api/admin/${r}${['PUT', 'PATCH', 'DELETE'].includes(method) && r !== 'ajustes' ? '/1' : ''}`;
      const body = method === 'GET' ? undefined : {};
      assert.equal((await t.call(ruta, { method, body })).status, 401, `anónimo ${method} ${ruta}`);
      assert.equal((await t.call(ruta, { method, body, como: 'cliente' })).status, 403, `cliente ${method} ${ruta}`);
    }
  }
  assert.equal((await t.call('/api/admin/solicitudes/1/cobro', { method: 'PUT', body: { monto: 100 } })).status, 401);
});

test('A01: una petición que modifica datos desde otro sitio se rechaza', async () => {
  const t = await crear();
  for (const Origin of ['https://otro.test', 'null', '']) {
    const r = await t.call('/api/admin/eventos', { method: 'POST', como: 'admin', body: { tipo: 'x', fecha: 'y' }, headers: { Origin } });
    assert.equal(r.status, 403, Origin);
  }
});

test('A05: no se aceptan correos que inyecten destinatarios en un mailto', async () => {
  const t = await conServicio();
  for (const contacto of ['victima%40mal.com?body=x@dom.com', 'a?cc=x%40mal.com@dom.com', 'a@b.com&bcc=c', 'a,b@dom.com']) {
    const r = await t.call('/api/public/solicitudes', { method: 'POST', body: SOLICITUD(t.id, { contacto }) });
    assert.equal(r.status, 400, contacto);
  }
  const ok = await t.call('/api/public/solicitudes', { method: 'POST', body: SOLICITUD(t.id, { contacto: "José.O'Hara+mv@correo.com.mx" }) });
  assert.equal(ok.status, 201);
});

test('A07: cerrar sesión invalida la cookie anterior', async () => {
  const t = await crear();
  assert.equal((await t.call('/api/admin/users', { como: 'admin' })).status, 200);
  assert.equal((await t.call('/api/auth/logout', { method: 'POST', como: 'admin' })).status, 200);
  assert.equal((await t.call('/api/admin/users', { como: 'admin' })).status, 401);
  assert.equal((await t.call('/api/me', { como: 'cliente' })).data.user.email, 'cli@example.com');
});

test('A02: la API responde con cabeceras de seguridad y _headers define la CSP', async () => {
  const { env } = await crear();
  const { default: worker } = await import('../src/index.js');
  const r = await worker.fetch(new Request('https://sitio.test/api/public/config'), env);
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'/);
  const reglas = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.match(reglas, /script-src 'self' https:\/\/accounts\.google\.com\/gsi\/client;/);
  assert.match(reglas, /frame-ancestors 'none'/);
  assert.match(reglas, /Strict-Transport-Security/);
});

test('A06: el límite por IP corta y una sola IP no agota el tope de solicitudes', async () => {
  const cortado = await crear({ LIMITE: { limit: async () => ({ success: false }) } });
  const ip = { 'CF-Connecting-IP': '203.0.113.9' };
  assert.equal((await cortado.call('/api/auth/google', { method: 'POST', body: {}, headers: ip })).status, 429);
  const t = await conServicio();
  const enviar = (i, desde) => t.call('/api/public/solicitudes', { method: 'POST', headers: { 'CF-Connecting-IP': desde }, body: SOLICITUD(t.id, { contacto: `p${i}@dom.com` }) });
  for (let i = 0; i < 6; i++) assert.equal((await enviar(i, '203.0.113.9')).status, 201);
  assert.equal((await enviar(7, '203.0.113.9')).status, 429);
  assert.equal((await enviar(8, '198.51.100.4')).status, 201);
  const lista = await t.call('/api/admin/solicitudes', { como: 'admin' });
  assert.equal('huella' in lista.data.items[0], false);
});

test('A09: los rechazos se registran sin el token de pago', async () => {
  const t = await crear();
  const vistos = [];
  const real = console.warn;
  console.warn = (m) => vistos.push(String(m));
  try {
    await t.call('/api/public/pago/' + 'a'.repeat(48), { method: 'POST', headers: { Origin: 'https://otro.test' } });
  } finally {
    console.warn = real;
  }
  assert.ok(vistos.some((m) => m.includes('"estado":403') && m.includes(':token')));
  assert.ok(!vistos.join().includes('a'.repeat(48)));
});

test('A10: un cuerpo enorme o mal formado se rechaza sin error interno', async () => {
  const t = await crear();
  const mandar = (raw) => t.call('/api/public/solicitudes', { method: 'POST', raw });
  assert.equal((await mandar('x'.repeat(30000))).status, 413);
  for (const raw of ['{', 'null', '[1]', '"a"']) assert.equal((await mandar(raw)).status, 400, raw);
  assert.equal((await t.call('/api/me', { headers: { Cookie: 'mv_session=%%%.###' } })).status, 200);
});
