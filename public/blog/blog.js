(function () {
  const main = document.getElementById('contenido');
  const id = new URLSearchParams(location.search).get('id');
  const el = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); return r.json(); };

  async function lista() {
    const { articulos } = await get('/api/public/config');
    main.replaceChildren(el('h1', 'Blog'));
    if (!articulos.length) { main.append(el('p', 'Pronto publicaremos los primeros artículos.')); return; }
    const ul = document.createElement('ul'); ul.className = 'cards';
    articulos.forEach((a) => {
      const li = document.createElement('li');
      li.append(el('h3', a.titulo));
      if (a.fecha) li.append(el('p', a.fecha));
      if (a.resumen) li.append(el('p', a.resumen));
      const l = el('a', 'Leer artículo'); l.href = '/blog/?id=' + a.id; li.append(l);
      ul.append(li);
    });
    main.append(ul);
  }

  async function articulo() {
    const a = await get('/api/public/articulos/' + encodeURIComponent(id));
    document.title = a.titulo + ' · María C. Visoso';
    main.replaceChildren(el('h1', a.titulo));
    if (a.fecha) main.append(Object.assign(el('p', a.fecha), { className: 'meta' }));
    a.cuerpo.split(/\n{2,}/).forEach((t) => { if (t.trim()) main.append(el('p', t.trim())); });
    const back = el('a', 'Volver al blog'); back.href = '/blog/'; main.append(back);
  }

  (id ? articulo() : lista()).catch(() => {
    main.replaceChildren(el('h1', 'No encontramos esto'), el('p', 'El artículo no existe o aún no está publicado.'));
    const back = el('a', 'Ir al blog'); back.href = '/blog/'; main.append(back);
  });
})();
