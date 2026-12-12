(function () {
  const app = document.getElementById('app');

  // Crea elementos con textContent: nunca se inserta HTML de la base de datos.
  const h = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked') n.checked = !!v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => n.append(c == null ? '' : c));
    return n;
  };
  // Sesión vencida con el panel abierto: se vuelve a la pantalla de entrada (ver mv.js).
  window.addEventListener('mv:sesion-vencida', () => login(new Error('Tu sesión terminó. Entra de nuevo para continuar.')));
  // Botón de una fila: queda ocupado mientras guarda, así un doble clic no repite la acción.
  // El botón que envió el formulario; si el navegador no lo informa (requestSubmit), el primero de tipo submit.
  const botonDe = (ev) => ev.submitter || ev.target.querySelector('[type=submit]');
  const una = (fn, texto) => (ev) => MVUI.una(ev.currentTarget, fn, texto);
  const fecha = (t) => (t ? new Date(t * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const si = (v) => h('span', { class: 'pill ' + (v ? 'si' : 'no') }, v ? 'Sí' : 'No');

  const DEFS = {
    eventos: {
      titulo: 'Próximas fechas', nuevo: 'Nueva fecha',
      cols: [['tipo', 'Tipo'], ['fecha', 'Fecha'], ['lugar', 'Lugar'], ['cupo', 'Cupo'], ['publicado', 'Publicado', 'bool']],
      campos: [
        { k: 'tipo', l: 'Tipo (círculo, retiro, taller…)', req: 1 },
        { k: 'fecha', l: 'Fecha y hora', req: 1, ph: 'Sábado 17 de enero, 10:00' },
        { k: 'lugar', l: 'Lugar', ph: 'En línea, hacienda…' },
        { k: 'cupo', l: 'Cupo', ph: '12 lugares' },
        { k: 'orden', l: 'Orden (menor primero)', type: 'number' },
        { k: 'publicado', l: 'Publicar en el sitio', type: 'bool' },
      ],
    },
    testimonios: {
      titulo: 'Testimonios', nuevo: 'Nuevo testimonio',
      cols: [['texto', 'Testimonio'], ['nombre', 'Nombre'], ['permiso', 'Permiso', 'bool'], ['publicado', 'Publicado', 'bool']],
      valida: (b) => (b.publicado && !b.permiso ? 'Para publicar un testimonio marca primero que la persona dio su permiso.' : null),
      campos: [
        { k: 'texto', l: 'Testimonio', req: 1, area: 1 },
        { k: 'nombre', l: 'Nombre' },
        { k: 'contexto', l: 'Contexto (ej. participante de un círculo)' },
        { k: 'permiso', l: 'La persona dio su permiso para publicarlo', type: 'bool' },
        { k: 'publicado', l: 'Publicar en el sitio (requiere permiso)', type: 'bool' },
      ],
    },
    recursos: {
      titulo: 'Recursos gratuitos', nuevo: 'Nuevo recurso',
      cols: [['titulo', 'Título'], ['enlace', 'Enlace'], ['orden', 'Orden'], ['publicado', 'Publicado', 'bool']],
      campos: [
        { k: 'titulo', l: 'Título', req: 1 },
        { k: 'descripcion', l: 'Descripción corta', area: 1, rows: 3, max: 400 },
        { k: 'enlace', l: 'Enlace (https://…)', req: 1, type: 'url', ph: 'https://…', pattern: 'https://.+', title: 'El enlace debe empezar con https://' },
        { k: 'orden', l: 'Orden (menor primero)', type: 'number' },
        { k: 'publicado', l: 'Publicar en el sitio', type: 'bool' },
      ],
    },
    articulos: {
      titulo: 'Blog', nuevo: 'Nuevo artículo',
      cols: [['titulo', 'Título'], ['fecha', 'Fecha'], ['publicado', 'Publicado', 'bool']],
      campos: [
        { k: 'titulo', l: 'Título', req: 1 },
        { k: 'fecha', l: 'Fecha a mostrar', ph: '9 de diciembre de 2026' },
        { k: 'resumen', l: 'Resumen (aparece en las tarjetas)', area: 1, rows: 3, max: 300 },
        { k: 'cuerpo', l: 'Artículo (deja una línea en blanco entre párrafos)', req: 1, area: 1, rows: 14, max: 20000 },
        { k: 'publicado', l: 'Publicar en el sitio', type: 'bool' },
      ],
    },
    vales: {
      titulo: 'Vales de regalo', nuevo: 'Nuevo vale',
      cols: [['codigo', 'Código'], ['servicio', 'Regalo'], ['comprador', 'Comprador'], ['destinatario', 'Para'], ['canjeado', 'Canjeado', 'bool']],
      campos: [
        { k: 'servicio', l: 'Qué se regala', req: 1, ph: 'Sesiones, círculo, retiro…' },
        { k: 'comprador', l: 'Quién lo compra', req: 1 },
        { k: 'destinatario', l: 'Para quién' },
        { k: 'canjeado', l: 'Ya fue canjeado', type: 'bool' },
      ],
    },
  };
  const TABS = [['resumen', 'Resumen'], ['users', 'Clientes'], ['servicios', 'Servicios'], ['solicitudes', 'Solicitudes'], ['eventos', 'Fechas'], ['testimonios', 'Testimonios'], ['recursos', 'Recursos'], ['articulos', 'Blog'], ['vales', 'Vales'], ['ajustes', 'Ajustes']];

  // ---------- Arranque ----------
  async function boot() {
    let user;
    try { user = await MV.me(); } catch (e) { return pantalla(e.message); }
    if (!user) return login();
    if (user.role !== 'admin') {
      return pantalla('Esta cuenta no tiene acceso de administración.', user);
    }
    shell(user);
  }

  function pantalla(msg, user) {
    app.replaceChildren(h('div', { class: 'a-login' },
      h('h1', {}, 'Panel'), h('p', {}, msg),
      user && h('button', { class: 'btn btn-line', onclick: async () => { await MV.logout(); boot(); } }, 'Cerrar sesión'),
      h('a', { href: '/' }, 'Volver al sitio')));
  }

  function login(error) {
    const msg = h('p', { class: 'a-msg err', role: 'alert' }, error ? error.message : '');
    const btn = h('div');
    app.replaceChildren(h('div', { class: 'a-login' }, h('h1', {}, 'Panel de administración'),
      h('p', {}, 'Inicia sesión con la cuenta de Google autorizada.'), btn, msg));
    MV.googleButton(btn, () => boot(), (e) => { msg.textContent = e.message; });
  }

  function shell(user) {
    const main = h('main', { class: 'a-main', id: 'panel', tabindex: '-1' });
    const tabs = h('nav', { class: 'a-tabs', role: 'tablist', 'aria-label': 'Secciones' });
    const go = (id) => {
      tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.id === id)));
      main.replaceChildren(h('p', { class: 'loading' }, 'Cargando…'));
      VISTAS[id](main).catch((e) => main.replaceChildren(
        h('p', { class: 'a-msg err', role: 'alert' }, e.message),
        h('button', { class: 'btn-sm', onclick: () => go(id) }, 'Reintentar')));
    };
    TABS.forEach(([id, l]) => tabs.append(h('button', { role: 'tab', 'data-id': id, onclick: () => go(id) }, l)));
    app.replaceChildren(
      h('header', { class: 'a-head' },
        h('strong', {}, 'Panel · María C. Visoso'),
        h('div', { class: 'who' },
          user.foto && h('img', { class: 'avatar', src: user.foto, alt: '', referrerpolicy: 'no-referrer' }),
          h('span', {}, user.email),
          h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'Ver sitio'),
          h('button', { class: 'btn-sm', onclick: async () => { await MV.logout(); boot(); } }, 'Salir'))),
      tabs, main);
    go('resumen');
  }

  // ---------- Vistas ----------
  const VISTAS = {
    async resumen(main) {
      const m = await MV.api('/api/admin/metrics');
      const card = (n, l) => h('div', { class: 'a-card' }, h('b', {}, String(n)), h('span', {}, l));
      const barras = (serie, vacio) => {
        if (!serie.length) return h('p', { class: 'a-bar-empty' }, vacio);
        const max = Math.max(...serie.map((d) => d.n));
        return h('div', { class: 'a-bars' }, serie.map((d, i) =>
          h('i', { style: `height:${Math.max(4, (d.n / max) * 100)}%;--i:${i}`, title: `${d.dia}: ${d.n}` })));
      };
      main.replaceChildren(
        h('h2', {}, 'Resumen'),
        h('div', { class: 'a-cards' },
          card(m.clientes.total, 'Clientes registrados'),
          card(m.clientes.pendiente, 'Por validar'),
          card(m.clientes.aprobada, 'Aprobados'),
          card(m.registros.dias7, 'Registros (7 días)'),
          card(m.inicios.personas7, 'Personas activas (7 días)'),
          card(m.inicios.personas30, 'Personas activas (30 días)')),
        h('h3', {}, 'Registros nuevos por día (30 días)'), barras(m.registros.porDia, 'Aún no hay registros en este periodo.'),
        h('h3', {}, 'Inicios de sesión por día (30 días)'), barras(m.inicios.porDia, 'Aún no hay inicios de sesión en este periodo.'),
        h('div', { class: 'a-cards' },
          card(`${m.eventos.publicados} de ${m.eventos.total}`, 'Fechas publicadas'),
          card(`${m.testimonios.publicados} de ${m.testimonios.total}`, 'Testimonios publicados'),
          card(`${m.vales.canjeados} de ${m.vales.total}`, 'Vales canjeados')),
        h('p', { class: 'a-bar-empty' }, 'Las métricas cuentan registros e inicios de sesión de clientes; no se rastrean visitas anónimas al sitio.'));
    },

    async users(main) {
      const { items } = await MV.api('/api/admin/users');
      const msg = h('p', { class: 'a-msg', role: 'status' });
      const cambiar = async (u, status) => {
        try { await MV.api('/api/admin/users/' + u.id, { method: 'PATCH', body: JSON.stringify({ status }) }); VISTAS.users(main); }
        catch (e) { msg.className = 'a-msg err'; msg.textContent = e.message; }
      };
      const borrar = async (u) => {
        if (!confirm(`¿Eliminar a ${u.email}? Se borran su registro y su historial de inicios de sesión.`)) return;
        try { await MV.api('/api/admin/users/' + u.id, { method: 'DELETE' }); VISTAS.users(main); }
        catch (e) { msg.className = 'a-msg err'; msg.textContent = e.message; }
      };
      const orden = { pendiente: 0, aprobada: 1, rechazada: 2 };
      items.sort((a, b) => (a.role === 'admin') - (b.role === 'admin') || orden[a.status] - orden[b.status]);
      main.replaceChildren(
        h('div', { class: 'a-toolbar' }, h('h2', {}, 'Clientes'), h('span', {}, `${items.length} personas`)),
        msg,
        items.length ? h('div', { class: 'a-table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Persona', 'Estado', 'Registro', 'Último acceso', 'Accesos', ''].map((t) => h('th', {}, t)))),
          h('tbody', {}, items.map((u) => h('tr', {},
            h('td', {}, h('strong', {}, u.nombre || '—'), h('br'), u.email, u.role === 'admin' ? ' (admin)' : ''),
            h('td', {}, h('span', { class: 'pill ' + u.status }, u.status)),
            h('td', {}, fecha(u.created_at)), h('td', {}, fecha(u.last_login_at)), h('td', {}, String(u.login_count)),
            h('td', { class: 'acciones' }, u.role === 'admin' ? '' : [
              u.status !== 'aprobada' && h('button', { class: 'btn-sm', onclick: una(() => cambiar(u, 'aprobada')) }, 'Aprobar'), ' ',
              u.status !== 'rechazada' && h('button', { class: 'btn-sm', onclick: una(() => cambiar(u, 'rechazada')) }, 'Rechazar'), ' ',
              h('button', { class: 'btn-sm peligro', onclick: una(() => borrar(u)) }, 'Eliminar')])))
          ))) : h('p', {}, 'Todavía no hay clientes registrados.'));
    },

    ajustes: async (main) => {
      const s = await MV.api('/api/admin/ajustes');
      const msg = h('p', { class: 'a-msg', role: 'status', id: 'a-msg' });
      const wa = h('input', { id: 'a-wa', value: s.whatsapp || '', inputmode: 'tel', placeholder: '5255…', maxlength: 25 });
      const libro = h('input', { id: 'a-libro', value: s.libroUrl || '', placeholder: 'https://…', maxlength: 300, pattern: 'https://.+', title: 'El enlace debe empezar con https://' });
      const sobre = h('textarea', { id: 'a-sobre', rows: 8, maxlength: 1500, placeholder: 'Si lo dejas vacío, se muestra el texto por defecto.' });
      sobre.value = s.sobreMi || '';
      const pagos = h('input', { id: 'a-pagos', type: 'checkbox', checked: !!s.pagosActivos });
      main.replaceChildren(h('h2', {}, 'Ajustes del sitio'), h('form', {
        class: 'a-form', onsubmit: (ev) => {
          ev.preventDefault();
          const fallo = (m, campo) => { msg.className = 'a-msg err'; MVUI.error(msg, m, campo); };
          // Mismas reglas que el servidor: se avisa sin esperar el viaje
          const digitos = wa.value.replace(/\D/g, '');
          if (wa.value.trim() && (digitos.length < 8 || digitos.length > 15)) return fallo('El WhatsApp debe tener entre 8 y 15 dígitos, con lada de país.', wa);
          if (libro.value.trim() && !/^https:\/\/\S+\.\S+$/.test(libro.value.trim())) return fallo('El enlace del libro debe ser completo y empezar con https://', libro);
          MVUI.limpiar(ev.target, null);
          return MVUI.una(botonDe(ev), async () => {
            try {
              await MV.api('/api/admin/ajustes', { method: 'PUT', body: JSON.stringify({ whatsapp: wa.value, libroUrl: libro.value, sobreMi: sobre.value, pagosActivos: pagos.checked }) });
              msg.className = 'a-msg ok'; msg.textContent = 'Guardado. El sitio lo mostrará en menos de un minuto.'; MVUI.aparecer(msg);
            } catch (e) { fallo(e.message); }
          }, 'Guardando…');
        } },
        h('label', { for: 'a-wa' }, 'WhatsApp (con lada de país, solo números)', wa),
        h('label', { for: 'a-libro' }, 'Enlace de Amazon del libro', libro),
        h('label', { for: 'a-sobre' }, 'Texto de la sección «Sobre mí» (deja una línea en blanco entre párrafos)', sobre),
        h('label', { class: 'radio' }, pagos, 'Pagos en línea activos (enciéndelo cuando Stripe esté conectado)'),
        h('div', { class: 'fila' }, h('button', { class: 'btn btn-solid', type: 'submit' }, 'Guardar ajustes')), msg));
    },
  };

  // ---------- Servicios (checklist) y solicitudes ----------
  const PLANTILLA = `# Tipo de reunión (uno, obligatorio)
* 1 a 1
- En equipo
# Modalidad (uno, obligatorio)
* En línea
- Presencial
# Horario preferido (uno, obligatorio)
- Entre semana por la mañana
- Entre semana por la tarde
- Fin de semana
# Extras (varios)
- Ejemplar firmado del libro`;

  VISTAS.servicios = async function (main) {
    const [C, { armador }, { items }] = await Promise.all([
      import('/js/checklist.js'), import('/js/armador.js'), MV.api('/api/admin/servicios'),
    ]);
    const msg = h('p', { class: 'a-msg', role: 'status' });
    const form = h('form', { class: 'a-form', hidden: true });
    const error = (e) => { msg.className = 'a-msg err'; msg.textContent = e.message; };

    // editando = id del servicio que se reemplaza, o null para crear uno nuevo.
    const abrir = (row, editando) => {
      const v = row || { publico: 'personas', personalizable: 1, orden: 0 };
      const titulo = h('input', { id: 's-titulo', value: v.titulo || '', required: true, maxlength: 120 });
      const desc = h('textarea', { id: 's-desc', rows: 3, maxlength: 600 });
      desc.value = v.descripcion || '';
      const publico = h('select', { id: 's-publico' },
        [['personas', 'Personas'], ['organizaciones', 'Organizaciones'], ['ambos', 'Ambos']].map(([k, l]) => h('option', { value: k }, l)));
      publico.value = v.publico;
      const precio = h('input', { id: 's-precio', type: 'number', min: 0, max: 1000000, step: 1, value: v.precio_base ?? '', placeholder: 'Vacío = a cotizar' });
      const perso = h('input', { id: 's-perso', type: 'checkbox', checked: !!v.personalizable });
      const lista = h('textarea', { id: 's-lista', rows: 16, spellcheck: 'false' });
      lista.value = row ? C.aTexto(row.grupos) : PLANTILLA;
      const orden = h('input', { id: 's-orden', type: 'number', min: 0, value: v.orden });
      const pub = h('input', { id: 's-pub', type: 'checkbox', checked: !!v.publicado });
      const vista = h('div', { class: 'card' });
      const datos = () => ({
        titulo: titulo.value, descripcion: desc.value, publico: publico.value,
        precio_base: precio.value === '' ? null : Number(precio.value),
        personalizable: perso.checked, grupos: C.parsear(lista.value), orden: Number(orden.value || 0), publicado: pub.checked,
      });
      const previa = () => {
        try {
          const d = datos();
          const mal = C.revisar(d.grupos, d.personalizable);
          if (mal) throw new Error(mal);
          vista.replaceChildren(h('h3', {}, d.titulo || 'Vista previa'), armador(d).node);
        } catch (e) { vista.replaceChildren(h('p', { class: 'a-msg err' }, e.message)); }
      };
      form.oninput = previa;
      form.onsubmit = (ev) => {
        ev.preventDefault();
        return MVUI.una(botonDe(ev), async () => {
          try {
            const d = datos(); // revisa la checklist antes de enviar
            const mal = C.revisar(d.grupos, d.personalizable);
            if (mal) throw new Error(mal);
            if (!d.titulo.trim()) { titulo.focus(); throw new Error('El servicio necesita un nombre.'); }
            await MV.api('/api/admin/servicios' + (editando ? '/' + editando : ''), { method: editando ? 'PUT' : 'POST', body: JSON.stringify(d) });
            await VISTAS.servicios(main);
            const aviso = main.querySelector('.a-msg');
            aviso.className = 'a-msg ok';
            aviso.textContent = d.publicado ? 'Guardado y publicado.' : 'Guardado como borrador (no se ve en el sitio).';
            MVUI.aparecer(aviso);
          } catch (e) { error(e); }
        }, 'Guardando…');
      };
      const campo = (l, input) => h('label', { for: input.id }, l, input);
      const marca = (l, input) => h('label', { for: input.id, class: 'radio' }, input, l);
      form.replaceChildren(
        h('h3', {}, editando ? 'Editar servicio' : 'Nuevo servicio'),
        campo('Nombre del servicio o paquete', titulo),
        campo('Descripción', desc),
        campo('Para quién', publico),
        campo('Costo base en pesos', precio),
        marca('Personalizable (si lo apagas es un paquete fijo con lo marcado con *)', perso),
        campo('Checklist completa (puedes pegarla de una vez)', lista),
        h('p', { class: 'a-bar-empty' }, '# grupo (uno | varios, obligatorio) · - opción · * opción marcada · +150 suma pesos · +100% suma ese porcentaje del costo base'),
        vista,
        campo('Orden (menor primero)', orden),
        marca('Publicar en el sitio', pub),
        h('div', { class: 'fila' },
          h('button', { class: 'btn btn-solid', type: 'submit' }, 'Guardar'),
          h('button', { class: 'btn btn-line', type: 'button', onclick: () => { form.hidden = true; } }, 'Cancelar')));
      form.hidden = false;
      previa();
      titulo.focus();
    };

    const borrar = async (row) => {
      if (!confirm(`¿Eliminar "${row.titulo}"? Las solicitudes ya recibidas se conservan.`)) return;
      try { await MV.api('/api/admin/servicios/' + row.id, { method: 'DELETE' }); await VISTAS.servicios(main); }
      catch (e) { error(e); }
    };

    main.replaceChildren(
      h('div', { class: 'a-toolbar' }, h('h2', {}, 'Servicios'), h('button', { class: 'btn btn-solid', onclick: () => abrir(null, null) }, 'Nuevo servicio')),
      msg, form,
      items.length ? h('div', { class: 'a-table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Servicio', 'Costo base', 'Tipo', 'Publicado', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, items.map((row) => h('tr', {},
          h('td', {}, row.titulo), h('td', {}, C.pesos(row.precio_base)),
          h('td', {}, row.personalizable ? 'Personalizable' : 'Paquete fijo'), h('td', {}, si(row.publicado)),
          h('td', { class: 'acciones' },
            h('button', { class: 'btn-sm', onclick: () => abrir(row, row.id) }, 'Editar'), ' ',
            h('button', { class: 'btn-sm', onclick: () => abrir({ ...row, titulo: row.titulo + ' (copia)', publicado: 0 }, null) }, 'Duplicar'), ' ',
            h('button', { class: 'btn-sm peligro', onclick: una(() => borrar(row)) }, 'Eliminar'))))))
      ) : h('p', {}, 'Aún no hay servicios. Crea el primero: la checklist ya viene prellenada como plantilla.'));
  };

  VISTAS.solicitudes = async function (main) {
    const [C, { items, pagosActivos }] = await Promise.all([import('/js/checklist.js'), MV.api('/api/admin/solicitudes')]);
    const msg = h('p', { class: 'a-msg', role: 'status' });
    const hacer = async (ruta, opts) => {
      try { await MV.api('/api/admin/solicitudes/' + ruta, opts); await VISTAS.solicitudes(main); }
      catch (e) { msg.className = 'a-msg err'; msg.textContent = e.message; }
    };
    const estado = (r, nuevo) => hacer(r.id, { method: 'PATCH', body: JSON.stringify({ estado: nuevo }) });
    const errorMonto = (m, campo) => { msg.className = 'a-msg err'; MVUI.error(msg, m, campo); };

    const PAGO = { pagado: ['si', 'pagado'], procesando: ['pendiente', 'en proceso'], pendiente: ['pendiente', 'por pagar'], reembolsado: ['no', 'reembolsado'], reembolso_parcial: ['no', 'reembolso parcial'] };
    const cobro = (r) => {
      const [clase, texto] = PAGO[r.pago] || [];
      const nodos = [];
      if (texto) nodos.push(h('div', {}, h('span', { class: 'pill ' + clase }, texto), r.monto_cobrar ? ' ' + C.pesos(r.monto_cobrar) : ''));
      if (r.pagoDoble) nodos.push(h('div', { class: 'a-msg err' }, 'Hay dos pagos: revisa en Stripe y reembolsa uno.'));
      if ((r.pago !== 'sin_cobro' && r.pago !== 'pendiente') || r.estado === 'descartada') return nodos;

      const monto = h('input', { type: 'number', min: 10, max: 999999, step: 1, value: r.monto_cobrar || r.total || '', 'aria-label': 'Monto a cobrar en pesos', class: 'a-monto' });
      const fijar = (valor) => hacer(`${r.id}/cobro`, { method: 'PUT', body: JSON.stringify({ monto: valor }) });
      // Los inputs de monto no están en un <form>: el navegador no valida solo, se revisa aquí.
      const cobrar = () => {
        const n = Number(monto.value);
        if (monto.value.trim() === '' || !Number.isInteger(n) || n < 10 || n > 999999) {
          return errorMonto('El monto debe ser un número entero de pesos, entre $10 y $999,999.', monto);
        }
        monto.removeAttribute('aria-invalid');
        return fijar(n);
      };
      monto.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') cobrar(); });
      monto.addEventListener('input', () => monto.removeAttribute('aria-invalid'));
      nodos.push(h('div', { class: 'a-cobro' }, '$', monto,
        h('button', { class: 'btn-sm', onclick: una(cobrar) }, r.pago === 'pendiente' ? 'Cambiar' : 'Cobrar')));
      if (r.pago === 'pendiente' && r.token) {
        const link = `${location.origin}/pagar/?s=${r.token}`;
        const aviso = `Hola ${r.nombre}, aquí está tu link para pagar «${r.servicio_titulo}»: ${link}`;
        const tel = /^\d+$/.test(r.contacto) ? (r.contacto.length === 10 ? '52' + r.contacto : r.contacto) : null;
        nodos.push(h('div', { class: 'a-cobro' },
          h('button', { class: 'btn-sm', onclick: async () => {
            try { await navigator.clipboard.writeText(link); msg.className = 'a-msg ok'; msg.textContent = 'Link de pago copiado.'; }
            catch { prompt('Copia el link de pago:', link); }
          } }, 'Copiar link'),
          h('a', { class: 'btn-sm', target: '_blank', rel: 'noopener', href: tel
            ? `https://wa.me/${tel}?text=${encodeURIComponent(aviso)}`
            : `mailto:${encodeURIComponent(r.contacto).replace('%40', '@')}?subject=${encodeURIComponent('Tu link de pago')}&body=${encodeURIComponent(aviso)}` }, tel ? 'WhatsApp' : 'Correo'),
          h('button', { class: 'btn-sm peligro', onclick: una(() => fijar(null)) }, 'Quitar cobro')));
      }
      return nodos;
    };
    main.replaceChildren(
      h('div', { class: 'a-toolbar' }, h('h2', {}, 'Solicitudes'), h('span', {}, `${items.filter((r) => r.estado === 'nueva').length} nuevas`)),
      msg,
      pagosActivos ? '' : h('p', { class: 'a-bar-empty' }, 'El pago en línea está apagado: el link se puede enviar, pero no dejará pagar hasta conectar Stripe y activarlo en Ajustes.'),
      items.length ? h('div', { class: 'a-table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Persona', 'Pidió', 'Total', 'Cobro', 'Estado', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, items.map((r) => h('tr', {},
          h('td', {}, h('strong', {}, r.nombre), h('br'), r.contacto, h('br'), fecha(r.created_at)),
          h('td', {}, h('strong', {}, r.servicio_titulo),
            r.seleccion.map((s) => h('div', {}, `${s.grupo}: ${s.opciones.join(', ')}`)),
            r.notas ? h('div', {}, h('em', {}, r.notas)) : ''),
          h('td', {}, C.pesos(r.total)),
          h('td', {}, cobro(r)),
          h('td', {}, h('span', { class: 'pill ' + (r.estado === 'nueva' ? 'pendiente' : r.estado === 'atendida' ? 'si' : 'no') }, r.estado)),
          h('td', { class: 'acciones' },
            r.estado !== 'atendida' && h('button', { class: 'btn-sm', onclick: una(() => estado(r, 'atendida')) }, 'Atendida'), ' ',
            r.estado !== 'descartada' && h('button', { class: 'btn-sm', onclick: una(() => estado(r, 'descartada')) }, 'Descartar'), ' ',
            h('button', { class: 'btn-sm peligro', onclick: una(() => confirm('¿Eliminar esta solicitud?') && hacer(r.id, { method: 'DELETE' })) }, 'Eliminar'))))))
      ) : h('p', {}, 'Todavía no llegan solicitudes.'));
  };

  // CRUD genérico para fechas, testimonios y vales
  Object.keys(DEFS).forEach((name) => {
    VISTAS[name] = async function (main) {
      const def = DEFS[name];
      const { items } = await MV.api('/api/admin/' + name);
      const msg = h('p', { class: 'a-msg', role: 'status', id: `msg-${name}` });
      let editando = null;
      const form = h('form', { class: 'a-form', hidden: true });
      const titulo = h('h3');

      const abrir = (row) => {
        editando = row;
        titulo.textContent = row ? 'Editar' : def.nuevo;
        form.replaceChildren(titulo);
        def.campos.forEach((c) => {
          const id = `f-${name}-${c.k}`;
          const val = row ? row[c.k] : (c.type === 'bool' ? 0 : '');
          let input;
          if (c.type === 'bool') input = h('input', { id, type: 'checkbox', checked: !!val });
          else if (c.area) input = h('textarea', { id, rows: c.rows || 4, maxlength: c.max || 1200, required: !!c.req }), input.value = val ?? '';
          else input = h('input', { id, type: c.type || 'text', placeholder: c.ph, value: val ?? '', required: !!c.req, pattern: c.pattern, title: c.title, maxlength: c.type ? null : 160 });
          input.dataset.k = c.k;
          form.append(h('label', { for: id, class: c.type === 'bool' ? 'radio' : '' }, c.type === 'bool' ? [input, c.l] : [c.l, input]));
        });
        form.append(h('div', { class: 'fila' },
          h('button', { class: 'btn btn-solid', type: 'submit' }, 'Guardar'),
          h('button', { class: 'btn btn-line', type: 'button', onclick: () => { form.hidden = true; } }, 'Cancelar')));
        form.hidden = false;
        form.querySelector('input, textarea').focus();
      };

      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const body = {};
        form.querySelectorAll('[data-k]').forEach((i) => {
          body[i.dataset.k] = i.type === 'checkbox' ? i.checked : (i.type === 'number' ? (i.value === '' ? 0 : Number(i.value)) : i.value);
        });
        const fallo = (m, campo) => { msg.className = 'a-msg err'; MVUI.error(msg, m, campo, form); };
        // "required" deja pasar un texto de solo espacios: se revisa aquí
        const vacio = def.campos.find((c) => c.req && c.type !== 'bool' && !String(body[c.k] ?? '').trim());
        if (vacio) return fallo(`Falta completar: ${vacio.l.replace(/\s*\(.*$/, '')}.`, form.querySelector(`[data-k="${vacio.k}"]`));
        const mal = def.valida && def.valida(body);
        if (mal) return fallo(mal, form.querySelector('[data-k="permiso"]'));
        MVUI.limpiar(form, null);
        return MVUI.una(botonDe(ev), async () => {
          try {
            await MV.api(`/api/admin/${name}${editando ? '/' + editando.id : ''}`, { method: editando ? 'PATCH' : 'POST', body: JSON.stringify(body) });
            VISTAS[name](main);
          } catch (e) { fallo(e.message); }
        }, 'Guardando…');
      });

      const borrar = async (row) => {
        if (!confirm('¿Eliminar este registro? No se puede deshacer.')) return;
        try { await MV.api(`/api/admin/${name}/${row.id}`, { method: 'DELETE' }); VISTAS[name](main); }
        catch (e) { msg.className = 'a-msg err'; msg.textContent = e.message; }
      };

      main.replaceChildren(
        h('div', { class: 'a-toolbar' }, h('h2', {}, def.titulo), h('button', { class: 'btn btn-solid', onclick: () => abrir(null) }, def.nuevo)),
        form, msg,
        items.length ? h('div', { class: 'a-table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, [...def.cols.map(([, l]) => h('th', {}, l)), h('th')])),
          h('tbody', {}, items.map((row) => h('tr', {},
            def.cols.map(([k, , t]) => h('td', {}, t === 'bool' ? si(row[k]) : (row[k] ?? ''))),
            h('td', { class: 'acciones' },
              h('button', { class: 'btn-sm', onclick: () => abrir(row) }, 'Editar'), ' ',
              h('button', { class: 'btn-sm peligro', onclick: una(() => borrar(row)) }, 'Eliminar'))))))
        ) : h('p', {}, 'Aún no hay registros. Crea el primero con el botón de arriba.'));
    };
  });

  boot();
})();
