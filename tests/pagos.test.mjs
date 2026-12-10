import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { crear, SERVICIO, SOLICITUD } from './helpers.mjs';

const WH = 'whsec_prueba';

// Stripe simulado: guarda las sesiones y respeta la llave de idempotencia.
function stripeFalso() {
  const sesiones = new Map(), llaves = new Map(), llamadas = [];
  globalThis.fetch = async (url, { method, headers, body } = {}) => {
    const ruta = new URL(url).pathname.replace('/v1', '');
    llamadas.push({ ruta, method, datos: body && Object.fromEntries(new URLSearchParams(body)) });
    const ok = (x) => new Response(JSON.stringify(x), { status: 200 });
    if (ruta === '/checkout/sessions') {
      const llave = headers['Idempotency-Key'];
      if (!llaves.has(llave)) {
        const id = 'cs_test_' + (sesiones.size + 1);
        sesiones.set(id, { id, status: 'open', payment_status: 'unpaid', url: 'https://checkout.stripe.test/' + id });
        llaves.set(llave, id);
      }
      return ok(sesiones.get(llaves.get(llave)));
    }
    const [, , , id, accion] = ruta.split('/');
    const s = sesiones.get(id);
    if (accion === 'expire') s.status = 'expired';
    return ok(s);
  };
  return { sesiones, llamadas };
}

async function conCobro({ monto = 1500, activar = true } = {}) {
  const falso = stripeFalso();
  const t = await crear({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: WH });
  if (activar) await t.call('/api/admin/ajustes', { method: 'PUT', como: 'admin', body: { pagosActivos: true } });
  const sv = await t.call('/api/admin/servicios', { method: 'POST', como: 'admin', body: SERVICIO });
  await t.call('/api/public/solicitudes', { method: 'POST', como: 'cliente', body: SOLICITUD(sv.data.id) });
  const r = await t.call('/api/admin/solicitudes/1/cobro', { method: 'PUT', como: 'admin', body: { monto } });
  const ruta = '/api/public/pago/' + r.data.token;
  const evento = (type, object, { secreto = WH, hace = 0 } = {}) => {
    const raw = JSON.stringify({ type, data: { object } });
    const ts = Math.floor(Date.now() / 1000) - hace;
    const firma = createHmac('sha256', secreto).update(`${ts}.${raw}`).digest('hex');
    return t.call('/api/stripe/webhook', { method: 'POST', raw, headers: { 'Stripe-Signature': `t=${ts},v1=${firma}`, Origin: '' } });
  };
  const sesion = (extra) => ({ id: 'cs_test_1', status: 'complete', payment_status: 'paid', payment_intent: 'pi_1', amount_total: 150000, metadata: { app: 'maria-visoso', solicitud_id: '1' }, ...extra });
  const estado = async () => (await t.call(ruta)).data.estado;
  return { ...t, ...falso, ruta, evento, sesion, estado };
}

test('el monto sale de la base, en centavos, y dos clics dan la misma sesión', async () => {
  const t = await conCobro();
  const [a, b] = await Promise.all([t.call(t.ruta, { method: 'POST', body: { monto: 1 } }), t.call(t.ruta, { method: 'POST' })]);
  assert.equal(a.data.url, b.data.url);
  assert.equal(t.sesiones.size, 1);
  assert.equal(t.llamadas.find((l) => l.method === 'POST').datos['line_items[0][price_data][unit_amount]'], '150000');
});

test('solo un webhook bien firmado y reciente marca como pagado', async () => {
  const t = await conCobro();
  await t.call(t.ruta, { method: 'POST' });
  assert.equal((await t.evento('checkout.session.completed', t.sesion(), { secreto: 'otro' })).status, 400);
  assert.equal((await t.evento('checkout.session.completed', t.sesion(), { hace: 3600 })).status, 400);
  assert.equal(await t.estado(), 'pendiente');
  assert.equal((await t.evento('checkout.session.completed', t.sesion())).status, 200);
  assert.equal((await t.evento('checkout.session.completed', t.sesion())).status, 200); // repetido
  assert.equal(await t.estado(), 'pagado');
  assert.equal(t.db.prepare('SELECT COUNT(*) n FROM pagos').get().n, 1);
});

