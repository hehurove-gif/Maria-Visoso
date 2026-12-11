// Cobro de solicitudes con Stripe Checkout.
// Lógica adaptada de hehurove-gif/plantilla-stripe: el monto sale de la base de datos,
// y solo Stripe (webhook firmado o consulta directa) puede marcar algo como pagado.
import { HttpError, json, readJson, leerCuerpo } from './http.js';
import { registro } from './registro.js';
import { entero } from './validar.js';
import { stripe, firmaValida } from './stripe.js';

const now = () => Math.floor(Date.now() / 1000);
const MIN_PESOS = 10;          // mínimo de Stripe en MXN
const MAX_PESOS = 999999;      // máximo de Stripe en MXN

const pagosDe = async (env, solicitudId) =>
  (await env.DB.prepare('SELECT * FROM pagos WHERE solicitud_id = ? ORDER BY id DESC').bind(solicitudId).all()).results;

const COBRADO = ['pagado', 'reembolso_parcial', 'reembolsado'];

/** Estado de cobro de una solicitud a partir de sus sesiones. */
export function estadoPago(solicitud, pagos) {
  const hay = (e) => pagos.some((p) => p.estado === e);
  if (hay('pagado')) return 'pagado';
  if (hay('reembolso_parcial')) return 'reembolso_parcial';
  if (hay('reembolsado')) return 'reembolsado';
  if (hay('procesando')) return 'procesando';
  return solicitud.monto_cobrar ? 'pendiente' : 'sin_cobro';
}

export const pagosActivos = async (env) => {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) return false;
  const r = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'pagosActivos'").first();
  return r?.valor === '1';
};

async function marcar(env, sessionId, estado, intent) {
  // Un cobro confirmado nunca regresa a "abierto" o "expirado" por un evento atrasado.
  const desde = {
    pagado: "('abierto','procesando','expirado','fallido')",
    procesando: "('abierto')",
    expirado: "('abierto')",
    fallido: "('abierto','procesando')",
  }[estado];
  await env.DB.prepare(
    `UPDATE pagos SET estado = ?, stripe_payment_intent_id = COALESCE(?, stripe_payment_intent_id), updated_at = ? WHERE stripe_session_id = ? AND estado IN ${desde}`
  ).bind(estado, intent || null, now(), sessionId).run();
}

/** Aplica a la base lo que dice un objeto Checkout Session de Stripe. */
async function aplicarSesion(env, s) {
  const intent = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id;
  if (s.payment_status === 'paid') await marcar(env, s.id, 'pagado', intent);
  else if (s.status === 'complete') await marcar(env, s.id, 'procesando', intent); // p. ej. OXXO
  else if (s.status === 'expired') await marcar(env, s.id, 'expirado');
}

/** Pregunta a Stripe por las sesiones sin resolver, para no depender solo del webhook. */
async function conciliar(env, solicitudId) {
  if (!env.STRIPE_SECRET_KEY) return pagosDe(env, solicitudId);
  for (const p of await pagosDe(env, solicitudId)) {
    if (p.estado !== 'abierto' && p.estado !== 'procesando') continue;
    try {
      const s = await stripe(env, `/checkout/sessions/${p.stripe_session_id}`);
      await aplicarSesion(env, s);
    } catch (e) {
      if (e.stripeStatus === 404) await marcar(env, p.stripe_session_id, 'expirado'); // p. ej. se cambió de llave de prueba a real
      else throw e;
    }
  }
  return pagosDe(env, solicitudId);
}

/** Cierra links abiertos antes de cambiar el monto, descartar o borrar. */
export async function cerrarSesiones(env, solicitudId) {
  for (const p of await conciliar(env, solicitudId)) {
    if (p.estado !== 'abierto') continue;
    if (!env.STRIPE_SECRET_KEY) throw new HttpError(503, 'No se puede cerrar el cobro abierto: falta la llave de Stripe.');
    await stripe(env, `/checkout/sessions/${p.stripe_session_id}/expire`, { datos: {} });
    await marcar(env, p.stripe_session_id, 'expirado');
  }
  const pagos = await pagosDe(env, solicitudId);
  return {
    pagos,
    cobrado: pagos.some((p) => COBRADO.includes(p.estado) || p.estado === 'procesando'),
  };
}

/** PUT /api/admin/solicitudes/:id/cobro  { monto } — monto null quita el cobro. */
export async function fijarCobro(request, env, id) {
  const { monto } = await readJson(request);
  const sol = await env.DB.prepare('SELECT id, token, estado FROM solicitudes WHERE id = ?').bind(id).first();
  if (!sol) throw new HttpError(404, 'No existe esa solicitud.');
  const nuevo = monto === null ? null : entero(monto, 'El monto', MAX_PESOS, MIN_PESOS);
  if (nuevo !== null && sol.estado === 'descartada') throw new HttpError(400, 'La solicitud está descartada.');
  const { cobrado } = await cerrarSesiones(env, id);
  if (cobrado) throw new HttpError(409, 'Esta solicitud ya tiene un pago; no se puede cambiar el monto.');
  const token = sol.token || Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('UPDATE solicitudes SET monto_cobrar = ?, token = ? WHERE id = ?').bind(nuevo, token, id).run();
  return json({ ok: true, token: nuevo === null ? null : token });
}

async function porToken(env, token) {
  const sol = await env.DB.prepare(
    'SELECT id, servicio_titulo, contacto, monto_cobrar, estado, token FROM solicitudes WHERE token = ?'
  ).bind(token).first();
  if (!sol) throw new HttpError(404, 'Este link de pago no existe.');
  return sol;
}

