import {
  verifyGoogleIdToken, createSession, readSessionData, sessionCookie, clearCookie,
  cookieValue, COOKIE, adminEmails,
} from './auth.js';
import { HttpError, json, readJson } from './http.js';
import { registro, rutaSegura } from './registro.js';
import { limitar } from './limite.js';
import { texto, entero, enlace } from './validar.js';
import { fijarCobro, verPago, iniciarPago, webhook, misSolicitudes } from './pagos.js';
import { adminServicios, adminSolicitudes, serviciosPublicos, crearSolicitud } from './servicios.js';

const now = () => Math.floor(Date.now() / 1000);

// ---------- Recursos del CRUD (solo estos campos se aceptan) ----------
const RESOURCES = {
  eventos: {
    order: 'orden, id',
    fields: {
      tipo: { t: 'text', req: true, max: 120 },
      fecha: { t: 'text', req: true, max: 120 },
      lugar: { t: 'text', max: 160 },
      cupo: { t: 'text', max: 80 },
      orden: { t: 'int' },
      publicado: { t: 'bool' },
    },
  },
  testimonios: {
    order: 'id DESC',
    fields: {
      texto: { t: 'text', req: true, max: 1200 },
      nombre: { t: 'text', max: 120 },
      contexto: { t: 'text', max: 160 },
      permiso: { t: 'bool' },
      publicado: { t: 'bool' },
    },
  },
  recursos: {
    order: 'orden, id',
    fields: {
      titulo: { t: 'text', req: true, max: 120 },
      descripcion: { t: 'text', max: 400 },
      enlace: { t: 'url', req: true, max: 300 },
      orden: { t: 'int' },
      publicado: { t: 'bool' },
    },
  },
  articulos: {
    order: 'id DESC',
    stamp: true,
    bodyMax: 40000,
    fields: {
      titulo: { t: 'text', req: true, max: 160 },
      resumen: { t: 'text', max: 300 },
      cuerpo: { t: 'text', req: true, max: 20000 },
      fecha: { t: 'text', max: 60 },
      publicado: { t: 'bool' },
    },
  },
  vales: {
    order: 'id DESC',
    fields: {
      servicio: { t: 'text', req: true, max: 160 },
      comprador: { t: 'text', req: true, max: 120 },
      destinatario: { t: 'text', max: 120 },
      canjeado: { t: 'bool' },
    },
  },
};

