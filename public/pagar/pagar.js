// Link de pago de una solicitud. El monto y el estado los dicta el servidor.
import { pesos } from '../js/checklist.js';

const vista = document.getElementById('vista');
const params = new URLSearchParams(location.search);
const token = params.get('s') || '';
const regreso = params.has('regreso');
const el = (tag, props, ...hijos) => {
  const n = Object.assign(document.createElement(tag), props || {});
  n.append(...hijos.filter((h) => h != null));
  return n;
};
// MV.api ya devuelve los errores (incluida la falta de red) en español.
const api = (metodo) => MV.api('/api/public/pago/' + token, { method: metodo });

async function whatsapp(texto) {
  let numero = (window.MV_CONFIG || {}).whatsapp;
  try { numero = (await MV.api('/api/public/config')).whatsapp || numero; } catch { /* queda el de respaldo */ }
  return el('a', { className: 'btn btn-line', target: '_blank', rel: 'noopener', href: `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, textContent: 'Escribir por WhatsApp' });
}

const MENSAJES = {
  pagado: 'Pago recibido. ¡Gracias! María te contactará para confirmar tu horario.',
  procesando: 'Tu pago está en proceso. Si pagaste en efectivo, puede tardar en reflejarse.',
  reembolsado: 'Este pago fue reembolsado.',
  reembolso_parcial: 'Este pago tiene un reembolso parcial.',
  sin_cobro: 'Este link no tiene un cobro pendiente.',
};

async function pintar(intentos) {
  const p = await api('GET');
  const partes = [el('p', {}, el('strong', { textContent: p.servicio }))];
  if (p.monto && p.estado !== 'sin_cobro') partes.push(el('p', { className: 'armador-total', textContent: pesos(p.monto) }));

  if (p.estado === 'pendiente' && regreso && intentos > 0) {
    // Stripe ya devolvió a la persona; la confirmación puede tardar unos segundos.
    partes.push(el('p', { textContent: 'Estamos confirmando tu pago…' }));
    setTimeout(() => pintar(intentos - 1).catch(fallo), 2500);
  } else if (p.estado === 'pendiente') {
    const error = el('p', { className: 'error' });
    error.setAttribute('role', 'alert');
    if (p.activo) {
      const boton = el('button', { type: 'button', className: 'btn btn-solid', textContent: 'Pagar con tarjeta' });
      boton.addEventListener('click', async () => {
        if (boton.disabled) return; // un solo cobro por clic
        MVUI.ocupado(boton, true, 'Abriendo Stripe…');
        error.textContent = '';
        // Si todo sale bien el botón sigue ocupado hasta que el navegador cambie de página.
        try { location.assign((await api('POST')).url); } catch (e) { MVUI.ocupado(boton, false); MVUI.error(error, e.message); }
      });
      partes.push(boton, el('p', { className: 'note', textContent: 'El cobro lo procesa Stripe. Este sitio no ve ni guarda los datos de tu tarjeta.' }), error);
    } else {
      partes.push(el('p', { textContent: 'El pago en línea no está disponible por ahora.' }),
        await whatsapp(`Hola María, quiero pagar mi solicitud: ${p.servicio}.`));
    }
  } else {
    if (p.estado === 'pagado') partes.unshift(MVUI.marca());
    partes.push(el('p', { textContent: MENSAJES[p.estado] || '' }), await whatsapp(`Hola María, sobre mi solicitud: ${p.servicio}.`));
  }
  vista.replaceChildren(...partes);
  MVUI.aparecer(vista);
}

const fallo = (e) => { vista.replaceChildren(el('p', { textContent: e.message }), el('a', { href: '/', textContent: 'Volver al sitio' })); MVUI.aparecer(vista); };

// El navegador puede restaurar la página desde caché al volver de Stripe con "atrás".
addEventListener('pageshow', (ev) => { if (ev.persisted) pintar(0).catch(fallo); });

if (/^[0-9a-f]{48}$/.test(token)) pintar(4).catch(fallo);
else fallo(new Error('Este link de pago no es válido. Revisa que lo hayas copiado completo.'));