/** Solicitudes de la persona con sesión iniciada, con su estado de pago. */
export async function misSolicitudes(env, userId) {
  const { results } = await env.DB.prepare(
    'SELECT id, servicio_titulo, total, monto_cobrar, token, estado, created_at FROM solicitudes WHERE user_id = ? ORDER BY id DESC LIMIT 50'
  ).bind(userId).all();
  const items = [];
  for (const s of results) {
    let pago = estadoPago(s, await pagosDe(env, s.id));
    if (s.estado === 'descartada' && pago === 'pendiente') pago = 'sin_cobro';
    items.push({
      servicio: s.servicio_titulo, total: s.total, monto: s.monto_cobrar, fecha: s.created_at,
      estado: s.estado, pago, token: pago === 'sin_cobro' ? null : s.token,
    });
  }
  return json({ items });
}

/** GET /api/public/pago/:token — sin datos personales. */
export async function verPago(env, token) {
  const sol = await porToken(env, token);
  let pagos;
  try { pagos = await conciliar(env, sol.id); } catch (e) { console.error(e); pagos = await pagosDe(env, sol.id); }
  const estado = estadoPago(sol, pagos);
  return json({
    servicio: sol.servicio_titulo,
    monto: sol.monto_cobrar,
    estado: sol.estado === 'descartada' && estado === 'pendiente' ? 'sin_cobro' : estado,
    activo: await pagosActivos(env),
  });
}

/** POST /api/public/pago/:token — crea (o reutiliza) la sesión de Checkout. */
export async function iniciarPago(env, token, origen) {
  const sol = await porToken(env, token);
  if (!(await pagosActivos(env))) throw new HttpError(503, 'Los pagos en línea no están activos por ahora.');
  if (!sol.monto_cobrar || sol.estado === 'descartada') throw new HttpError(409, 'Esta solicitud no tiene un cobro pendiente.');
  const pagos = await conciliar(env, sol.id);
  const estado = estadoPago(sol, pagos);
  if (estado !== 'pendiente') {
    throw new HttpError(409, estado === 'procesando' ? 'Tu pago está en proceso.' : 'Esta solicitud ya fue pagada.');
  }
  const centavos = sol.monto_cobrar * 100;
  const abierta = pagos.find((p) => p.estado === 'abierto' && p.centavos === centavos);
  if (abierta) {
    const s = await stripe(env, `/checkout/sessions/${abierta.stripe_session_id}`);
    if (s.status === 'open' && s.url) return json({ url: s.url });
  }

  const url = `${origen}/pagar/?s=${sol.token}`;
  const meta = { app: 'maria-visoso', solicitud_id: sol.id };
  const s = await stripe(env, '/checkout/sessions', {
    // Dos clics a la vez reciben la misma sesión: no se puede pagar dos veces por doble envío.
    idempotencia: `mv-sol-${sol.id}-${centavos}-${pagos.length}`,
    datos: {
      mode: 'payment',
      line_items: [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: centavos, product_data: { name: sol.servicio_titulo } } }],
      client_reference_id: sol.id,
      customer_email: sol.contacto.includes('@') ? sol.contacto : undefined,
      metadata: meta,
      payment_intent_data: { metadata: meta },
      success_url: url + '&regreso=1',
      cancel_url: url,
    },
  });
  const t = now();
  await env.DB.prepare(
    'INSERT OR IGNORE INTO pagos (solicitud_id, stripe_session_id, centavos, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(sol.id, s.id, centavos, t, t).run();
  return json({ url: s.url });
}

/** POST /api/stripe/webhook */
export async function webhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) throw new HttpError(503, 'Webhook sin configurar.');
  const cuerpo = await leerCuerpo(request, 500000);
  if (!(await firmaValida(cuerpo, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET))) {
    registro('webhook_firma_invalida');
    throw new HttpError(400, 'Firma inválida.');
  }
  const ev = JSON.parse(cuerpo);
  const o = ev.data?.object || {};
  registro('webhook', { tipo: ev.type, objeto: o.id });

  if (ev.type.startsWith('checkout.session.') && o.metadata?.app === 'maria-visoso') {
    // Si Stripe cobró una sesión que no alcanzamos a guardar, se registra aquí.
    const t = now();
    await env.DB.prepare(
      'INSERT OR IGNORE INTO pagos (solicitud_id, stripe_session_id, centavos, created_at, updated_at) SELECT id, ?, ?, ?, ? FROM solicitudes WHERE id = ?'
    ).bind(o.id, o.amount_total, t, t, Number(o.metadata.solicitud_id)).run();
    if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') await aplicarSesion(env, o);
    else if (ev.type === 'checkout.session.async_payment_failed') await marcar(env, o.id, 'fallido');
    else if (ev.type === 'checkout.session.expired') await marcar(env, o.id, 'expirado');
  } else if (ev.type === 'charge.refunded' && typeof o.payment_intent === 'string') {
    await env.DB.prepare(
      "UPDATE pagos SET reembolsado = ?, estado = CASE WHEN ? >= centavos THEN 'reembolsado' ELSE 'reembolso_parcial' END, updated_at = ? WHERE stripe_payment_intent_id = ?"
    ).bind(o.amount_refunded, o.amount_refunded, now(), o.payment_intent).run();
  }
  return json({ received: true });
}