function clean(body, fields, creating) {
  const out = {};
  for (const [name, def] of Object.entries(fields)) {
    let v = body[name];
    if (v === undefined) {
      if (creating && def.req) throw new HttpError(400, `Falta el campo "${name}".`);
      continue;
    }
    if (def.t === 'bool') {
      out[name] = v === true || v === 1 || v === '1' ? 1 : 0;
    } else if (def.t === 'int') {
      out[name] = entero(v, `"${name}"`, 100000, -100000);
    } else if (def.t === 'url') {
      if ((v === null || v === '') && !def.req) { out[name] = null; continue; }
      out[name] = enlace(v, `"${name}"`, def.max);
    } else {
      out[name] = texto(v, `El campo "${name}"`, def.max, def.req);
    }
  }
  return out;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, (x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}

async function insertRow(env, table, data) {
  const cols = Object.keys(data);
  const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
  return env.DB.prepare(sql).bind(...cols.map((c) => data[c])).run();
}

function checkConstraint(e) {
  if (String(e?.message || e).includes('CHECK constraint')) {
    throw new HttpError(400, 'No se puede publicar un testimonio sin el permiso confirmado de la persona.');
  }
  throw e;
}

async function crud(request, env, name, id) {
  const res = RESOURCES[name];
  const method = request.method;

  if (method === 'GET' && !id) {
    const { results } = await env.DB.prepare(`SELECT * FROM ${name} ORDER BY ${res.order}`).all();
    return json({ items: results });
  }
  if (method === 'POST' && !id) {
    const data = clean(await readJson(request, res.bodyMax), res.fields, true);
    if (res.stamp) data.created_at = now();
    try {
      if (name === 'vales') {
        data.created_at = now();
        for (let i = 0; ; i++) {
          try {
            data.codigo = newCode();
            const r = await insertRow(env, name, data);
            return json({ id: r.meta.last_row_id, codigo: data.codigo }, 201);
          } catch (e) {
            if (i >= 4 || !String(e.message).includes('UNIQUE')) throw e;
          }
        }
      }
      const r = await insertRow(env, name, data);
      return json({ id: r.meta.last_row_id }, 201);
    } catch (e) {
      checkConstraint(e);
    }
  }
  if (id && method === 'PATCH') {
    const data = clean(await readJson(request, res.bodyMax), res.fields, false);
    const cols = Object.keys(data);
    if (!cols.length) throw new HttpError(400, 'No hay cambios que guardar.');
    try {
      const r = await env.DB.prepare(`UPDATE ${name} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
        .bind(...cols.map((c) => data[c]), id).run();
      if (!r.meta.changes) throw new HttpError(404, 'No existe ese registro.');
    } catch (e) {
      if (e instanceof HttpError) throw e;
      checkConstraint(e);
    }
    return json({ ok: true });
  }
  if (id && method === 'DELETE') {
    const r = await env.DB.prepare(`DELETE FROM ${name} WHERE id = ?`).bind(id).run();
    if (!r.meta.changes) throw new HttpError(404, 'No existe ese registro.');
    return json({ ok: true });
  }
  throw new HttpError(405, 'Método no permitido.');
}

// ---------- Ajustes del sitio ----------
const SETTINGS = {
  whatsapp: (v) => {
    const d = String(v).replace(/\D/g, '');
    if (d.length < 8 || d.length > 15) throw new HttpError(400, 'El WhatsApp debe tener entre 8 y 15 dígitos, con lada de país.');
    return d;
  },
  libroUrl: (v) => enlace(v, 'El enlace del libro', 300),
  sobreMi: (v) => {
    const s = String(v ?? '').trim();
    if (s.length > 1500) throw new HttpError(400, 'El texto "Sobre mí" admite máximo 1500 caracteres.');
    return s;
  },
  pagosActivos: (v) => (v === true || v === '1' || v === 1 ? '1' : '0'),
};

async function readSettings(env) {
  const { results } = await env.DB.prepare('SELECT clave, valor FROM ajustes').all();
  const out = {};
  for (const r of results) {
    if (r.clave in SETTINGS) out[r.clave] = r.clave === 'pagosActivos' ? r.valor === '1' : r.valor;
  }
  return out;
}

async function saveSettings(request, env) {
  const body = await readJson(request);
  const stmts = [];
  for (const [k, fn] of Object.entries(SETTINGS)) {
    if (body[k] === undefined) continue;
    // Dejar vacío el WhatsApp o el enlace del libro regresa al valor por defecto del sitio.
    if ((k === 'whatsapp' || k === 'libroUrl') && String(body[k] ?? '').trim() === '') {
      stmts.push(env.DB.prepare('DELETE FROM ajustes WHERE clave = ?').bind(k));
      continue;
    }
    stmts.push(
      env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor')
        .bind(k, fn(body[k]))
    );
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true });
}

// ---------- Usuarios y métricas ----------
async function users(request, env, session, id) {
  if (request.method === 'GET' && !id) {
    const { results } = await env.DB.prepare(
      'SELECT id, email, nombre, foto, role, status, created_at, last_login_at, login_count FROM users ORDER BY created_at DESC'
    ).all();
    return json({ items: results });
  }
  if (!id) throw new HttpError(405, 'Método no permitido.');
  const target = await env.DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(id).first();
  if (!target) throw new HttpError(404, 'No existe esa persona.');
  if (target.role === 'admin') throw new HttpError(400, 'Las cuentas de administración se gestionan con ADMIN_EMAILS.');

  if (request.method === 'PATCH') {
    const { status } = await readJson(request);
    if (!['pendiente', 'aprobada', 'rechazada'].includes(status)) throw new HttpError(400, 'Estado inválido.');
    await env.DB.prepare('UPDATE users SET status = ? WHERE id = ?').bind(status, id).run();
    return json({ ok: true });
  }
  if (request.method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM login_events WHERE user_id = ?').bind(id),
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
    ]);
    return json({ ok: true });
  }
  throw new HttpError(405, 'Método no permitido.');
}

async function metrics(env) {
  const t = now();
  const d7 = t - 7 * 86400, d30 = t - 30 * 86400;
  const one = (sql, ...b) => env.DB.prepare(sql).bind(...b).first();
  const [byStatus, reg7, reg30, log7, log30, vales, eventos, tests, regDay, logDay] = await Promise.all([
    env.DB.prepare("SELECT status, COUNT(*) n FROM users WHERE role = 'client' GROUP BY status").all(),
    one("SELECT COUNT(*) n FROM users WHERE role = 'client' AND created_at >= ?", d7),
    one("SELECT COUNT(*) n FROM users WHERE role = 'client' AND created_at >= ?", d30),
    one('SELECT COUNT(DISTINCT user_id) n FROM login_events WHERE at >= ?', d7),
    one('SELECT COUNT(DISTINCT user_id) n FROM login_events WHERE at >= ?', d30),
    one('SELECT COUNT(*) total, COALESCE(SUM(canjeado), 0) canjeados FROM vales'),
    one('SELECT COUNT(*) total, COALESCE(SUM(publicado), 0) publicados FROM eventos'),
    one('SELECT COUNT(*) total, COALESCE(SUM(publicado), 0) publicados FROM testimonios'),
    env.DB.prepare("SELECT strftime('%Y-%m-%d', created_at, 'unixepoch') dia, COUNT(*) n FROM users WHERE role = 'client' AND created_at >= ? GROUP BY dia ORDER BY dia").bind(d30).all(),
    env.DB.prepare("SELECT strftime('%Y-%m-%d', at, 'unixepoch') dia, COUNT(*) n FROM login_events WHERE at >= ? GROUP BY dia ORDER BY dia").bind(d30).all(),
  ]);
  const estados = { pendiente: 0, aprobada: 0, rechazada: 0 };
  for (const r of byStatus.results) estados[r.status] = r.n;
  return json({
    clientes: { ...estados, total: estados.pendiente + estados.aprobada + estados.rechazada },
    registros: { dias7: reg7.n, dias30: reg30.n, porDia: regDay.results },
    inicios: { personas7: log7.n, personas30: log30.n, porDia: logDay.results },
    vales, eventos, testimonios: tests,
  });
}

// ---------- Sesión y rutas públicas ----------
function needSecrets(env) {
  if (!env.SESSION_SECRET || String(env.SESSION_SECRET).length < 32) {
    throw new HttpError(500, 'El servidor no está configurado (SESSION_SECRET).');
  }
}

const publicUser = (u) => u && ({ id: u.id, email: u.email, nombre: u.nombre, foto: u.foto, role: u.role, status: u.status });

async function currentUser(request, env) {
  needSecrets(env);
  const s = await readSessionData(env.SESSION_SECRET, cookieValue(request, COOKIE));
  if (!s) return null;
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(s.uid).first();
  return u && u.sesion === s.v ? u : null;
}

async function logout(request, env) {
  const u = env.SESSION_SECRET ? await currentUser(request, env).catch(() => null) : null;
  if (u) await env.DB.prepare('UPDATE users SET sesion = sesion + 1 WHERE id = ?').bind(u.id).run();
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
}

async function requireAdmin(request, env) {
  const u = await currentUser(request, env);
  if (!u) throw new HttpError(401, 'Inicia sesión para continuar.');
  // Se revisa la lista en cada solicitud: quitar un correo de ADMIN_EMAILS revoca el acceso de inmediato.
  if (u.role !== 'admin' || !adminEmails(env).includes(u.email)) throw new HttpError(403, 'No tienes permiso para administrar el sitio.');
  return u;
}

async function loginGoogle(request, env) {
  needSecrets(env);
  const { credential } = await readJson(request);
  let g;
  try {
    g = await verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID);
  } catch (e) {
    registro('login_rechazado', { motivo: e.message });
    throw new HttpError(401, 'No pudimos verificar tu cuenta de Google. Intenta de nuevo.');
  }
  const isAdmin = adminEmails(env).includes(g.email);
  const role = isAdmin ? 'admin' : 'client';
  const t = now();
  let u = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ?').bind(g.sub).first();
  if (!u) {
    const status = isAdmin ? 'aprobada' : 'pendiente';
    const r = await env.DB.prepare(
      'INSERT INTO users (google_sub, email, nombre, foto, role, status, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(g.sub, g.email, g.name, g.picture, role, status, t, t).run();
    u = { id: r.meta.last_row_id, google_sub: g.sub, email: g.email, nombre: g.name, foto: g.picture, role, status };
  } else {
    const status = isAdmin ? 'aprobada' : u.status;
    await env.DB.prepare(
      'UPDATE users SET email = ?, nombre = ?, foto = ?, role = ?, status = ?, last_login_at = ?, login_count = login_count + 1 WHERE id = ?'
    ).bind(g.email, g.name, g.picture, role, status, t, u.id).run();
    u = { ...u, email: g.email, nombre: g.name, foto: g.picture, role, status };
  }
  await env.DB.prepare('INSERT INTO login_events (user_id, at) VALUES (?, ?)').bind(u.id, t).run();
  registro('login', { usuario: u.id, rol: role });
  const token = await createSession(env.SESSION_SECRET, u.id, Date.now(), u.sesion || 0);
  return json({ user: publicUser(u) }, 200, { 'Set-Cookie': sessionCookie(token) });
}

async function publicConfig(env) {
  const [settings, ev, te, rec, art, srv] = await Promise.all([
    readSettings(env),
    env.DB.prepare('SELECT tipo, fecha, lugar, cupo FROM eventos WHERE publicado = 1 ORDER BY orden, id').all(),
    env.DB.prepare('SELECT texto, nombre, contexto FROM testimonios WHERE publicado = 1 AND permiso = 1 ORDER BY id DESC').all(),
    env.DB.prepare('SELECT titulo, descripcion, enlace FROM recursos WHERE publicado = 1 ORDER BY orden, id').all(),
    env.DB.prepare('SELECT id, titulo, resumen, fecha FROM articulos WHERE publicado = 1 ORDER BY id DESC LIMIT 20').all(),
    env.DB.prepare('SELECT COUNT(*) n FROM servicios WHERE publicado = 1').first(),
  ]);
  return json(
    { ...settings, eventos: ev.results, testimonios: te.results, recursos: rec.results, articulos: art.results, hayServicios: srv.n > 0, googleClientId: env.GOOGLE_CLIENT_ID || '' },
    200,
    { 'Cache-Control': 'public, max-age=30' }
  );
}

function checkOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin) throw new HttpError(403, 'Origen no permitido.');
}

async function handleApi(request, env, url) {
  const { pathname } = url;
  const method = request.method;
  // Stripe no manda Origin: su webhook se autentica con la firma.
  if (pathname === '/api/stripe/webhook' && method === 'POST') return webhook(request, env);
  if (method !== 'GET' && method !== 'HEAD') checkOrigin(request, url);
  await limitar(request, env, pathname);
  const pago = pathname.match(/^\/api\/public\/pago\/([0-9a-f]{48})$/);
  if (pago && method === 'GET') return verPago(env, pago[1]);
  if (pago && method === 'POST') return iniciarPago(env, pago[1], url.origin);

  if (pathname === '/api/public/config' && method === 'GET') return publicConfig(env);
  const art = pathname.match(/^\/api\/public\/articulos\/(\d+)$/);
  if (art && method === 'GET') {
    const row = await env.DB.prepare('SELECT id, titulo, resumen, cuerpo, fecha FROM articulos WHERE id = ? AND publicado = 1').bind(Number(art[1])).first();
    if (!row) throw new HttpError(404, 'No encontrado.');
    return json(row, 200, { 'Cache-Control': 'public, max-age=30' });
  }
  if (pathname === '/api/public/servicios' && method === 'GET') return serviciosPublicos(env);
  if (pathname === '/api/public/solicitudes' && method === 'POST') {
    // La sesión es opcional: sin ella la solicitud se guarda igual.
    const u = env.SESSION_SECRET ? await currentUser(request, env).catch(() => null) : null;
    return crearSolicitud(request, env, u ? u.id : null);
  }
  if (pathname === '/api/auth/google' && method === 'POST') return loginGoogle(request, env);
  if (pathname === '/api/auth/logout' && method === 'POST') return logout(request, env);
  if (pathname === '/api/me' && method === 'GET') return json({ user: publicUser(await currentUser(request, env)) });

  const cobro = pathname.match(/^\/api\/admin\/solicitudes\/(\d+)\/cobro$/);
  if (cobro && method === 'PUT') {
    const admin = await requireAdmin(request, env);
    registro('admin_cobro', { usuario: admin.id, ruta: pathname });
    return fijarCobro(request, env, Number(cobro[1]));
  }
  if (pathname === '/api/mis-solicitudes' && method === 'GET') {
    const u = await currentUser(request, env);
    if (!u) throw new HttpError(401, 'Inicia sesión para continuar.');
    return misSolicitudes(env, u.id);
  }

  const m = pathname.match(/^\/api\/admin\/([a-z]+)(?:\/(\d+))?$/);
  if (m) {
    const admin = await requireAdmin(request, env);
    if (method !== 'GET') registro('admin_cambio', { usuario: admin.id, method, ruta: pathname });
    const [, name, rawId] = m;
    const id = rawId ? Number(rawId) : null;
    if (Object.hasOwn(RESOURCES, name)) return crud(request, env, name, id);
    if (name === 'servicios') return adminServicios(request, env, id);
    if (name === 'solicitudes') return adminSolicitudes(request, env, id);
    if (name === 'users') return users(request, env, null, id);
    if (name === 'metrics' && method === 'GET') return metrics(env);
    if (name === 'ajustes' && !id) {
      if (method === 'GET') return json(await readSettings(env));
      if (method === 'PUT') return saveSettings(request, env);
    }
  }
  throw new HttpError(404, 'No encontrado.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await handleApi(request, env, url);
    } catch (e) {
      const donde = { method: request.method, ruta: rutaSegura(url.pathname) };
      if (e instanceof HttpError) {
        if ([401, 403, 413, 429].includes(e.status)) registro('rechazado', { ...donde, estado: e.status });
        return json({ error: e.message }, e.status);
      }
      console.error(JSON.stringify({ evento: 'error_interno', ...donde }), e);
      return json({ error: 'Error interno del servidor.' }, 500);
    }
  },
};
