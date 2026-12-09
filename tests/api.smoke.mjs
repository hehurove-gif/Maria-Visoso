// Prueba de humo contra `wrangler dev` (puerto 8799) con D1 local.
// Uso: ver docs/ADMIN.md ("Probar en local").
import assert from 'node:assert/strict';
import { createSession } from '../src/auth.js';

const BASE = 'http://localhost:8799';
const SECRET = process.env.SESSION_SECRET;
const cookie = (t) => ({ Cookie: `mv_session=${t}`, Origin: BASE, 'Content-Type': 'application/json' });
const call = async (path, { method = 'GET', headers = {}, body } = {}) => {
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

const admin = cookie(await createSession(SECRET, 1));    // mari@example.com (admin)
const client = cookie(await createSession(SECRET, 2));   // cliente pendiente
const anon = { Origin: BASE, 'Content-Type': 'application/json' };

// Sin sesión / sin permiso
assert.equal((await call('/api/admin/eventos', { headers: anon })).status, 401);
assert.equal((await call('/api/admin/eventos', { headers: client })).status, 403);
assert.equal((await call('/api/me', { headers: anon })).data.user, null);
assert.equal((await call('/api/me', { headers: client })).data.user.status, 'pendiente');

// CSRF: POST sin Origin válido
assert.equal((await call('/api/admin/eventos', { method: 'POST', headers: { ...admin, Origin: 'https://evil.example' }, body: { tipo: 'x', fecha: 'y' } })).status, 403);

// Eventos
let r = await call('/api/admin/eventos', { method: 'POST', headers: admin, body: { tipo: 'Círculo de Palabra', fecha: 'Sábado 17 de enero, 10:00', lugar: 'En línea', cupo: '12 lugares', publicado: true } });
assert.equal(r.status, 201); const evId = r.data.id;
assert.equal((await call('/api/admin/eventos', { method: 'POST', headers: admin, body: { tipo: '' , fecha: 'x' } })).status, 400);
assert.equal((await call('/api/public/config')).data.eventos.length, 1);
assert.equal((await call(`/api/admin/eventos/${evId}`, { method: 'PATCH', headers: admin, body: { publicado: false } })).status, 200);
assert.equal((await call('/api/public/config')).data.eventos.length, 0);

// Testimonio: no se publica sin permiso
r = await call('/api/admin/testimonios', { method: 'POST', headers: admin, body: { texto: 'Me cambió la vida', nombre: 'Ana' } });
assert.equal(r.status, 201); const teId = r.data.id;
r = await call(`/api/admin/testimonios/${teId}`, { method: 'PATCH', headers: admin, body: { publicado: true } });
assert.equal(r.status, 400);
assert.equal((await call(`/api/admin/testimonios/${teId}`, { method: 'PATCH', headers: admin, body: { permiso: true, publicado: true } })).status, 200);
assert.equal((await call('/api/public/config')).data.testimonios.length, 1);

// Vales
r = await call('/api/admin/vales', { method: 'POST', headers: admin, body: { servicio: 'Círculo de palabra', comprador: 'Luis' } });
assert.equal(r.status, 201); assert.match(r.data.codigo, /^[A-Z2-9]{8}$/);
const valeId = r.data.id;
assert.equal((await call(`/api/admin/vales/${valeId}`, { method: 'PATCH', headers: admin, body: { canjeado: true } })).status, 200);

// Ajustes
assert.equal((await call('/api/admin/ajustes', { method: 'PUT', headers: admin, body: { whatsapp: '+52 55 1234 5678', libroUrl: 'https://a.co/d/x', pagosActivos: true } })).status, 200);
assert.equal((await call('/api/admin/ajustes', { method: 'PUT', headers: admin, body: { libroUrl: 'javascript:alert(1)' } })).status, 400);
const cfg = (await call('/api/public/config')).data;
assert.equal(cfg.whatsapp, '525512345678'); assert.equal(cfg.pagosActivos, true);

// Clientes
r = await call('/api/admin/users', { headers: admin });
assert.equal(r.data.items.length, 2);
assert.equal((await call('/api/admin/users/2', { method: 'PATCH', headers: admin, body: { status: 'aprobada' } })).status, 200);
assert.equal((await call('/api/me', { headers: client })).data.user.status, 'aprobada');
assert.equal((await call('/api/admin/users/2', { method: 'PATCH', headers: admin, body: { status: 'hack' } })).status, 400);
assert.equal((await call('/api/admin/users/1', { method: 'PATCH', headers: admin, body: { status: 'rechazada' } })).status, 400);

// Recursos gratuitos
assert.equal((await call('/api/admin/recursos', { method: 'POST', headers: admin, body: { titulo: 'Guía', enlace: 'javascript:alert(1)' } })).status, 400);
r = await call('/api/admin/recursos', { method: 'POST', headers: admin, body: { titulo: 'Guía de respiración', descripcion: 'PDF', enlace: 'https://example.com/guia.pdf', publicado: true } });
assert.equal(r.status, 201); const recId = r.data.id;
assert.equal((await call('/api/public/config')).data.recursos.length, 1);

// Blog
r = await call('/api/admin/articulos', { method: 'POST', headers: admin, body: { titulo: 'Primer artículo', resumen: 'Resumen', cuerpo: 'Párrafo uno.\n\nPárrafo dos.', fecha: '9 de diciembre de 2026' } });
assert.equal(r.status, 201); const arId = r.data.id;
assert.equal((await call(`/api/public/articulos/${arId}`)).status, 404);          // sin publicar
assert.equal((await call(`/api/admin/articulos/${arId}`, { method: 'PATCH', headers: admin, body: { publicado: true } })).status, 200);
const lista = (await call('/api/public/config')).data.articulos;
assert.equal(lista.length, 1); assert.equal(lista[0].cuerpo, undefined);
assert.match((await call(`/api/public/articulos/${arId}`)).data.cuerpo, /Párrafo dos/);
const largo = 'x'.repeat(20001);
assert.equal((await call('/api/admin/articulos', { method: 'POST', headers: admin, body: { titulo: 't', cuerpo: largo } })).status, 400);

// Sobre mí
assert.equal((await call('/api/admin/ajustes', { method: 'PUT', headers: admin, body: { sobreMi: 'Hola, soy María.' } })).status, 200);
assert.equal((await call('/api/public/config')).data.sobreMi, 'Hola, soy María.');
assert.equal((await call('/api/admin/ajustes', { method: 'PUT', headers: admin, body: { sobreMi: 'y'.repeat(1501) } })).status, 400);
assert.equal((await call('/api/admin/recursos', { headers: client })).status, 403);

// Métricas
const m = (await call('/api/admin/metrics', { headers: admin })).data;
assert.equal(m.clientes.total, 1); assert.equal(m.clientes.aprobada, 1);
assert.equal(m.vales.canjeados, 1); assert.equal(m.testimonios.publicados, 1);

// Borrados
for (const [p, id] of [['eventos', evId], ['testimonios', teId], ['vales', valeId], ['recursos', recId], ['articulos', arId]]) {
  assert.equal((await call(`/api/admin/${p}/${id}`, { method: 'DELETE', headers: admin })).status, 200);
  assert.equal((await call(`/api/admin/${p}/${id}`, { method: 'DELETE', headers: admin })).status, 404);
}
assert.equal((await call('/api/admin/users/2', { method: 'DELETE', headers: admin })).status, 200);

// Login con token falso
assert.equal((await call('/api/auth/google', { method: 'POST', headers: anon, body: { credential: 'a.b.c' } })).status, 401);

console.log('API OK');
