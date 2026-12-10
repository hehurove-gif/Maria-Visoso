// Público → servicio → checklist → solicitud.
import { armador } from '../js/armador.js';
import { pesos } from '../js/checklist.js';

const vista = document.getElementById('vista');
const el = (tag, props, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props || {});
  n.append(...hijos.filter((h) => h != null));
  return n;
};
const sesion = document.getElementById('sesion');
let usuario = null;

// La cuenta es opcional: sirve para ver después las solicitudes y pagarlas desde "Mi cuenta".
const rellenar = (form) => {
  if (!usuario || !form) return;
  if (!form.elements.nombre.value) form.elements.nombre.value = usuario.nombre || '';
  if (!form.elements.contacto.value) form.elements.contacto.value = usuario.email;
};
function conSesion(u) {
  usuario = u;
  sesion.replaceChildren(el('p', {}, `Entraste como ${u.email}. Lo que envíes aparecerá en `, el('a', { href: '/cuenta/', textContent: 'Mi cuenta' }), '.'));
  sesion.hidden = false;
  rellenar(vista.querySelector('form'));
}
async function iniciarSesion(cfg) {
  const u = await MV.me().catch(() => null);
  if (u) return conSesion(u);
  if (!cfg.googleClientId) return; // sin Client ID no se ofrece un botón que no funciona
  const boton = el('div');
  const error = el('p', { className: 'error' });
  sesion.replaceChildren(el('p', { textContent: 'Opcional: entra con Google para guardar tus solicitudes y pagarlas desde tu cuenta.' }), boton, error);
  sesion.hidden = false;
  MV.googleButton(boton, conSesion, (e) => { error.textContent = e.message; });
}

const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(); return r.json(); };

async function inicio() {
  const [{ items }, cfg] = await Promise.all([get('/api/public/servicios'), get('/api/public/config')]);
  const whatsapp = cfg.whatsapp || (window.MV_CONFIG || {}).whatsapp;
  iniciarSesion(cfg);
  if (!items.length) {
    vista.replaceChildren(el('p', {}, 'Estamos preparando los servicios. '),
      el('a', { href: `https://wa.me/${whatsapp}`, textContent: 'Escríbenos por WhatsApp' }));
    return;
  }

  const lista = el('div', { className: 'opciones' });
  const detalle = el('div', { className: 'sv-detalle' });
  const publicos = el('div', { className: 'publicos' });

  const elegir = (s, boton) => {
    lista.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
    detalle.replaceChildren(formulario(s, whatsapp));
    rellenar(detalle.querySelector('form'));
    detalle.scrollIntoView({ block: 'nearest' });
  };
  const filtrar = (publico) => {
    publicos.querySelectorAll('button').forEach((b) => {
      const activo = b.dataset.p === publico;
      b.setAttribute('aria-pressed', String(activo));
      b.className = 'btn ' + (activo ? 'btn-solid' : 'btn-line');
    });
    detalle.replaceChildren();
    const visibles = items.filter((s) => s.publico === publico || s.publico === 'ambos');
    lista.replaceChildren(...visibles.map((s) => {
      const b = el('button', { type: 'button', className: 'card' },
        el('small', { textContent: s.personalizable ? 'Personalizable' : 'Paquete listo' }),
        el('strong', { textContent: s.titulo }),
        s.descripcion ? el('span', { textContent: s.descripcion }) : null,
        el('span', { textContent: s.precio_base === null ? 'A cotizar' : (s.personalizable ? 'Desde ' : 'Base ') + pesos(s.precio_base) }));
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => elegir(s, b));
      return b;
    }));
    if (!visibles.length) lista.replaceChildren(el('p', { textContent: 'Todavía no hay servicios en esta categoría.' }));
  };

  [['personas', 'Para mí'], ['organizaciones', 'Para mi organización']].forEach(([p, t]) => {
    const b = el('button', { type: 'button', textContent: t });
    b.dataset.p = p;
    b.addEventListener('click', () => filtrar(p));
    publicos.append(b);
  });
  vista.replaceChildren(publicos, lista, detalle);
  filtrar(items.some((s) => s.publico !== 'organizaciones') ? 'personas' : 'organizaciones');
}

function formulario(servicio, whatsapp) {
  const arm = armador(servicio);
  const campo = (texto, input) => el('label', {}, texto, input);
  const nombre = el('input', { name: 'nombre', required: true, maxLength: 120, autocomplete: 'name' });
  const contacto = el('input', { name: 'contacto', required: true, maxLength: 120 });
  const notas = el('textarea', { name: 'notas', rows: 3, maxLength: 1000, placeholder: 'Fechas, número de personas o algo específico que necesites' });
  const web = el('input', { name: 'web', className: 'trampa', tabIndex: -1, autocomplete: 'off' });
  web.setAttribute('aria-hidden', 'true');
  const error = el('p', { className: 'error' });
  error.setAttribute('role', 'alert');
  const enviar = el('button', { type: 'submit', className: 'btn btn-solid', textContent: 'Enviar solicitud' });
  const form = el('form', { className: 'card' },
    el('h3', { textContent: servicio.titulo }), arm.node,
    campo('Tu nombre', nombre), campo('Tu WhatsApp o correo', contacto), campo('Algo más específico (opcional)', notas), web,
    el('p', { className: 'note', textContent: 'Usamos tus datos solo para responder esta solicitud. Enviarla no aparta ni cobra tu lugar.' }),
    enviar, error);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    error.textContent = '';
    enviar.disabled = true;
    try {
      const r = await fetch('/api/public/solicitudes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servicioId: servicio.id, seleccion: arm.seleccion(), nombre: nombre.value, contacto: contacto.value, notas: notas.value, web: web.value }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'No se pudo enviar. Intenta de nuevo.');
      const mensaje = [
        `Hola María, soy ${nombre.value.trim()}. Envié una solicitud desde tu sitio: ${servicio.titulo}.`,
        ...(data.detalle || []).map((d) => `• ${d.grupo}: ${d.opciones.join(', ')}`),
        notas.value.trim() && `Notas: ${notas.value.trim()}`,
        `Total estimado: ${pesos(data.total)}`,
      ].filter(Boolean).join('\n');
      form.replaceChildren(
        el('h3', { textContent: 'Recibimos tu solicitud' }),
        el('p', { textContent: 'Te contactaremos para confirmar el horario y te enviaremos tu link de pago.' }),
        usuario ? el('a', { href: '/cuenta/', textContent: 'Ver mis solicitudes' }) : null,
        el('a', { className: 'btn btn-solid', target: '_blank', rel: 'noopener', textContent: 'Enviarla también por WhatsApp', href: `https://wa.me/${whatsapp}?text=${encodeURIComponent(mensaje)}` }));
    } catch (e) {
      error.textContent = e.message;
      enviar.disabled = false;
    }
  });
  return form;
}

inicio().catch(() => vista.replaceChildren(el('p', { textContent: 'No pudimos cargar los servicios. Intenta más tarde.' })));