test('un evento atrasado no revierte un pago, y el reembolso sí se refleja', async () => {
  const t = await conCobro();
  await t.call(t.ruta, { method: 'POST' });
  await t.evento('checkout.session.completed', t.sesion());
  await t.evento('checkout.session.expired', t.sesion({ status: 'expired', payment_status: 'unpaid' }));
  assert.equal(await t.estado(), 'pagado');
  await t.evento('charge.refunded', { payment_intent: 'pi_1', amount_refunded: 50000 });
  assert.equal(await t.estado(), 'reembolso_parcial');
  await t.evento('charge.refunded', { payment_intent: 'pi_1', amount_refunded: 150000 });
  assert.equal(await t.estado(), 'reembolsado');
  assert.equal((await t.call(t.ruta, { method: 'POST' })).status, 409);
});

test('si el webhook no llega, la consulta a Stripe confirma el pago', async () => {
  const t = await conCobro();
  await t.call(t.ruta, { method: 'POST' });
  Object.assign(t.sesiones.get('cs_test_1'), { status: 'complete', payment_status: 'paid' });
  assert.equal(await t.estado(), 'pagado');
});

test('OXXO: queda en proceso y no deja pagar otra vez', async () => {
  const t = await conCobro();
  await t.call(t.ruta, { method: 'POST' });
  Object.assign(t.sesiones.get('cs_test_1'), { status: 'complete', payment_status: 'unpaid' });
  assert.equal(await t.estado(), 'procesando');
  assert.equal((await t.call(t.ruta, { method: 'POST' })).status, 409);
});

test('cambiar el monto cierra el link anterior; con pago ya no se puede cambiar ni borrar', async () => {
  const t = await conCobro();
  await t.call(t.ruta, { method: 'POST' });
  const cambiar = (monto) => t.call('/api/admin/solicitudes/1/cobro', { method: 'PUT', como: 'admin', body: { monto } });
  assert.equal((await cambiar(2000)).status, 200);
  assert.equal(t.sesiones.get('cs_test_1').status, 'expired');
  await t.call(t.ruta, { method: 'POST' });
  assert.equal(t.sesiones.size, 2);
  await t.evento('checkout.session.completed', t.sesion({ id: 'cs_test_2', amount_total: 200000 }));
  assert.equal((await cambiar(3000)).status, 409);
  assert.equal((await t.call('/api/admin/solicitudes/1', { method: 'DELETE', como: 'admin' })).status, 409);
});

test('montos inválidos, pagos apagados y links inventados', async () => {
  const t = await conCobro({ activar: false });
  for (const monto of [0, 9, -5, 10.5, 1000000, '1e3', true]) {
    const r = await t.call('/api/admin/solicitudes/1/cobro', { method: 'PUT', como: 'admin', body: { monto } });
    assert.equal(r.status, 400, String(monto));
  }
  assert.equal((await t.call(t.ruta, { method: 'POST' })).status, 503);
  assert.equal((await t.call('/api/public/pago/' + 'a'.repeat(48))).status, 404);
  assert.equal((await t.call('/api/admin/solicitudes/1/cobro', { method: 'PUT', como: 'cliente', body: { monto: 50 } })).status, 403);
});

test('mis solicitudes: requiere sesión y solo muestra las propias', async () => {
  const t = await conCobro();
  assert.equal((await t.call('/api/mis-solicitudes')).status, 401);
  assert.equal((await t.call('/api/mis-solicitudes', { como: 'admin' })).data.items.length, 0);
  const mias = (await t.call('/api/mis-solicitudes', { como: 'cliente' })).data.items;
  assert.equal(mias.length, 1);
  assert.equal(mias[0].pago, 'pendiente');
});

test('si Stripe no responde, se explica sin exponer detalles y no queda un cobro a medias', async () => {
  const t = await crear({ STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' });
  const s = await t.call('/api/admin/servicios', { method: 'POST', como: 'admin', body: SERVICIO });
  await t.call('/api/public/solicitudes', { method: 'POST', body: SOLICITUD(s.data.id) });
  await t.call('/api/admin/ajustes', { method: 'PUT', como: 'admin', body: { pagosActivos: true } });
  const c = await t.call('/api/admin/solicitudes/1/cobro', { method: 'PUT', como: 'admin', body: { monto: 500 } });
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('sin red: sk_test_x'); };
  try {
    const r = await t.call('/api/public/pago/' + c.data.token, { method: 'POST' });
    assert.equal(r.status, 502);
    assert.doesNotMatch(r.data.error, /sk_test|sin red/);
    assert.equal(t.db.prepare('SELECT COUNT(*) n FROM pagos').get().n, 0);
  } finally {
    globalThis.fetch = real;
  }
});
