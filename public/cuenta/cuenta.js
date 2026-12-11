(function () {
  const vista = document.getElementById('vista');
  const el = (tag, props, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => (k === 'class' ? (n.className = v) : n.setAttribute(k, v)));
    kids.forEach((k) => n.append(k));
    return n;
  };
  const MENSAJES = {
    pendiente: 'Tu registro está en revisión. María lo validará pronto.',
    aprobada: 'Tu registro está aprobado. ¡Bienvenida, bienvenido!',
    rechazada: 'No pudimos validar tu registro. Si crees que es un error, escríbele a María por WhatsApp.',
  };
  const ETIQUETAS = { pendiente: 'En revisión', aprobada: 'Aprobada', rechazada: 'No aprobada' };

  const pesos = (n) => '$' + Number(n).toLocaleString('es-MX') + ' MXN';
  const PAGOS = {
    pendiente: 'Por pagar', procesando: 'Pago en proceso', pagado: 'Pagado',
    reembolsado: 'Reembolsado', reembolso_parcial: 'Reembolso parcial',
  };

  async function pintarSolicitudes(caja) {
    let items;
    try { ({ items } = await MV.api('/api/mis-solicitudes')); } catch (e) { caja.replaceChildren(el('p', { class: 'error' }, e.message)); return; }
    if (!items.length) {
      caja.replaceChildren(el('p', {}, 'Aún no tienes solicitudes. '), el('a', { href: '/servicios/' }, 'Ver servicios'));
      return;
    }
    caja.replaceChildren(el('ul', { class: 'solicitudes' }, ...items.map((s, i) => {
      const estado = PAGOS[s.pago] || (s.estado === 'descartada' ? 'Cancelada' : 'María confirmará el monto');
      const li = el('li', {},
        el('strong', {}, s.servicio),
        el('span', {}, new Date(s.fecha * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' }) + ' · ' + estado + (s.monto && PAGOS[s.pago] ? ' · ' + pesos(s.monto) : '')));
      li.style.setProperty('--i', i);
      if (s.token) li.append(el('a', { class: s.pago === 'pendiente' ? 'btn btn-solid' : 'btn btn-line', href: '/pagar/?s=' + s.token }, s.pago === 'pendiente' ? 'Pagar' : 'Ver pago'));
      return li;
    })));
  }

  function pintarUsuario(u) {
    vista.replaceChildren();
    if (u.foto) vista.append(el('img', { class: 'avatar', src: u.foto, alt: '', referrerpolicy: 'no-referrer' }));
    vista.append(el('p', {}, u.nombre || u.email));
    vista.append(el('p', { class: 'status ' + u.status }, ETIQUETAS[u.status] || u.status));
    vista.append(el('p', {}, u.role === 'admin' ? 'Tienes acceso de administración.' : MENSAJES[u.status] || ''));
    if (u.role === 'admin') vista.append(el('a', { class: 'btn btn-solid', href: '/admin/' }, 'Abrir el panel'));
    const salir = el('button', { class: 'linklike', type: 'button' }, 'Cerrar sesión');
    salir.addEventListener('click', async () => {
      try { await MV.logout(); pintarLogin(); } catch (e) { salir.after(el('p', { class: 'error', role: 'alert' }, e.message)); }
    });
    vista.append(salir);
    const caja = el('div', {}, el('p', {}, 'Cargando…'));
    vista.append(el('h2', {}, 'Mis solicitudes'), caja);
    pintarSolicitudes(caja);
    MVUI.aparecer(vista);
  }

  function pintarLogin(error) {
    vista.replaceChildren(
      el('p', {}, 'Entra o crea tu cuenta con Google para ver tus solicitudes. María validará tu registro.'),
      el('div', { id: 'gbtn' }),
      el('p', { class: 'error', role: 'alert' }, error ? error.message : '')
    );
    const msg = vista.querySelector('.error');
    MV.googleButton(document.getElementById('gbtn'), pintarUsuario, (e) => { msg.textContent = e.message; });
    MVUI.aparecer(vista);
  }

  // La sesión terminó con la página abierta (otra pestaña cerró sesión, venció la cookie…)
  window.addEventListener('mv:sesion-vencida', () => pintarLogin(new Error('Tu sesión terminó. Entra de nuevo para continuar.')));

  MV.me().then((u) => (u ? pintarUsuario(u) : pintarLogin())).catch(() => pintarLogin());
})();
