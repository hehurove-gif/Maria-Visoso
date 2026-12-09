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

  function pintarUsuario(u) {
    vista.replaceChildren();
    if (u.foto) vista.append(el('img', { class: 'avatar', src: u.foto, alt: '', referrerpolicy: 'no-referrer' }));
    vista.append(el('p', {}, u.nombre || u.email));
    vista.append(el('p', { class: 'status ' + u.status }, ETIQUETAS[u.status] || u.status));
    vista.append(el('p', {}, u.role === 'admin' ? 'Tienes acceso de administración.' : MENSAJES[u.status] || ''));
    if (u.role === 'admin') vista.append(el('a', { class: 'btn btn-solid', href: '/admin/' }, 'Abrir el panel'));
    const salir = el('button', { class: 'linklike', type: 'button' }, 'Cerrar sesión');
    salir.addEventListener('click', async () => { await MV.logout(); pintarLogin(); });
    vista.append(salir);
  }

  function pintarLogin(error) {
    vista.replaceChildren(
      el('p', {}, 'Inicia sesión con Google para registrarte. María validará tu cuenta.'),
      el('div', { id: 'gbtn' }),
      el('p', { class: 'error', role: 'alert' }, error ? error.message : '')
    );
    const msg = vista.querySelector('.error');
    MV.googleButton(document.getElementById('gbtn'), pintarUsuario, (e) => { msg.textContent = e.message; });
  }

  MV.me().then((u) => (u ? pintarUsuario(u) : pintarLogin())).catch(() => pintarLogin());
})();
