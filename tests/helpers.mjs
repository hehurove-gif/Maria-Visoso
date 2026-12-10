// D1 simulada con node:sqlite para probar el Worker completo sin red.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import worker from '../src/index.js';
import { createSession } from '../src/auth.js';

export const SECRET = 'x'.repeat(40);
export const ORIGIN = 'https://sitio.test';

function d1(db) {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...args) ?? null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() {
      const r = db.prepare(sql).run(...args);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
  });
  return { prepare: (sql) => stmt(sql), batch: async (l) => Promise.all(l.map((s) => s.run())) };
}

export async function crear(extra = {}) {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  db.exec(`INSERT INTO users (google_sub,email,nombre,role,status,created_at,last_login_at) VALUES
    ('a','mari@example.com','Mari','admin','aprobada',1,1), ('c','cli@example.com','Cliente','client','pendiente',1,1)`);
  const env = { DB: d1(db), SESSION_SECRET: SECRET, ADMIN_EMAILS: 'mari@example.com', ...extra };
  const cookies = { admin: await createSession(SECRET, 1), cliente: await createSession(SECRET, 2) };
  const call = async (path, { method = 'GET', como, body, headers = {}, raw } = {}) => {
    const h = { Origin: ORIGIN, ...headers };
    if (como) h.Cookie = 'mv_session=' + cookies[como];
    const res = await worker.fetch(new Request(ORIGIN + path, { method, headers: h, body: raw ?? (body ? JSON.stringify(body) : undefined) }), env);
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  return { db, env, call };
}

export const SERVICIO = {
  titulo: 'Proceso', publico: 'personas', precio_base: 1000, personalizable: true, publicado: true,
  grupos: [{ nombre: 'Modalidad', tipo: 'uno', obligatorio: true, opciones: [{ nombre: 'En línea', precio: 0, porcentaje: 0, marcada: true }] }],
};
export const SOLICITUD = (servicioId, extra) => ({
  servicioId, nombre: 'Ana', contacto: 'ana@example.com', seleccion: [{ grupo: 'Modalidad', opciones: ['En línea'] }], ...extra,
});
