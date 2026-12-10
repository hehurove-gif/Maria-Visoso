(function () {
  const base = window.MV_CONFIG || {};
  // Los datos publicados desde el panel (/admin) mandan; config.js queda como respaldo.
  fetch('/api/public/config', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((remote) => {
      const cfg = Object.assign({}, base);
      if (remote) ['whatsapp', 'libroUrl', 'pagosActivos', 'eventos', 'testimonios', 'recursos', 'articulos', 'sobreMi', 'hayServicios'].forEach((k) => { if (remote[k] !== undefined) cfg[k] = remote[k]; });
      start(cfg);
    });

  function start(cfg) {
  const $ = (s) => document.querySelector(s);

  // Anillos de puntos (el "sol" del logo). El anillo exterior varía de tamaño
  // para que el giro se note; el interior es más fino y gira al revés.
  const ns = 'http://www.w3.org/2000/svg';
  const ring = (id, n, r, sizes, cls) => {
    const g = document.getElementById(id);
    if (!g) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', (200 + r * Math.cos(a)).toFixed(2));
      c.setAttribute('cy', (200 + r * Math.sin(a)).toFixed(2));
      c.setAttribute('r', sizes[i % sizes.length]);
      c.setAttribute('class', 'dot');
      c.style.setProperty('--i', i);
      g.appendChild(c);
    }
  };
  ring('dots-a', 28, 174, [8, 5.5, 4, 5.5]);
  ring('dots-b', 40, 154, [2.6, 1.8]);

  $('#anio').textContent = new Date().getFullYear();

  const wa = (texto) =>
    'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(texto);

  // El acceso a "Arma tu servicio" aparece cuando hay al menos uno publicado
  if (cfg.hayServicios) document.querySelectorAll('.ver-servicios').forEach((a) => { a.hidden = false; });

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

  // Sobre mí: si Mari lo edita en el panel, reemplaza el texto por defecto
  if (cfg.sobreMi) {
    const box = $('#sobre-texto');
    box.replaceChildren();
    cfg.sobreMi.split(/\n{2,}/).forEach((t) => {
      const p = document.createElement('p');
      p.textContent = t.trim();
      if (p.textContent) box.appendChild(p);
    });
  }

  // Tarjetas: recursos gratuitos y blog
  const vacio = (ul, texto, linkTexto) => {
    const li = document.createElement('li');
    li.className = 'empty';
    li.append(texto + ' ');
    if (linkTexto) {
      const a = document.createElement('a');
      a.href = wa('Hola María, quiero enterarme cuando haya ' + linkTexto + '.');
      a.textContent = 'Avísame por WhatsApp';
      li.appendChild(a);
    }
    ul.appendChild(li);
  };
  const tarjeta = (ul, titulo, desc, href, accion, ext) => {
    const li = document.createElement('li');
    const h = document.createElement('h3');
    h.textContent = titulo;
    li.appendChild(h);
    if (desc) { const p = document.createElement('p'); p.textContent = desc; li.appendChild(p); }
    const a = document.createElement('a');
    a.href = href;
    a.textContent = accion;
    if (ext) { a.target = '_blank'; a.rel = 'noopener'; }
    li.appendChild(a);
    ul.appendChild(li);
  };
  const recursos = cfg.recursos || [];
  const ulR = $('#lista-recursos');
  if (!recursos.length) vacio(ulR, 'Estamos preparando los primeros recursos.', 'nuevos recursos gratuitos');
  recursos.forEach((x) => tarjeta(ulR, x.titulo, x.descripcion, x.enlace, 'Abrir recurso', true));
  const articulos = cfg.articulos || [];
  const ulB = $('#lista-blog');
  if (!articulos.length) vacio(ulB, 'Pronto publicaremos los primeros artículos.', 'nuevos artículos en el blog');
  else $('#blog-todos').hidden = false;
  articulos.slice(0, 3).forEach((x) => tarjeta(ulB, x.titulo, x.resumen, '/blog/?id=' + x.id, 'Leer artículo', false));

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
    ? 'Cuando María confirme tu solicitud recibirás tu link para pagar y apartar tu lugar.'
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
  }
})();

// Animaciones de scroll
(function () {
  // Con "reducir movimiento" activo (Windows: Mostrar animaciones = desactivado) las
  // secciones solo aparecen con un fundido; no hay deslizamientos ni parallax.
  if (!('IntersectionObserver' in window)) return;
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

// Giro de los puntos ligado al scroll (misma idea que la órbita de KOA-home):
// cada píxel de scroll suma o resta grados, con inercia, más una deriva lenta.
// Los puntos giran sobre su propio círculo, así que nunca salen del límite del sol.
(function () {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const outer = document.getElementById('dots-a');
  const inner = document.getElementById('dots-b');
  const wrap = document.querySelector('.sun-wrap');
  if (!outer || !inner || !wrap) return;

  // Como en KOA-home: con movimiento reducido solo gira cuando la persona hace scroll.
  const DEG_PER_PX = 0.35, DRIFT = reduce ? 0 : 360 / 90;
  let drift = 0, spin = 0, target = 0, lastY = window.scrollY, last = null, raf = 0;

  const paint = () => {
    const a = drift + spin;
    outer.setAttribute('transform', 'rotate(' + a.toFixed(2) + ' 200 200)');
    inner.setAttribute('transform', 'rotate(' + (-a * 0.7).toFixed(2) + ' 200 200)');
  };
  const tick = (now) => {
    const dt = last === null ? 0 : Math.min(0.064, (now - last) / 1000);
    last = now;
    drift = (drift + DRIFT * dt) % 360;
    spin += (target - spin) * Math.min(1, dt * 9);
    paint();
    raf = requestAnimationFrame(tick);
  };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    target += (y - lastY) * DEG_PER_PX;
    lastY = y;
  }, { passive: true });

  new IntersectionObserver((es) => {
    es.forEach((e) => {
      if (e.isIntersecting && !raf) { last = null; raf = requestAnimationFrame(tick); }
      else if (!e.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; }
    });
  }).observe(wrap);
})();
