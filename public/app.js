(function () {
  const cfg = window.MV_CONFIG || {};
  const $ = (s) => document.querySelector(s);

  // Anillo de puntos (el "sol" del logo)
  const dots = $('#dots');
  if (dots) {
    const n = 28, r = 176, ns = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', (200 + r * Math.cos(a)).toFixed(2));
      c.setAttribute('cy', (200 + r * Math.sin(a)).toFixed(2));
      c.setAttribute('r', '7');
      c.style.setProperty('--i', i);
      dots.appendChild(c);
    }
  }

  $('#anio').textContent = new Date().getFullYear();

  const wa = (texto) =>
    'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(texto);

  // Libro
  $('#libro-link').href = cfg.libroUrl || '#';

  // Próximas fechas
  const ul = $('#eventos');
  const eventos = cfg.eventos || [];
  if (!eventos.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    const a = document.createElement('a');
    a.href = wa('Hola María, quiero enterarme de las próximas fechas de círculos, talleres y retiros.');
    a.textContent = 'Pide las próximas fechas por WhatsApp';
    li.append('Estamos preparando el calendario. ', a);
    ul.appendChild(li);
  } else {
    eventos.forEach((e) => {
      const li = document.createElement('li');
      const b = document.createElement('strong');
      b.textContent = e.tipo;
      const s = document.createElement('span');
      s.textContent = [e.fecha, e.lugar, e.cupo].filter(Boolean).join(' · ');
      const a = document.createElement('a');
      a.href = wa('Hola María, quiero apartar mi lugar en: ' + e.tipo + ' (' + e.fecha + ').');
      a.textContent = 'Apartar lugar';
      li.append(b, s, a);
      ul.appendChild(li);
    });
  }

  // Testimonios (solo si hay)
  const tests = cfg.testimonios || [];
  if (tests.length) {
    const box = $('#lista-testimonios');
    tests.forEach((t) => {
      const f = document.createElement('figure');
      const q = document.createElement('blockquote');
      q.textContent = t.texto;
      const c = document.createElement('figcaption');
      c.textContent = [t.nombre, t.contexto].filter(Boolean).join(', ');
      f.append(q, c);
      box.appendChild(f);
    });
    $('#testimonios').hidden = false;
  }

  // Nota de pago según el estado de la integración
  $('#nota-pago').textContent = cfg.pagosActivos
    ? 'Al enviar tu solicitud recibirás el enlace para pagar y confirmar tu lugar.'
    : 'Por ahora envías tu solicitud por WhatsApp y te comparto el enlace de pago para confirmar tu lugar.';

  // Botones que preseleccionan el servicio
  document.querySelectorAll('[data-servicio]').forEach((el) =>
    el.addEventListener('click', () => {
      const sel = $('#servicio');
      [...sel.options].forEach((o) => {
        if (o.text === el.dataset.servicio) sel.value = o.value || o.text;
      });
    })
  );

  // Formulario de agenda
  $('#form-agenda').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = ev.target, err = $('#form-error');
    const nombre = f.nombre.value.trim();
    if (!nombre) {
      err.textContent = 'Escribe tu nombre para poder enviar la solicitud.';
      f.nombre.focus();
      return;
    }
    err.textContent = '';
    const msg = [
      'Hola María, soy ' + nombre + '.',
      'Quiero agendar: ' + f.servicio.value + ' (' + f.modalidad.value + ').',
      f.horarios.value.trim() && 'Horarios que me funcionan: ' + f.horarios.value.trim() + '.',
      'Entiendo que el lugar se confirma con el pago completo por adelantado.'
    ].filter(Boolean).join('\n');
    window.open(wa(msg), '_blank', 'noopener');
  });

  // Vale de regalo
  $('#form-regalo').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const quien = f.quien.value.trim();
    if (!quien) { f.quien.focus(); return; }
    window.open(
      wa('Hola María, soy ' + quien + '. Quiero regalar: ' + f.que.value + '. ¿Me ayudas con el vale de regalo?'),
      '_blank', 'noopener'
    );
  });
})();

// Animaciones de scroll
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('anim');

  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  // Los elementos con clip-path no cuentan como "visibles" para el observer con umbral alto
  const ioClip = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); ioClip.unobserve(e.target); }
    });
  }, { threshold: 0, rootMargin: '0px 0px -12% 0px' });
  document.querySelectorAll('[data-reveal]').forEach((el) =>
    (['wipe', 'grow'].includes(el.dataset.reveal) ? ioClip : io).observe(el));
  requestAnimationFrame(() => document.documentElement.classList.add('loaded'));

  // Traslación suave ligada al scroll (sol del hero y portada del libro)
  const sun = document.querySelector('.sun-wrap');
  const cover = document.querySelector('.book-cover img');
  let ticking = false;
  const update = () => {
    const y = window.scrollY, vh = window.innerHeight;
    if (sun) sun.style.setProperty('--py', Math.min(y, vh) * 0.18 + 'px');
    if (cover) {
      const r = cover.getBoundingClientRect();
      const p = (r.top + r.height / 2 - vh / 2) / vh;
      cover.style.setProperty('--cy', Math.max(-1, Math.min(1, p)) * -24 + 'px');
    }
    ticking = false;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
})();
