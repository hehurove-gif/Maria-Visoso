import test from 'node:test';
import assert from 'node:assert/strict';
import { crear, SERVICIO, SOLICITUD } from './helpers.mjs';
import { parsear } from '../public/js/checklist.js';

async function conServicio() {
  const t = await crear();
  const r = await t.call('/api/admin/servicios', { method: 'POST', como: 'admin', body: SERVICIO });
  return { ...t, id: r.data.id };
}
const pedir = (t, extra) => t.call('/api/public/solicitudes', { method: 'POST', body: SOLICITUD(t.id, extra) });

test('checklist: un precio mal escrito se rechaza en vez de quedar gratis', () => {
  for (const op of ['Material +150.50', 'Material +$150 MXN', 'Material +150 pesos']) {
    assert.throws(() => parsear('# Extras (varios)\n- ' + op), /precio/i, op);
  }
  assert.equal(parsear('# Grupo\n- Grupos de 5+ personas')[0].opciones[0].precio, 0);
});

test('solicitud: nombre y contacto deben ser texto con formato válido', async () => {
  const t = await conServicio();
  for (const extra of [{ nombre: { a: 1 } }, { nombre: ['x'] }, { contacto: 'asdf' }, { contacto: '123' }, { notas: { a: 1 } }]) {
    assert.equal((await pedir(t, extra)).status, 400, JSON.stringify(extra));
  }
  assert.equal((await pedir(t, { contacto: '55 1234 5678' })).status, 201);
});

test('solicitud: el límite por hora no se evita cambiando el formato del contacto', async () => {
  const t = await conServicio();
  for (const c of ['5512345678', '55 1234 5678', '55-1234-5678']) assert.equal((await pedir(t, { contacto: c })).status, 201);
  assert.equal((await pedir(t, { contacto: '(55) 1234 5678' })).status, 429);
});

test('servicio: números y textos con tipo incorrecto se rechazan', async () => {
  const t = await crear();
  for (const extra of [{ precio_base: true }, { precio_base: [] }, { precio_base: -1 }, { precio_base: 1.5 }, { titulo: { a: 1 } }, { orden: 'abc' }]) {
    const r = await t.call('/api/admin/servicios', { method: 'POST', como: 'admin', body: { ...SERVICIO, ...extra } });
    assert.equal(r.status, 400, JSON.stringify(extra));
  }
});

test('CRUD: tipos incorrectos y enlaces vacíos se rechazan', async () => {
  const t = await crear();
  const post = (ruta, body) => t.call('/api/admin/' + ruta, { method: 'POST', como: 'admin', body });
  assert.equal((await post('eventos', { tipo: { a: 1 }, fecha: 'x' })).status, 400);
  assert.equal((await post('eventos', { tipo: 'x', fecha: 'y', orden: true })).status, 400);
  assert.equal((await post('recursos', { titulo: 'x', enlace: 'https://' })).status, 400);
  assert.equal((await t.call('/api/admin/constructor', { como: 'admin' })).status, 404);
});

test('accesos: sin sesión, cliente y origen ajeno', async () => {
  const t = await crear();
  for (const ruta of ['users', 'servicios', 'solicitudes', 'metrics', 'ajustes']) {
    assert.equal((await t.call('/api/admin/' + ruta)).status, 401, ruta);
    assert.equal((await t.call('/api/admin/' + ruta, { como: 'cliente' })).status, 403, ruta);
  }
  const r = await t.call('/api/admin/servicios', { method: 'POST', como: 'admin', body: SERVICIO, headers: { Origin: 'https://otro.test' } });
  assert.equal(r.status, 403);
});

test('Ajustes: se puede guardar con WhatsApp y enlace vacíos (p. ej. solo para activar pagos)', async () => {
  const { call } = await crear();
  const guardar = (body) => call('/api/admin/ajustes', { method: 'PUT', como: 'admin', body });
  const leer = async () => (await call('/api/admin/ajustes', { como: 'admin' })).data;
  assert.equal((await guardar({ whatsapp: '', libroUrl: '', sobreMi: '', pagosActivos: true })).status, 200);
  assert.equal((await leer()).pagosActivos, true);
  await guardar({ whatsapp: '5255 0000 0000' });
  assert.equal((await leer()).whatsapp, '525500000000');
  await guardar({ whatsapp: '' });
  assert.equal((await leer()).whatsapp, undefined);
});
