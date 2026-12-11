// Utilidades de interfaz compartidas: validación en el front (espejo de src/validar.js),
// errores accesibles, botones ocupados y los efectos ligados al scroll del encabezado.
// Las reglas del servidor siguen mandando: esto solo ahorra un viaje y explica mejor el error.
(function () {
  // Igual que esCorreo() de src/validar.js
  const esCorreo = (s) => /^[\p{L}\p{N}._+'-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}$/u.test(s);

  const UI = {
    esCorreo,

    /** Texto sin espacios de más. */
    limpio: (v) => String(v ?? '').replace(/\s+/g, ' ').trim(),

    /** Igual que contacto() del servidor: correo en minúsculas o teléfono de 10 a 15 dígitos. */
    contacto(v) {
      const s = String(v ?? '').trim();
      if (!s) return { error: 'Escribe tu WhatsApp o tu correo para poder responderte.' };
      if (s.length > 120) return { error: 'El WhatsApp o correo es demasiado largo (máximo 120 caracteres).' };
      if (esCorreo(s)) return { valor: s.toLowerCase() };
      const d = s.replace(/[\s().+-]/g, '');
      if (/^\d{10,15}$/.test(d)) return { valor: d };
      return { error: 'Escribe un correo válido o un WhatsApp de 10 dígitos.' };
    },

    /** Muestra un error junto al formulario, marca el campo y lleva el foco a él. */
    error(salida, mensaje, campo, forma) {
      if (salida) {
        salida.textContent = mensaje;
        salida.classList.remove('aparece');
        void salida.offsetWidth; // reinicia la animación de entrada
        salida.classList.add('aparece');
      }
      if (campo) {
        campo.setAttribute('aria-invalid', 'true');
        if (salida && salida.id) campo.setAttribute('aria-describedby', salida.id);
        campo.focus();
      }
      const caja = forma || (campo && campo.closest('form'));
      if (caja) {
        caja.classList.remove('sacudir');
        void caja.offsetWidth;
        caja.classList.add('sacudir');
      }
    },

    /** Quita las marcas de error de la forma y vacía el mensaje. */
    limpiar(forma, salida) {
      forma.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
      if (salida) salida.textContent = '';
    },

    /** Al escribir en un campo marcado, se quita su error y, si ya no queda ninguno, el mensaje. */
    vigilar(forma, salida) {
      forma.addEventListener('input', (ev) => {
        if (ev.target.removeAttribute) ev.target.removeAttribute('aria-invalid');
        if (salida && !forma.querySelector('[aria-invalid]')) salida.textContent = '';
      });
    },

    /** Deshabilita el botón mientras algo ocurre: evita doble clic y da señal visual. */
    ocupado(boton, si, texto) {
      if (!boton) return;
      if (si) {
        boton.dataset.texto = boton.textContent;
        if (texto) boton.textContent = texto;
        boton.disabled = true;
        boton.setAttribute('aria-busy', 'true');
        boton.classList.add('cargando');
      } else {
        if (boton.dataset.texto !== undefined) boton.textContent = boton.dataset.texto;
        delete boton.dataset.texto;
        boton.disabled = false;
        boton.removeAttribute('aria-busy');
        boton.classList.remove('cargando');
      }
    },

    /** Ejecuta fn con el botón ocupado; una segunda llamada mientras tanto se ignora. */
    async una(boton, fn, texto) {
      if (!boton || boton.disabled) return;
      UI.ocupado(boton, true, texto);
      try { return await fn(); } finally { UI.ocupado(boton, false); }
    },

    /** Hace aparecer un nodo con un fundido corto (la animación vive en el CSS). */
    aparecer(nodo) {
      if (!nodo) return nodo;
      nodo.classList.remove('aparece');
      void nodo.offsetWidth;
      nodo.classList.add('aparece');
      return nodo;
    },

    /** Palomita que se dibuja sola (confirmaciones). Decorativa: el texto va al lado. */
    marca() {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 56 56');
      svg.setAttribute('class', 'ok-marca');
      svg.setAttribute('aria-hidden', 'true');
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '28'); c.setAttribute('cy', '28'); c.setAttribute('r', '24');
      const t = document.createElementNS(ns, 'path');
      t.setAttribute('d', 'M16 29 L24 37 L40 21');
      svg.append(c, t);
      return svg;
    },

    /** Lleva el foco a un título recién pintado para que el lector de pantalla lo anuncie. */
    enfocar(nodo) {
      if (!nodo) return;
      nodo.tabIndex = -1;
      nodo.focus({ preventScroll: false });
    },
  };

  // Encabezado: sombra al bajar y barra de avance de lectura (solo estilo; sin movimiento obligatorio).
  const top = document.querySelector('.top');
  if (top) {
    let esperando = false;
    const medir = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      top.classList.toggle('scrolled', y > 8);
      document.documentElement.style.setProperty('--p', max > 0 ? Math.min(1, y / max).toFixed(4) : '0');
      esperando = false;
    };
    window.addEventListener('scroll', () => { if (!esperando) { esperando = true; requestAnimationFrame(medir); } }, { passive: true });
    medir();
  }

  window.MVUI = UI;
})();
