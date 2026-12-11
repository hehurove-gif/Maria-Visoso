// Dibuja la checklist de un servicio. Lo usan la página pública y la vista previa del panel.
import { cotizar, marcadas, pesos } from './checklist.js';

let serie = 0;
const el = (tag, texto, clase) => {
  const n = document.createElement(tag);
  if (texto != null) n.textContent = texto;
  if (clase) n.className = clase;
  return n;
};
const extra = (o) => (o.precio ? ` (+${pesos(o.precio)})` : o.porcentaje ? ` (+${o.porcentaje}%)` : '');

export function armador(servicio) {
  const uid = 'arm' + ++serie;
  const node = el('div', null, 'armador');
  const total = el('p', null, 'armador-total');
  total.setAttribute('aria-live', 'polite');

  servicio.grupos.forEach((g, i) => {
    const fs = el('fieldset');
    fs.dataset.grupo = g.nombre;
    fs.append(el('legend', g.nombre + (servicio.personalizable && g.obligatorio ? ' *' : '')));
    if (!servicio.personalizable) {
      const incluidas = g.opciones.filter((o) => o.marcada);
      if (!incluidas.length) return;
      const ul = el('ul');
      incluidas.forEach((o) => ul.append(el('li', o.nombre)));
      fs.append(ul);
    } else {
      const radio = g.tipo === 'uno';
      const opciones = [...g.opciones];
      // Un radio no se puede desmarcar: si el grupo es opcional se ofrece "Ninguno".
      if (radio && !g.obligatorio) opciones.unshift({ nombre: 'Ninguno', ninguno: true, marcada: !g.opciones.some((o) => o.marcada) });
      opciones.forEach((o) => {
        const label = el('label', null, 'radio');
        const input = el('input');
        input.type = radio ? 'radio' : 'checkbox';
        input.name = `${uid}-${i}`;
        input.value = o.ninguno ? '' : o.nombre;
        input.checked = !!o.marcada;
        label.append(input, el('span', o.nombre + (o.ninguno ? '' : extra(o))));
        fs.append(label);
      });
    }
    node.append(fs);
  });

  const seleccion = () => {
    if (!servicio.personalizable) return marcadas(servicio.grupos);
    return [...node.querySelectorAll('fieldset')].map((fs) => ({
      grupo: fs.dataset.grupo,
      opciones: [...fs.querySelectorAll('input:checked')].map((i) => i.value).filter(Boolean),
    }));
  };
  const actualizar = () => {
    const antes = total.textContent;
    try {
      const { total: t } = cotizar(servicio, seleccion());
      total.textContent = t === null ? 'Precio: a cotizar' : 'Total estimado: ' + pesos(t);
    } catch (e) {
      total.textContent = e.message;
    }
    // Pulso discreto cuando el total cambia
    if (antes && antes !== total.textContent) {
      total.classList.remove('cambia');
      void total.offsetWidth;
      total.classList.add('cambia');
    }
  };
  /** null si lo elegido es válido; si no, { mensaje, campo } con el primer grupo obligatorio vacío. */
  const validar = () => {
    try { cotizar(servicio, seleccion()); return null; } catch (e) {
      const vacio = [...node.querySelectorAll('fieldset')].find((fs) => {
        const g = servicio.grupos.find((x) => x.nombre === fs.dataset.grupo);
        return g && g.obligatorio && !fs.querySelector('input:checked');
      });
      return { mensaje: e.message, campo: vacio ? vacio.querySelector('input') : null };
    }
  };
  node.addEventListener('change', actualizar);
  node.append(total);
  actualizar();
  return { node, seleccion, validar };
}
