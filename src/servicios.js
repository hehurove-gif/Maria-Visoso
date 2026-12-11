// Servicios (checklist) y solicitudes.
import { cerrarSesiones, estadoPago, pagosActivos } from './pagos.js';
import { revisar, cotizar } from '../public/js/checklist.js';
import { HttpError, json, readJson } from './http.js';
import { ipDe, huella } from './limite.js';
import { texto, entero, contacto as limpiarContacto } from './validar.js';

const now = () => Math.floor(Date.now() / 1000);
const MAX_POR_CONTACTO = 3;   // solicitudes por hora
const MAX_POR_IP = 6;         // para que una sola conexión no agote el tope global
const MAX_TOTAL = 60;         // tope global por hora contra envíos automáticos

const abrir = (r) => ({ ...r, grupos: JSON.parse(r.grupos) });

function limpiar(b) {
  const personalizable = b.personalizable ? 1 : 0;
  const publico = b.publico ?? 'personas';
  if (!['personas', 'organizaciones', 'ambos'].includes(publico)) throw new HttpError(400, 'Público inválido.');
  const error = revisar(b.grupos, personalizable);
  if (error) throw new HttpError(400, error);
  // Solo se guardan los campos conocidos.
  const grupos = b.grupos.map((g) => ({
    nombre: g.nombre.trim(), tipo: g.tipo, obligatorio: !!g.obligatorio,
    opciones: g.opciones.map((o) => ({ nombre: o.nombre.trim(), precio: o.precio, porcentaje: o.porcentaje, marcada: !!o.marcada })),
  }));
  return {
    titulo: texto(b.titulo, 'el título', 120, true),
    descripcion: texto(b.descripcion, 'La descripción', 600),
    publico,
    precio_base: b.precio_base === null || b.precio_base === undefined || b.precio_base === '' ? null : entero(b.precio_base, 'El precio', 1000000),
    personalizable,
    grupos: JSON.stringify(grupos),
    orden: entero(b.orden ?? 0, 'El orden', 100000),
    publicado: b.publicado ? 1 : 0,
  };
}

export async function adminServicios(request, env, id) {
  const method = request.method;
  if (method === 'GET' && !id) {
    const { results } = await env.DB.prepare('SELECT * FROM servicios ORDER BY orden, id').all();
    return json({ items: results.map(abrir) });
  }
  if ((method === 'POST' && !id) || (method === 'PUT' && id)) {
    const d = limpiar(await readJson(request, 60000));
    const cols = Object.keys(d);
    const vals = cols.map((c) => d[c]);
    if (!id) {
      const r = await env.DB.prepare(`INSERT INTO servicios (${cols.join(', ')}, created_at) VALUES (${cols.map(() => '?').join(', ')}, ?)`)
        .bind(...vals, now()).run();
      return json({ id: r.meta.last_row_id }, 201);
    }
    const r = await env.DB.prepare(`UPDATE servicios SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).bind(...vals, id).run();
    if (!r.meta.changes) throw new HttpError(404, 'No existe ese servicio.');
    return json({ ok: true });
  }
  if (method === 'DELETE' && id) {
    const r = await env.DB.prepare('DELETE FROM servicios WHERE id = ?').bind(id).run();
    if (!r.meta.changes) throw new HttpError(404, 'No existe ese servicio.');
    return json({ ok: true });
  }
  throw new HttpError(405, 'Método no permitido.');
}

export async function adminSolicitudes(request, env, id) {
  const method = request.method;
  if (method === 'GET' && !id) {
    const { results } = await env.DB.prepare('SELECT * FROM solicitudes ORDER BY id DESC LIMIT 200').all();
    const { results: pagos } = await env.DB.prepare('SELECT solicitud_id, estado, centavos, reembolsado FROM pagos').all();
    const items = results.map((r) => {
      const suyos = pagos.filter((p) => p.solicitud_id === r.id);
      const { huella: _, ...datos } = r;
      return {
        ...datos,
        seleccion: JSON.parse(r.seleccion),
        pago: estadoPago(r, suyos),
        pagoDoble: suyos.filter((p) => p.estado === 'pagado').length > 1,
      };
    });
    return json({ items, pagosActivos: await pagosActivos(env) });
  }
  if (method === 'PATCH' && id) {
    const { estado } = await readJson(request);
    if (!['nueva', 'atendida', 'descartada'].includes(estado)) throw new HttpError(400, 'Estado inválido.');
    if (estado === 'descartada') await cerrarSesiones(env, id); // el link deja de poder pagarse
    const r = await env.DB.prepare('UPDATE solicitudes SET estado = ? WHERE id = ?').bind(estado, id).run();
    if (!r.meta.changes) throw new HttpError(404, 'No existe esa solicitud.');
    return json({ ok: true });
  }
  if (method === 'DELETE' && id) {
    if ((await cerrarSesiones(env, id)).cobrado) {
      throw new HttpError(409, 'No se puede borrar una solicitud con pago: es tu registro del cobro.');
    }
    const r = await env.DB.prepare('DELETE FROM solicitudes WHERE id = ?').bind(id).run();
    if (!r.meta.changes) throw new HttpError(404, 'No existe esa solicitud.');
    return json({ ok: true });
  }
  throw new HttpError(405, 'Método no permitido.');
}

export async function serviciosPublicos(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, titulo, descripcion, publico, precio_base, personalizable, grupos FROM servicios WHERE publicado = 1 ORDER BY orden, id'
  ).all();
  return json({ items: results.map(abrir) }, 200, { 'Cache-Control': 'public, max-age=30' });
}

export async function crearSolicitud(request, env, userId) {
  const b = await readJson(request);
  if (b.web) return json({ ok: true }, 201); // campo trampa: solo lo llenan los robots
  const nombre = texto(b.nombre, 'tu nombre', 120, true);
  const contacto = limpiarContacto(b.contacto);
  const notas = texto(b.notas, 'Las notas', 1000);
  const row = await env.DB.prepare('SELECT * FROM servicios WHERE id = ? AND publicado = 1').bind(Number(b.servicioId) || 0).first();
  if (!row) throw new HttpError(404, 'Ese servicio ya no está disponible.');
  let c;
  try { c = cotizar(abrir(row), b.seleccion); } catch (e) { throw new HttpError(400, e.message); }

  const hace1h = now() - 3600;
  const ip = ipDe(request);
  const origen = ip ? await huella(env, ip) : null;
  const n = await env.DB.prepare('SELECT COUNT(*) total, COALESCE(SUM(contacto = ?), 0) mias, COALESCE(SUM(huella = ?), 0) deaqui FROM solicitudes WHERE created_at >= ?')
    .bind(contacto, origen, hace1h).first();
  if (n.mias >= MAX_POR_CONTACTO || n.deaqui >= MAX_POR_IP || n.total >= MAX_TOTAL) throw new HttpError(429, 'Recibimos varias solicitudes seguidas. Escríbenos por WhatsApp o intenta más tarde.');

  await env.DB.prepare(
    'INSERT INTO solicitudes (servicio_id, user_id, servicio_titulo, nombre, contacto, seleccion, total, notas, created_at, huella) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(row.id, userId, row.titulo, nombre, contacto, JSON.stringify(c.detalle), c.total, notas, now(), origen).run();
  return json({ ok: true, total: c.total, detalle: c.detalle }, 201);
}
