// Simulación de sesiones completas y flujos alternos contra wrangler dev (puerto 8799).
// Uso: NODE_PATH=... node sim.mjs [filtro]   → imprime PASS/FAIL y guarda /tmp/sim-results.json
import { chromium } from '/home/claude/.npm-global/lib/node_modules/playwright/index.mjs';
import { createSession } from '/home/claude/maria-visoso/src/auth.js';
import { writeFileSync } from 'node:fs';

const BASE = 'http://localhost:8799';
const SECRET = 'simulacion-simulacion-simulacion-simulacion-1234';
const FILTRO = process.argv[2] || '';
const adminCookie = await createSession(SECRET, 1);
let clientCookie = await createSession(SECRET, 2);

const results = [];
const rec = (area, name, ok, detail = '') => {
  results.push({ area, name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${area}] ${name}${detail ? ' — ' + detail : ''}`);
};

// ---------- API directa (para sembrar datos) ----------
const api = async (path, { method = 'GET', cookie, body } = {}) => {
  const r = await fetch(BASE + path, {
    method,
    headers: { Origin: BASE, 'Content-Type': 'application/json', ...(cookie ? { Cookie: 'mv_session=' + cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const A = (path, o = {}) => api(path, { ...o, cookie: adminCookie });

// ---------- Siembra ----------
const g = (nombre, tipo, obligatorio, opciones) => ({ nombre, tipo, obligatorio, opciones: opciones.map(([n, precio = 0, porcentaje = 0, marcada = false]) => ({ nombre: n, precio, porcentaje, marcada })) });
async function sembrar() {
  const prev = await A('/api/admin/servicios');
  for (const s of prev.data.items) await A('/api/admin/servicios/' + s.id, { method: 'DELETE' });
  const mk = async (b) => (await A('/api/admin/servicios', { method: 'POST', body: b })).data.id;
  const ids = {};
  ids.proceso = await mk({ titulo: 'Proceso 1 a 1', descripcion: '12 sesiones', publico: 'personas', precio_base: 1500, personalizable: true, publicado: true, orden: 1,
    grupos: [g('Modalidad', 'uno', true, [['En línea', 0, 0, true], ['Presencial', 0, 100]]), g('Extras', 'varios', false, [['Libro firmado', 350]]), g('Acompañamiento', 'varios', true, [['Chat', 200], ['Llamada', 300]])] });
  ids.taller = await mk({ titulo: 'Taller express', descripcion: 'Paquete listo', publico: 'personas', precio_base: 800, personalizable: false, publicado: true, orden: 2,
    grupos: [g('Incluye', 'uno', true, [['3 horas', 0, 0, true]])] });
  ids.consultoria = await mk({ titulo: 'Consultoría de equipo', publico: 'organizaciones', precio_base: null, personalizable: true, publicado: true, orden: 3,
    grupos: [g('Tamaño', 'uno', true, [['Hasta 10', 0, 0, true], ['Más de 10', 500]])] });
  await A('/api/admin/ajustes', { method: 'PUT', body: { whatsapp: '525578445885', libroUrl: 'https://a.co/d/00W82Vzi', pagosActivos: true } });
  // Artículo con intento de XSS en el título
  await A('/api/admin/articulos', { method: 'POST', body: { titulo: '<img src=x onerror="window.__xss=1">Hola', resumen: 'Resumen <b>x</b>', cuerpo: 'Primer párrafo.\n\nSegundo <script>window.__xss=2</script>', fecha: '1 de enero', publicado: true } });
  return ids;
}
const ids = await sembrar();
let contador = 0;
const unico = () => `sim${Date.now()}${++contador}@ejemplo.com`;

// ---------- Navegador ----------
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const waReqs = [];
const GSI = `window.google={accounts:{id:{initialize(o){window.__gcb=o.callback},renderButton(el){const b=document.createElement('button');b.id='fake-google';b.type='button';b.textContent='Continuar con Google';b.onclick=()=>window.__gcb({credential:'fake'});el.append(b)}}}};`;

async function contexto({ viewport = { width: 1280, height: 800 }, cookie, reducedMotion } = {}) {
  const ctx = await browser.newContext({ viewport, reducedMotion: reducedMotion ? 'reduce' : 'no-preference', locale: 'es-MX' });
  if (cookie) await ctx.addCookies([{ name: 'mv_session', value: cookie, url: BASE }]);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route(/wa\.me/, (r) => { waReqs.push(decodeURIComponent(r.request().url())); r.fulfill({ body: 'ok', contentType: 'text/html' }); });
  await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ body: GSI, contentType: 'application/javascript' }));
  return ctx;
}
async function pagina(ctx, area) {
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_ABORTED/.test(m.text())) p.errs.push('console: ' + m.text()); });
  p.area = area;
  return p;
}
const txt = async (p, sel) => (await p.locator(sel).first().textContent({ timeout: 2500 }).catch(() => null))?.trim() ?? null;
const visible = (p, sel) => p.locator(sel).first().isVisible().catch(() => false);
const sinErrores = (p, nombre) => rec(p.area, `${nombre}: sin errores de JS en consola`, p.errs.length === 0, p.errs.join(' | '));
const sinDesborde = async (p, nombre) => {
  const w = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  rec(p.area, `${nombre}: sin desborde horizontal`, w[0] <= w[1], `${w[0]} > ${w[1]}`);
};
const deseado = (nombre) => !FILTRO || nombre.includes(FILTRO);

// =====================================================================
async function landing() {
  const ctx = await contexto();
  const p = await pagina(ctx, 'landing');
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  sinErrores(p, 'carga');
  const f = '#form-agenda';
  const enviar = async () => { const n = waReqs.length; await p.click(f + ' button[type=submit]'); await p.waitForTimeout(400); return waReqs.length - n; };

  // Flujo feliz
  await p.fill(f + ' [name=nombre]', 'Ana López');
  await p.selectOption(f + ' [name=servicio]', 'Círculo de palabra');
  await p.fill(f + ' [name=horarios]', 'martes por la tarde');
  let n = await enviar();
  rec('landing', 'agenda: flujo feliz abre WhatsApp con nombre y horarios', n === 1 && /Ana López/.test(waReqs.at(-1)) && /martes por la tarde/.test(waReqs.at(-1)));

  // Nombre vacío / solo espacios
  for (const v of ['', '    ']) {
    await p.fill(f + ' [name=nombre]', v);
    n = await enviar();
    const e = await txt(p, '#form-error');
    rec('landing', `agenda: nombre ${v ? 'con espacios' : 'vacío'} muestra error y no abre WhatsApp`, n === 0 && !!e, `error="${e}"`);
  }
  rec('landing', 'agenda: el campo con error queda marcado aria-invalid', (await p.getAttribute(f + ' [name=nombre]', 'aria-invalid')) === 'true');
  await p.type(f + ' [name=nombre]', 'A');
  rec('landing', 'agenda: el error desaparece al corregir', !(await txt(p, '#form-error')));

  // Límites de longitud
  rec('landing', 'agenda: nombre tiene maxlength', !!(await p.getAttribute(f + ' [name=nombre]', 'maxlength')));
  rec('landing', 'agenda: horarios tiene maxlength', !!(await p.getAttribute(f + ' [name=horarios]', 'maxlength')));

  // Doble clic
  await p.fill(f + ' [name=nombre]', 'Doble Clic');
  const antes = waReqs.length;
  await p.dblclick(f + ' button[type=submit]');
  await p.waitForTimeout(500);
  rec('landing', 'agenda: doble clic abre una sola ventana', waReqs.length - antes <= 1, `ventanas=${waReqs.length - antes}`);

  // Ventana bloqueada por el navegador
  await p.evaluate(() => { window.__open = window.open; window.open = () => null; });
  await p.waitForTimeout(1500);
  await p.fill(f + ' [name=nombre]', 'Bloqueado');
  await p.click(f + ' button[type=submit]');
  await p.waitForTimeout(300);
  const eb = await txt(p, '#form-error');
  rec('landing', 'agenda: si el navegador bloquea la ventana, se avisa con un enlace', !!eb, `error="${eb}"`);
  await p.evaluate(() => { window.open = window.__open; });

  // Enter en el nombre envía
  await p.waitForTimeout(1500);
  await p.fill(f + ' [name=nombre]', 'Con Enter');
  const a0 = waReqs.length;
  await p.press(f + ' [name=nombre]', 'Enter');
  await p.waitForTimeout(400);
  rec('landing', 'agenda: Enter en el nombre envía el formulario', waReqs.length - a0 === 1);

  // Regalo
  const r = '#form-regalo';
  const r0 = waReqs.length;
  await p.fill(r + ' [name=quien]', '   ');
  await p.click(r + ' button[type=submit]');
  await p.waitForTimeout(300);
  const msgR = await p.evaluate(() => document.querySelector('#form-regalo .error, #form-regalo [role=alert]')?.textContent?.trim() || '');
  rec('landing', 'regalo: nombre vacío muestra un mensaje (no solo foco)', waReqs.length === r0 && !!msgR, `mensaje="${msgR}"`);
  await p.fill(r + ' [name=quien]', 'Luis');
  await p.click(r + ' button[type=submit]');
  await p.waitForTimeout(300);
  rec('landing', 'regalo: flujo feliz abre WhatsApp', waReqs.length - r0 === 1 && /Luis/.test(waReqs.at(-1)));
  rec('landing', 'regalo: nombre tiene maxlength', !!(await p.getAttribute(r + ' [name=quien]', 'maxlength')));

  // Botones que preseleccionan servicio
  await p.click('a[data-servicio="Proceso 1 a 1 (12 sesiones)"]');
  rec('landing', 'preselección: "Quiero empezar mi proceso" elige el proceso 1 a 1', (await p.inputValue('#servicio')) === 'Proceso 1 a 1 (12 sesiones)');
  await p.click('a[data-servicio="Consultoría u organización"]');
  rec('landing', 'preselección: "Platicar sobre mi equipo" elige consultoría', (await p.inputValue('#servicio')) === 'Consultoría u organización');

  // Enlaces del menú existen
  const rotos = await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')).filter((h) => h.length > 1 && !document.querySelector(h)));
  rec('landing', 'menú: todos los anclajes apuntan a una sección', rotos.length === 0, rotos.join(','));
  rec('landing', 'libro: enlace a Amazon con https y rel noopener', await p.evaluate(() => { const a = document.querySelector('#libro-link'); return a.href.startsWith('https://') && a.rel.includes('noopener'); }));
  rec('landing', 'ver-servicios visible cuando hay servicios publicados', await visible(p, '.ver-servicios'));
  sinErrores(p, 'después de interactuar');
  await ctx.close();

  // --- Config remota defectuosa ---
  const variantes = [
    ['libro vacío en la config remota', { libroUrl: '' }, async (q) => {
      const h = await q.evaluate(() => { const a = document.querySelector('#libro-link'); return { href: a.getAttribute('href'), oculto: a.hidden || getComputedStyle(a).display === 'none' }; });
      rec('landing', 'libro vacío: el botón se oculta (no abre una pestaña en blanco)', h.oculto || (h.href && h.href !== '#'), `href=${h.href}`);
    }],
    ['whatsapp vacío en la config remota', { whatsapp: '' }, async (q) => {
      const h = await q.evaluate(() => document.querySelector('#eventos a')?.href || '');
      rec('landing', 'whatsapp vacío: se usa el número de respaldo', /wa\.me\/\d{10,}/.test(h), h);
    }],
  ];
  for (const [nombre, extra, chequeo] of variantes) {
    const c = await contexto();
    await c.route('**/api/public/config', (rt) => rt.fulfill({ json: { eventos: [], testimonios: [], recursos: [], articulos: [], ...extra } }));
    const q = await pagina(c, 'landing');
    await q.goto(BASE + '/', { waitUntil: 'networkidle' });
    await chequeo(q);
    sinErrores(q, nombre);
    await c.close();
  }
  // API caída: la landing sigue funcionando con el respaldo
  const c2 = await contexto();
  await c2.route('**/api/public/config', (rt) => rt.abort());
  const q2 = await pagina(c2, 'landing');
  await q2.goto(BASE + '/', { waitUntil: 'networkidle' });
  rec('landing', 'API caída: la landing sigue usable (agenda y libro)', (await visible(q2, '#form-agenda')) && (await q2.evaluate(() => document.querySelector('#libro-link').href.startsWith('https://a.co'))));
  sinErrores(q2, 'API caída');
  await c2.close();

  // Móvil
  const cm = await contexto({ viewport: { width: 375, height: 700 } });
  const pm = await pagina(cm, 'landing');
  await pm.goto(BASE + '/', { waitUntil: 'networkidle' });
  await sinDesborde(pm, 'móvil 375');
  const chicos = await pm.evaluate(() => [...document.querySelectorAll('.top nav a')].filter((a) => a.offsetParent && a.getBoundingClientRect().height < 40).length);
  rec('landing', 'móvil: enlaces del menú de al menos 40 px de alto', chicos === 0, `${chicos} enlaces más bajos que 40 px`);
  await cm.close();
}

// =====================================================================
async function servicios() {
  const ctx = await contexto();
  const p = await pagina(ctx, 'servicios');
  const posts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/public/solicitudes')) posts.push(r.postData()); });
  await p.goto(BASE + '/servicios/', { waitUntil: 'networkidle' });
  rec('servicios', 'lista personas: 2 tarjetas', (await p.locator('.opciones button').count()) === 2);
  await p.click('.publicos button[data-p=organizaciones]');
  rec('servicios', 'pestaña organizaciones: 1 tarjeta', (await p.locator('.opciones button').count()) === 1);
  await p.click('.publicos button[data-p=personas]');
  const proceso = p.locator('.opciones button', { hasText: 'Proceso 1 a 1' });
  await proceso.click();
  rec('servicios', 'tarjeta elegida queda aria-pressed=true', (await proceso.getAttribute('aria-pressed')) === 'true');
  const total = () => txt(p, '.armador-total');
  rec('servicios', 'total inicial calcula con lo marcado (falta elegir acompañamiento)', /Falta elegir/.test((await total()) || ''), await total());
  await p.check('.armador input[value="Chat"]');
  rec('servicios', 'total con Chat = $1,700', /1,700/.test((await total()) || ''), await total());
  await p.check('.armador input[value="Presencial"]');
  rec('servicios', 'total presencial (+100%) = $3,200', /3,200/.test((await total()) || ''), await total());

  // Validaciones en el front
  const f = 'form.card';
  const enviar = async () => { const n = posts.length; await p.click(f + ' button[type=submit]'); await p.waitForTimeout(500); return posts.length - n; };
  await p.uncheck('.armador input[value="Chat"]');
  await p.fill(f + ' [name=nombre]', 'Ana');
  await p.fill(f + ' [name=contacto]', 'ana@ejemplo.com');
  let n = await enviar();
  rec('servicios', 'grupo obligatorio sin elegir: el front bloquea el envío y lo explica', n === 0 && /Acompañamiento/.test((await txt(p, f + ' .error')) || ''), `posts=${n} error="${await txt(p, f + ' .error')}"`);
  await p.check('.armador input[value="Chat"]');

  await p.fill(f + ' [name=nombre]', '   ');
  n = await enviar();
  rec('servicios', 'nombre solo espacios: el front lo rechaza', n === 0, `posts=${n}`);
  await p.fill(f + ' [name=nombre]', 'Ana');
  for (const malo of ['hola', '12345', 'ana@', '555-12']) {
    await p.fill(f + ' [name=contacto]', malo);
    n = await enviar();
    rec('servicios', `contacto "${malo}": el front lo rechaza sin viajar al servidor`, n === 0, `posts=${n}`);
  }
  rec('servicios', 'cambiar de servicio conserva lo escrito', await (async () => {
    await p.fill(f + ' [name=contacto]', '5512345678');
    await p.locator('.opciones button', { hasText: 'Taller express' }).click();
    const v = await p.inputValue('form.card [name=nombre]');
    await proceso.click();
    return v === 'Ana';
  })());

  // Sin red
  await p.fill(f + ' [name=nombre]', 'Ana');
  await p.fill(f + ' [name=contacto]', unico());
  await p.check('.armador input[value="Chat"]');
  await p.route('**/api/public/solicitudes', (r) => r.abort());
  await enviar();
  const eRed = await txt(p, f + ' .error');
  rec('servicios', 'sin red: mensaje en español y botón disponible', !!eRed && !/Failed to fetch|NetworkError/i.test(eRed) && !(await p.locator(f + ' button[type=submit]').isDisabled()), `error="${eRed}"`);
  await p.unroute('**/api/public/solicitudes');

  // Error 500 y 429
  await p.route('**/api/public/solicitudes', (r) => r.fulfill({ status: 500, body: '<html>Boom</html>', contentType: 'text/html' }));
  await enviar();
  rec('servicios', 'error 500 sin JSON: muestra mensaje genérico en español', /No se pudo|Intenta/.test((await txt(p, f + ' .error')) || ''), await txt(p, f + ' .error'));
  await p.unroute('**/api/public/solicitudes');
  await p.route('**/api/public/solicitudes', (r) => r.fulfill({ status: 429, json: { error: 'Recibimos varias solicitudes seguidas. Escríbenos por WhatsApp o intenta más tarde.' } }));
  await enviar();
  rec('servicios', 'error 429: muestra el mensaje del servidor', /varias solicitudes/.test((await txt(p, f + ' .error')) || ''));
  await p.unroute('**/api/public/solicitudes');

  // Flujo feliz
  await p.fill(f + ' [name=contacto]', unico());
  n = await enviar();
  const ok = await txt(p, 'form.card h3');
  rec('servicios', 'envío feliz: confirmación y botón de WhatsApp', n === 1 && /Recibimos/.test(ok || '') && (await visible(p, 'form.card a.btn')), `h3="${ok}"`);
  const foco = await p.evaluate(() => document.activeElement?.tagName);
  rec('servicios', 'tras enviar, el foco queda en la confirmación (lector de pantalla)', foco !== 'BODY', `foco=${foco}`);

  // Servicio eliminado mientras la persona llenaba el formulario
  await p.reload({ waitUntil: 'networkidle' });
  await p.locator('.opciones button', { hasText: 'Taller express' }).click();
  await p.fill(f + ' [name=nombre]', 'Ana');
  await p.fill(f + ' [name=contacto]', unico());
  await A('/api/admin/servicios/' + ids.taller, { method: 'DELETE' });
  await enviar();
  rec('servicios', 'servicio retirado durante el llenado: avisa con claridad', /ya no está disponible/.test((await txt(p, f + ' .error')) || ''), await txt(p, f + ' .error'));
  sinErrores(p, 'flujo completo');
  await ctx.close();
  await sembrar().then((x) => Object.assign(ids, x));

  // Lista vacía y caída
  const c2 = await contexto();
  const q = await pagina(c2, 'servicios');
  await q.route('**/api/public/servicios', (r) => r.fulfill({ json: { items: [] } }));
  await q.goto(BASE + '/servicios/', { waitUntil: 'networkidle' });
  rec('servicios', 'sin servicios: ofrece WhatsApp', /Estamos preparando/.test((await txt(q, '#vista')) || ''));
  const q2 = await pagina(c2, 'servicios');
  await q2.route('**/api/public/servicios', (r) => r.fulfill({ status: 500, json: {} }));
  await q2.goto(BASE + '/servicios/', { waitUntil: 'networkidle' });
  rec('servicios', 'API de servicios caída: mensaje claro', /No pudimos cargar/.test((await txt(q2, '#vista')) || ''));
  await c2.close();
  const cm = await contexto({ viewport: { width: 375, height: 700 } });
  const pm = await pagina(cm, 'servicios');
  await pm.goto(BASE + '/servicios/', { waitUntil: 'networkidle' });
  await pm.locator('.opciones button').first().click();
  await sinDesborde(pm, 'móvil 375');
  await cm.close();
}

// =====================================================================
async function cuenta() {
  // Solicitud del cliente con cobro, para ver "Pagar"
  const sol = await api('/api/public/solicitudes', { method: 'POST', cookie: clientCookie, body: { servicioId: ids.proceso, nombre: 'Cliente Prueba', contacto: unico(), seleccion: [{ grupo: 'Modalidad', opciones: ['En línea'] }, { grupo: 'Extras', opciones: [] }, { grupo: 'Acompañamiento', opciones: ['Chat'] }] } });
  const lista = (await A('/api/admin/solicitudes')).data.items;
  const mia = lista.find((s) => s.user_id === 2) || lista[0];
  await A(`/api/admin/solicitudes/${mia.id}/cobro`, { method: 'PUT', body: { monto: 1700 } });

  const ctx = await contexto();
  const p = await pagina(ctx, 'cuenta');
  await ctx.route('**/api/auth/google', async (r) => {
    await ctx.addCookies([{ name: 'mv_session', value: clientCookie, url: BASE }]);
    r.fulfill({ json: { user: { id: 2, email: 'cli@example.com', nombre: 'Cliente Prueba', foto: '', role: 'client', status: 'pendiente' } } });
  });
  await p.goto(BASE + '/cuenta/', { waitUntil: 'networkidle' });
  rec('cuenta', 'anónimo: se ofrece el botón de Google', await visible(p, '#fake-google'));
  await p.click('#fake-google');
  await p.waitForSelector('.status', { timeout: 4000 }).catch(() => {});
  rec('cuenta', 'login: muestra estado "En revisión"', /En revisión/.test((await txt(p, '.status')) || ''));
  await p.waitForSelector('.solicitudes', { timeout: 4000 }).catch(() => {});
  rec('cuenta', 'login: lista la solicitud con botón Pagar', await visible(p, '.solicitudes a[href*="/pagar/?s="]'), (await txt(p, '#vista')) || '');
  await p.click('.linklike');
  await p.waitForSelector('#gbtn', { timeout: 3000 }).catch(() => {});
  rec('cuenta', 'cerrar sesión: vuelve a la pantalla de entrada', await visible(p, '#gbtn'));
  clientCookie = await createSession(SECRET, 2, Date.now(), 1); // el logout revoca las sesiones anteriores
  sinErrores(p, 'flujo de login/logout');

  // Sesión vencida con la página abierta
  await ctx.addCookies([{ name: 'mv_session', value: clientCookie, url: BASE }]);
  await p.reload({ waitUntil: 'networkidle' });
  await ctx.clearCookies();
  await p.evaluate(() => MV.api('/api/mis-solicitudes').catch(() => 0));
  const q2 = await pagina(ctx, 'cuenta');
  await q2.route('**/api/mis-solicitudes', (r) => r.fulfill({ status: 401, json: { error: 'Inicia sesión.' } }));
  await ctx.addCookies([{ name: 'mv_session', value: clientCookie, url: BASE }]);
  await q2.goto(BASE + '/cuenta/', { waitUntil: 'networkidle' });
  const msg = (await txt(q2, '#vista')) || '';
  rec('cuenta', 'sesión vencida al listar solicitudes: ofrece volver a entrar', /Inicia sesión|Entrar|Google/i.test(msg) && (await visible(q2, '#gbtn, #fake-google')), msg.slice(0, 120));
  await ctx.close();

  // Google no carga
  const c3 = await contexto();
  await c3.route('https://accounts.google.com/gsi/client', (r) => r.abort());
  const p3 = await pagina(c3, 'cuenta');
  await p3.goto(BASE + '/cuenta/', { waitUntil: 'networkidle' });
  rec('cuenta', 'Google bloqueado (adblock): explica qué hacer', /No se pudo cargar/.test((await txt(p3, '.error')) || ''), await txt(p3, '.error'));
  const c4 = await contexto();
  await c4.route('**/api/auth/google', (r) => r.fulfill({ status: 401, json: { error: 'Tu cuenta de Google no está verificada.' } }));
  const p4 = await pagina(c4, 'cuenta');
  await p4.goto(BASE + '/cuenta/', { waitUntil: 'networkidle' });
  await p4.click('#fake-google');
  await p4.waitForTimeout(400);
  rec('cuenta', 'login rechazado por el servidor: muestra el motivo', /no está verificada/.test((await txt(p4, '.error')) || ''));
  const c5 = await contexto();
  await c5.route('**/api/me', (r) => r.abort());
  const p5 = await pagina(c5, 'cuenta');
  await p5.goto(BASE + '/cuenta/', { waitUntil: 'networkidle' });
  rec('cuenta', '/api/me caído: cae a la pantalla de entrada sin romperse', await visible(p5, '#gbtn'));
  sinErrores(p5, '/api/me caído');
  await c3.close(); await c4.close(); await c5.close();
  const cm = await contexto({ viewport: { width: 375, height: 700 }, cookie: clientCookie });
  const pm = await pagina(cm, 'cuenta');
  await pm.goto(BASE + '/cuenta/', { waitUntil: 'networkidle' });
  await sinDesborde(pm, 'móvil 375');
  await cm.close();
}

// =====================================================================
async function pagar() {
  const lista = (await A('/api/admin/solicitudes')).data.items;
  const conToken = lista.find((s) => s.token);
  const ctx = await contexto();
  const p = await pagina(ctx, 'pagar');
  await p.goto(BASE + '/pagar/?s=zzz', { waitUntil: 'networkidle' });
  rec('pagar', 'token mal formado: mensaje claro y enlace de regreso', /no es válido/.test((await txt(p, '#vista')) || '') && (await visible(p, '#vista a')));
  await p.goto(BASE + '/pagar/?s=' + 'a'.repeat(48), { waitUntil: 'networkidle' });
  rec('pagar', 'token inexistente: mensaje del servidor', ((await txt(p, '#vista')) || '').length > 5, await txt(p, '#vista'));
  await p.goto(BASE + '/pagar/', { waitUntil: 'networkidle' });
  rec('pagar', 'sin token: mensaje claro', /no es válido/.test((await txt(p, '#vista')) || ''));

  if (conToken) {
    const url = BASE + '/pagar/?s=' + conToken.token;
    await p.goto(url, { waitUntil: 'networkidle' });
    rec('pagar', 'link válido: muestra servicio, monto y botón de pago', /Proceso/.test((await txt(p, '#vista')) || '') && (await visible(p, '#vista button')), (await txt(p, '#vista')) || '');
    // Stripe simulado
    await p.route('**/api/public/pago/*', (r) => r.request().method() === 'POST' ? r.fulfill({ json: { url: BASE + '/pagar/?s=' + conToken.token + '&regreso=1' } }) : r.continue());
    await Promise.all([p.waitForURL(/regreso=1/), p.click('#vista button')]);
    await p.waitForLoadState('networkidle');
    rec('pagar', 'regreso de Stripe: indica que confirma el pago', /confirmando/.test((await txt(p, '#vista')) || ''), (await txt(p, '#vista')) || '');
    await p.unroute('**/api/public/pago/*');

    // Sin red al pagar
    await p.goto(url, { waitUntil: 'networkidle' });
    await p.route('**/api/public/pago/*', (r) => r.request().method() === 'POST' ? r.abort() : r.continue());
    await p.click('#vista button');
    await p.waitForTimeout(500);
    const e = await txt(p, '#vista .error');
    rec('pagar', 'sin red al pagar: mensaje en español y se puede reintentar', !!e && !/Failed to fetch/i.test(e) && !(await p.locator('#vista button').first().isDisabled()), `error="${e}"`);
    await p.unroute('**/api/public/pago/*');
    // Doble clic en pagar
    let posts = 0;
    await p.route('**/api/public/pago/*', (r) => { if (r.request().method() === 'POST') { posts++; return r.fulfill({ json: { url: BASE + '/pagar/?s=' + conToken.token + '&regreso=1' } }); } return r.continue(); });
    await p.goto(url, { waitUntil: 'networkidle' });
    await p.dblclick('#vista button').catch(() => {});
    await p.waitForTimeout(500);
    rec('pagar', 'doble clic en pagar crea una sola sesión de cobro', posts <= 1, `POST=${posts}`);
    await p.unroute('**/api/public/pago/*');
    // Pago ya recibido
    await p.route('**/api/public/pago/*', (r) => r.fulfill({ json: { servicio: 'Proceso 1 a 1', monto: 1700, estado: 'pagado', activo: true } }));
    await p.goto(url, { waitUntil: 'networkidle' });
    rec('pagar', 'pagado: muestra agradecimiento sin botón de pago', /Pago recibido/.test((await txt(p, '#vista')) || '') && !(await visible(p, '#vista button')));
    await p.unroute('**/api/public/pago/*');
    await p.route('**/api/public/pago/*', (r) => r.fulfill({ json: { servicio: 'Proceso 1 a 1', monto: 1700, estado: 'pendiente', activo: false } }));
    await p.goto(url, { waitUntil: 'networkidle' });
    rec('pagar', 'pagos apagados: avisa y ofrece WhatsApp', /no está disponible/.test((await txt(p, '#vista')) || '') && (await visible(p, '#vista a.btn')));
  } else rec('pagar', 'hay una solicitud con token para probar', false, 'no se encontró');
  sinErrores(p, 'flujos de pago');
  await ctx.close();
  const cm = await contexto({ viewport: { width: 375, height: 700 } });
  const pm = await pagina(cm, 'pagar');
  await pm.goto(BASE + '/pagar/?s=zzz', { waitUntil: 'networkidle' });
  await sinDesborde(pm, 'móvil 375');
  await cm.close();
}

// =====================================================================
async function admin() {
  // Sin sesión y con cliente
  let ctx = await contexto();
  let p = await pagina(ctx, 'admin');
  await p.goto(BASE + '/admin/', { waitUntil: 'networkidle' });
  rec('admin', 'anónimo: pantalla de entrada', await visible(p, '#fake-google'));
  await ctx.close();
  ctx = await contexto({ cookie: clientCookie });
  p = await pagina(ctx, 'admin');
  await p.goto(BASE + '/admin/', { waitUntil: 'networkidle' });
  rec('admin', 'cliente sin permiso: se le explica', /no tiene acceso/.test((await txt(p, '.a-login')) || ''));
  await ctx.close();

  ctx = await contexto({ cookie: adminCookie });
  p = await pagina(ctx, 'admin');
  const dialogos = [];
  let aceptar = true;
  p.on('dialog', (d) => { dialogos.push(d.message()); aceptar ? d.accept() : d.dismiss(); });
  const reqs = [];
  p.on('request', (r) => { if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method()) && r.url().includes('/api/admin')) reqs.push(r.method() + ' ' + r.url().replace(BASE, '')); });
  await p.goto(BASE + '/admin/', { waitUntil: 'networkidle' });
  const tabs = ['Resumen', 'Clientes', 'Servicios', 'Solicitudes', 'Fechas', 'Testimonios', 'Recursos', 'Blog', 'Vales', 'Ajustes'];
  for (const t of tabs) {
    await p.click(`.a-tabs button:text-is("${t}")`);
    await p.waitForTimeout(350);
    const m = (await txt(p, '.a-main')) || '';
    rec('admin', `pestaña ${t} carga sin error`, !!m && !/Cargando…$/.test(m) && !/^Error|No autorizado|Necesitas/i.test(m.slice(0, 60)), m.slice(0, 60));
  }
  sinErrores(p, 'recorrido de pestañas');

  // Fechas: validaciones y doble clic
  await p.click('.a-tabs button:text-is("Fechas")');
  await p.waitForTimeout(300);
  await p.click('.a-toolbar button');
  let n0 = reqs.length;
  await p.click('.a-form button[type=submit]');
  await p.waitForTimeout(300);
  rec('admin', 'fechas: campos obligatorios vacíos no viajan al servidor', reqs.length === n0);
  await p.fill('#f-eventos-tipo', 'Círculo SIM');
  await p.fill('#f-eventos-fecha', 'Sábado 17');
  if (!(await visible(p, '#f-eventos-tipo'))) { await p.click('.a-toolbar button'); await p.fill('#f-eventos-tipo', 'Círculo SIM'); await p.fill('#f-eventos-fecha', 'Sábado 17'); }
  await p.fill('#f-eventos-orden', '1');
  n0 = reqs.length;
  await p.dblclick('.a-form button[type=submit]');
  await p.waitForTimeout(900);
  const creadas = reqs.slice(n0).filter((r) => r.startsWith('POST /api/admin/eventos')).length;
  rec('admin', 'fechas: doble clic en Guardar crea un solo registro', creadas === 1, `POST=${creadas}`);
  // Borrar: cancelar y aceptar
  aceptar = false;
  n0 = reqs.length;
  await p.locator('tr', { hasText: 'Círculo SIM' }).first().locator('.peligro').click();
  await p.waitForTimeout(300);
  rec('admin', 'fechas: cancelar el diálogo no borra', reqs.length === n0 && dialogos.length > 0);
  aceptar = true;
  while (await p.locator('tr', { hasText: 'Círculo SIM' }).count()) {
    await p.locator('tr', { hasText: 'Círculo SIM' }).first().locator('.peligro').click();
    await p.waitForTimeout(500);
  }
  rec('admin', 'fechas: aceptar el diálogo borra', (await p.locator('tr', { hasText: 'Círculo SIM' }).count()) === 0);

  // Recursos: enlace http
  await p.click('.a-tabs button:text-is("Recursos")');
  await p.waitForTimeout(300);
  await p.click('.a-toolbar button');
  await p.fill('#f-recursos-titulo', 'Guía');
  await p.fill('#f-recursos-enlace', 'http://ejemplo.com/guia');
  n0 = reqs.length;
  await p.click('.a-form button[type=submit]');
  await p.waitForTimeout(400);
  rec('admin', 'recursos: enlace http:// se frena en el formulario con un mensaje', reqs.length === n0, `peticiones=${reqs.length - n0}`);

  // Testimonio publicado sin permiso
  await p.click('.a-tabs button:text-is("Testimonios")');
  await p.waitForTimeout(300);
  await p.click('.a-toolbar button');
  await p.fill('#f-testimonios-texto', 'Excelente');
  await p.check('#f-testimonios-publicado');
  n0 = reqs.length;
  await p.click('.a-form button[type=submit]');
  await p.waitForTimeout(400);
  rec('admin', 'testimonios: publicar sin permiso se frena en el formulario', reqs.length === n0, `peticiones=${reqs.length - n0}`);

  // Servicios: checklist inválida
  await p.click('.a-tabs button:text-is("Servicios")');
  await p.waitForTimeout(300);
  await p.click('.a-toolbar button');
  await p.fill('#s-titulo', 'Servicio SIM');
  await p.fill('#s-lista', 'esto no es válido');
  await p.waitForTimeout(200);
  rec('admin', 'servicios: checklist inválida muestra el error en la vista previa', /Línea 1/.test((await txt(p, '.a-form .card')) || ''));
  n0 = reqs.length;
  await p.click('.a-form button[type=submit]');
  await p.waitForTimeout(400);
  rec('admin', 'servicios: guardar con checklist inválida no viaja y avisa', reqs.length === n0 && /Línea 1/.test((await txt(p, '.a-msg.err')) || ''));
  await p.fill('#s-lista', '# Modalidad (uno, obligatorio)\n* En línea\n- Presencial +100%');
  await p.fill('#s-precio', '1000');
  n0 = reqs.length;
  await p.dblclick('.a-form button[type=submit]');
  await p.waitForTimeout(900);
  const sv = reqs.slice(n0).filter((r) => r.startsWith('POST /api/admin/servicios')).length;
  rec('admin', 'servicios: doble clic en Guardar crea un solo servicio', sv === 1, `POST=${sv}`);
  for (const s of (await A('/api/admin/servicios')).data.items.filter((s) => s.titulo === 'Servicio SIM')) await A('/api/admin/servicios/' + s.id, { method: 'DELETE' });

  // Solicitudes: monto inválido
  await p.click('.a-tabs button:text-is("Solicitudes")');
  await p.waitForTimeout(500);
  const caja = p.locator('.a-monto').first();
  if (await caja.count()) {
    for (const v of ['', '0', '5', '10.5', '-20']) {
      await caja.fill(v);
      n0 = reqs.length;
      await caja.locator('xpath=following-sibling::button').click();
      await p.waitForTimeout(350);
      rec('admin', `solicitudes: monto "${v}" se frena en el panel con mensaje`, reqs.length === n0 && !!((await txt(p, '.a-msg.err')) || ''), `peticiones=${reqs.length - n0}`);
      await p.reload({ waitUntil: 'networkidle' });
      await p.click('.a-tabs button:text-is("Solicitudes")');
      await p.waitForTimeout(400);
      if (!(await p.locator('.a-monto').count())) break;
    }
  }

  // Ajustes
  await p.click('.a-tabs button:text-is("Ajustes")');
  await p.waitForTimeout(400);
  const guardarAjustes = async (wa, libro) => {
    await p.fill('#a-wa', wa); await p.fill('#a-libro', libro);
    const n = reqs.length;
    await p.click('.a-form button[type=submit]');
    await p.waitForTimeout(500);
    return reqs.length - n;
  };
  rec('admin', 'ajustes: WhatsApp con letras se frena en el formulario', (await guardarAjustes('abc', 'https://a.co/x')) === 0);
  rec('admin', 'ajustes: enlace javascript: se frena en el formulario', (await guardarAjustes('525578445885', 'javascript:alert(1)')) === 0);
  rec('admin', 'ajustes: datos válidos se guardan', (await guardarAjustes('525578445885', 'https://a.co/d/00W82Vzi')) === 1 && /Guardado/.test((await txt(p, '.a-msg.ok')) || ''));

  // Sin red
  await p.route('**/api/admin/**', (r) => r.abort());
  await p.click('.a-tabs button:text-is("Vales")');
  await p.waitForTimeout(500);
  const eRed = (await txt(p, '.a-main')) || '';
  rec('admin', 'sin red: mensaje en español', !/Failed to fetch|NetworkError/i.test(eRed), eRed.slice(0, 80));
  await p.unroute('**/api/admin/**');

  // Sesión vencida
  await ctx.clearCookies();
  await p.click('.a-tabs button:text-is("Fechas")');
  await p.waitForTimeout(500);
  rec('admin', 'sesión vencida: vuelve a la pantalla de entrada', await visible(p, '#fake-google'), ((await txt(p, '.a-main')) || '').slice(0, 80));
  await ctx.close();

  // Blog / XSS
  const cb = await contexto();
  const pb = await pagina(cb, 'blog');
  await pb.goto(BASE + '/blog/', { waitUntil: 'networkidle' });
  rec('blog', 'lista muestra el artículo', /Hola/.test((await txt(pb, '#contenido')) || ''));
  await pb.locator('.cards a').first().click();
  await pb.waitForLoadState('networkidle');
  rec('blog', 'artículo: el HTML del título/cuerpo no se ejecuta', (await pb.evaluate(() => window.__xss)) === undefined);
  await pb.goto(BASE + '/blog/?id=99999', { waitUntil: 'domcontentloaded' });
  await pb.waitForTimeout(600);
  rec('blog', 'artículo inexistente: mensaje y enlace', /No encontramos/.test((await txt(pb, '#contenido')) || ''));
  sinErrores(pb, 'blog');
  await cb.close();
  const cm = await contexto({ viewport: { width: 375, height: 700 }, cookie: adminCookie });
  const pm = await pagina(cm, 'admin');
  await pm.goto(BASE + '/admin/', { waitUntil: 'networkidle' });
  await sinDesborde(pm, 'admin móvil 375');
  await cm.close();
}


// =====================================================================
async function journey() {
  // 1) Persona anónima: landing → paquetes → arma → envía
  const ctx = await contexto();
  const p = await pagina(ctx, 'recorrido');
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  await Promise.all([p.waitForURL('**/servicios/'), p.locator('a.ver-servicios:visible').first().click()]);
  await p.waitForSelector('.opciones button');
  await p.locator('.opciones button', { hasText: 'Proceso 1 a 1' }).click();
  await p.check('.armador input[value="Llamada"]');
  const nombre = 'Recorrido Ana ' + Date.now();
  await p.fill('form.card [name=nombre]', nombre);
  await p.fill('form.card [name=contacto]', unico());
  await p.fill('form.card [name=notas]', 'Prefiero tardes');
  await p.click('form.card button[type=submit]');
  rec('recorrido', '1. persona: landing → paquetes → solicitud enviada', await p.waitForSelector('text=Recibimos tu solicitud', { timeout: 4000 }).then(() => true).catch(() => false));
  rec('recorrido', '1b. la palomita de confirmación se dibuja', await visible(p, 'form.card .ok-marca'));

  // 2) Admin ve la solicitud y fija el cobro desde el panel
  const actx = await contexto({ cookie: adminCookie });
  const a = await pagina(actx, 'recorrido');
  a.on('dialog', (d) => d.accept());
  await a.goto(BASE + '/admin/', { waitUntil: 'networkidle' });
  await a.click('.a-tabs button:text-is("Solicitudes")');
  const fila = a.locator('tr', { hasText: nombre });
  await fila.waitFor({ timeout: 4000 }).catch(() => {});
  rec('recorrido', '2. admin: la solicitud aparece con sus opciones y notas', (await fila.count()) === 1 && /Llamada/.test((await fila.textContent()) || '') && /tardes/.test((await fila.textContent()) || ''));
  await fila.locator('.a-monto').fill('1800');
  await fila.getByRole('button', { name: 'Cobrar' }).click();
  await a.waitForSelector(`tr:has-text("${nombre}") .pill:text("por pagar")`, { timeout: 4000 }).catch(() => {});
  rec('recorrido', '3. admin: fija $1,800 desde el panel y queda "por pagar"', (await a.locator('tr', { hasText: nombre }).textContent()).includes('por pagar'));

  // 3) La persona abre su link de pago
  const s = (await A('/api/admin/solicitudes')).data.items.find((x) => x.nombre === nombre);
  await p.goto(BASE + '/pagar/?s=' + s.token, { waitUntil: 'networkidle' });
  rec('recorrido', '4. persona: su link muestra $1,800 y el botón de pago', /1,800/.test((await txt(p, '#vista')) || '') && (await visible(p, '#vista button')));

  // 4) El admin descarta la solicitud: el link ya no debe poder pagarse
  await a.locator('tr', { hasText: nombre }).getByRole('button', { name: 'Descartar' }).click();
  await a.waitForTimeout(700);
  await p.reload({ waitUntil: 'networkidle' });
  rec('recorrido', '5. admin descarta: el link deja de ofrecer pago', !(await visible(p, '#vista button')), ((await txt(p, '#vista')) || '').slice(0, 100));
  sinErrores(p, 'persona'); sinErrores(a, 'admin');
  await ctx.close(); await actx.close();
}

async function teclado() {
  const ctx = await contexto();
  const p = await pagina(ctx, 'teclado');
  await p.goto(BASE + '/servicios/', { waitUntil: 'networkidle' });
  await p.locator('.opciones button', { hasText: 'Proceso 1 a 1' }).focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('form.card');
  const visitados = new Set();
  for (let i = 0; i < 16; i++) {
    await p.keyboard.press('Tab');
    visitados.add(await p.evaluate(() => { const e = document.activeElement; return e.name || e.value || (e.textContent || '').trim() || e.tagName; }));
  }
  rec('teclado', 'servicios: con Tab se llega a nombre, contacto, notas y enviar', ['nombre', 'contacto', 'notas', 'Enviar solicitud'].every((x) => visitados.has(x)), [...visitados].join(','));
  rec('teclado', 'servicios: la casilla trampa nunca recibe foco', !visitados.has('web'));
  await p.fill('form.card [name=nombre]', 'Teclado');
  await p.fill('form.card [name=contacto]', 'malo');
  await p.press('form.card [name=contacto]', 'Enter');
  await p.waitForTimeout(300);
  rec('teclado', 'servicios: Enter con error deja el foco en el campo y lo marca', (await p.evaluate(() => document.activeElement?.name)) === 'contacto' && (await p.getAttribute('form.card [name=contacto]', 'aria-invalid')) === 'true');
  rec('teclado', 'servicios: el error está enlazado al campo (aria-describedby)', (await p.getAttribute('form.card [name=contacto]', 'aria-describedby')) === 'sv-error');
  await ctx.close();
  // Admin: Enter en un campo de ajustes guarda (aunque el envío no traiga botón)
  const c2 = await contexto({ cookie: adminCookie });
  const q = await pagina(c2, 'teclado');
  await q.goto(BASE + '/admin/', { waitUntil: 'networkidle' });
  await q.click('.a-tabs button:text-is("Ajustes")');
  await q.waitForSelector('#a-wa');
  await q.press('#a-wa', 'Enter');
  rec('teclado', 'admin: Enter en un campo de ajustes guarda', await q.waitForSelector('.a-msg.ok', { timeout: 3000 }).then(() => true).catch(() => false));
  await q.evaluate(() => document.querySelector('.a-form').requestSubmit());
  rec('teclado', 'admin: requestSubmit() (sin botón informado) también guarda', await q.waitForSelector('.a-msg.ok', { timeout: 3000 }).then(() => true).catch(() => false));
  await c2.close();
}

async function movimiento() {
  const medir = async (reducir) => {
    const ctx = await contexto({ reducedMotion: reducir });
    const p = await pagina(ctx, 'movimiento');
    const salida = {};
    for (const [n, url] of [['landing', '/'], ['servicios', '/servicios/'], ['cuenta', '/cuenta/']]) {
      await p.goto(BASE + url, { waitUntil: 'networkidle' });
      await p.waitForTimeout(2600);
      salida[n] = await p.evaluate(() => document.getAnimations().filter((a) => a.constructor.name === 'CSSAnimation' && a.effect.getTiming().iterations === Infinity).map((a) => a.animationName));
    }
    await ctx.close();
    return salida;
  };
  const con = await medir(false), sin = await medir(true);
  rec('movimiento', 'normal: el resplandor del sol corre en bucle lento (landing)', con.landing.includes('resplandor'), con.landing.join(','));
  rec('movimiento', 'reducir movimiento: ninguna animación infinita en landing/servicios/cuenta', Object.values(sin).every((l) => l.length === 0), JSON.stringify(sin));
}

const areas = { landing, servicios, cuenta, pagar, admin, journey, teclado, movimiento };
for (const [nombre, fn] of Object.entries(areas)) {
  if (!deseado(nombre)) continue;
  try { await fn(); } catch (e) { rec(nombre, 'la simulación terminó sin excepción', false, e.message.split('\n')[0]); }
}
await browser.close();
const fallos = results.filter((r) => !r.ok);
writeFileSync('/tmp/sim-results.json', JSON.stringify(results, null, 1));
console.log(`\n${results.length - fallos.length}/${results.length} pasan; ${fallos.length} fallan`);
