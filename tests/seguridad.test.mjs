// Pruebas ligadas al OWASP Top 10:2025.
import test from 'node:test';
import assert from 'node:assert/strict';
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
