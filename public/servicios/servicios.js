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
// Lo escrito se conserva al cambiar de paquete (no se pierde por curiosear otra opción).
const borrador = { nombre: '', contacto: '', notas: '' };

// La cuenta es opcional: sirve para ver después las solicitudes y pagarlas desde "Mi cuenta".
const rellenar = (form) => {
  if (!usuario || !form) return;
  const poner = (campo, valor) => {
    if (form.elements[campo].value) return;
    form.elements[campo].value = valor;
    form.elements[campo].dispatchEvent(new Event('input', { bubbles: true }));
  };
  poner('nombre', usuario.nombre || '');
  poner('contacto', usuario.email);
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

async function inicio() {
  // La config solo aporta el WhatsApp y el botón de Google: si falla, la lista sigue funcionando.
  const [{ items }, cfg] = await Promise.all([MV.api('/api/public/servicios'), MV.api('/api/public/config').catch(() => ({}))]);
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
    lista.replaceChildren(...visibles.map((s, i) => {
      const b = el('button', { type: 'button', className: 'card' },
        el('small', { textContent: s.personalizable ? 'Personalizable' : 'Paquete listo' }),
        el('strong', { textContent: s.titulo }),
        s.descripcion ? el('span', { textContent: s.descripcion }) : null,
        el('span', { textContent: s.precio_base === null ? 'A cotizar' : (s.personalizable ? 'Desde ' : 'Base ') + pesos(s.precio_base) }));
      b.setAttribute('aria-pressed', 'false');
      b.style.setProperty('--i', i);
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
  const nombre = el('input', { name: 'nombre', required: true, maxLength: 120, autocomplete: 'name', value: borrador.nombre });
  const contacto = el('input', { name: 'contacto', required: true, maxLength: 120, autocomplete: 'email', placeholder: 'Ej. 5512345678 o nombre@correo.com', value: borrador.contacto });
  const notas = el('textarea', { name: 'notas', rows: 3, maxLength: 1000, placeholder: 'Fechas, número de personas o algo específico que necesites', value: borrador.notas });
  const web = el('input', { name: 'web', className: 'trampa', tabIndex: -1, autocomplete: 'off' });
  web.setAttribute('aria-hidden', 'true');
  const error = el('p', { className: 'error', id: 'sv-error' });
  error.setAttribute('role', 'alert');
  const enviar = el('button', { type: 'submit', className: 'btn btn-solid', textContent: 'Enviar solicitud' });
  const form = el('form', { className: 'card', noValidate: true },
    el('h3', { textContent: servicio.titulo }), arm.node,
    campo('Tu nombre', nombre), campo('Tu WhatsApp o correo', contacto), campo('Algo más específico (opcional)', notas), web,
    el('p', { className: 'note', textContent: 'Usamos tus datos solo para responder esta solicitud. Enviarla no aparta ni cobra tu lugar.' }),
    enviar, error);
  MVUI.vigilar(form, error);
  nombre.addEventListener('input', () => { borrador.nombre = nombre.value; });
  contacto.addEventListener('input', () => { borrador.contacto = contacto.value; });
  notas.addEventListener('input', () => { borrador.notas = notas.value; });
  // Al cambiar la selección se quita el aviso de "falta elegir"
  arm.node.addEventListener('change', () => { error.textContent = ''; arm.node.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid')); });

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    MVUI.limpiar(form, error);
    // Mismas reglas que el servidor, para avisar sin esperar el viaje
    const quien = MVUI.limpio(nombre.value);
    if (!quien) return MVUI.error(error, 'Escribe tu nombre para poder responderte.', nombre, form);
    const c = MVUI.contacto(contacto.value);
    if (c.error) return MVUI.error(error, c.error, contacto, form);
    const falta = arm.validar();
    if (falta) return MVUI.error(error, falta.mensaje, falta.campo, form);

    return MVUI.una(enviar, async () => {
      try {
        const data = await MV.api('/api/public/solicitudes', {
          method: 'POST',
          body: JSON.stringify({ servicioId: servicio.id, seleccion: arm.seleccion(), nombre: quien, contacto: contacto.value.trim(), notas: notas.value, web: web.value }),
        });
        const mensaje = [
          `Hola María, soy ${quien}. Envié una solicitud desde tu sitio: ${servicio.titulo}.`,
          ...(data.detalle || []).map((d) => `• ${d.grupo}: ${d.opciones.join(', ')}`),
          notas.value.trim() && `Notas: ${notas.value.trim()}`,
          data.total !== undefined && `Total estimado: ${pesos(data.total)}`,
        ].filter(Boolean).join('\n');
        borrador.notas = ''; // la solicitud ya salió; nombre y contacto se conservan para otra
        const titulo = el('h3', { textContent: 'Recibimos tu solicitud' });
        form.replaceChildren(
          MVUI.marca(), titulo,
          el('p', { textContent: 'Te contactaremos para confirmar el horario y te enviaremos tu link de pago.' }),
          usuario ? el('a', { href: '/cuenta/', textContent: 'Ver mis solicitudes' }) : null,
          el('a', { className: 'btn btn-solid', target: '_blank', rel: 'noopener', textContent: 'Enviarla también por WhatsApp', href: `https://wa.me/${whatsapp}?text=${encodeURIComponent(mensaje)}` }));
        MVUI.aparecer(form);
        MVUI.enfocar(titulo);
      } catch (e) {
        MVUI.error(error, e.message);
      }
    }, 'Enviando…');
  });
  return form;
}

inicio().catch(() => vista.replaceChildren(el('p', { textContent: 'No pudimos cargar los servicios. Intenta más tarde.' })));
