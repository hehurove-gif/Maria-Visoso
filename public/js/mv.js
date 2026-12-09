// Utilidades compartidas: llamadas a la API y botón de Google (Google Identity Services).
(function () {
  async function api(path, opts) {
    const o = Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts);
    const r = await fetch(path, o);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(data.error || 'Ocurrió un error. Intenta de nuevo.');
      e.status = r.status;
      throw e;
    }
    return data;
  }

  function loadGsi() {
    return new Promise((resolve, reject) => {
      if (window.google && window.google.accounts) return resolve();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = resolve;
      s.onerror = () => reject(new Error('No se pudo cargar el inicio de sesión de Google.'));
      document.head.appendChild(s);
    });
  }

  window.MV = {
    api,
    async me() { return (await api('/api/me')).user; },
    async logout() { await api('/api/auth/logout', { method: 'POST' }); },
    async googleButton(el, onUser, onError) {
      try {
        const cfg = await api('/api/public/config');
        if (!cfg.googleClientId) throw new Error('El inicio de sesión con Google aún no está configurado.');
        await loadGsi();
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: async (resp) => {
            try {
              onUser((await api('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: resp.credential }) })).user);
            } catch (e) { onError(e); }
          },
        });
        window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'es' });
      } catch (e) { onError(e); }
    },
  };
})();
