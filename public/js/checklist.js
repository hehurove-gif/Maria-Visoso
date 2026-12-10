// Reglas de la checklist, compartidas por el Worker, el panel y la página pública.
//
// Formato de texto:
//   # Modalidad (uno, obligatorio)     ← grupo: "uno" o "varios"; "obligatorio" opcional
//   * En línea                         ← * = marcada de inicio
//   - Presencial +100%                 ← +N% = porcentaje sobre el precio base
//   - Material impreso +150            ← +N = pesos

export function parsear(texto) {
  const grupos = [];
  String(texto || '').split(/\r?\n/).forEach((linea, i) => {
    const l = linea.trim();
    if (!l) return;
    const falla = (m) => { throw new Error(`Línea ${i + 1}: ${m}`); };
    if (l.startsWith('#')) {
      let nombre = l.slice(1).trim();
      let reglas = '';
      const m = nombre.match(/\(([^()]*)\)$/);
      if (m && /\b(uno|varios|obligatorio|opcional)\b/i.test(m[1])) {
        reglas = m[1].toLowerCase();
        nombre = nombre.slice(0, m.index).trim();
      }
      if (!nombre) falla('al grupo le falta el nombre.');
      grupos.push({ nombre, tipo: reglas.includes('varios') ? 'varios' : 'uno', obligatorio: reglas.includes('obligatorio'), opciones: [] });
      return;
    }
    if (!/^[-*]\s/.test(l)) falla('usa # para un grupo, - para una opción o * para una opción marcada.');
    if (!grupos.length) falla('antes de las opciones escribe un grupo con #.');
    let nombre = l.slice(2).trim();
    let precio = 0, porcentaje = 0;
    const m = nombre.match(/\s\+\s*\$?\s*(\d[\d,]*)\s*(%?)$/);
    if (m) {
      const n = Number(m[1].replace(/,/g, ''));
      if (m[2]) porcentaje = n; else precio = n;
      nombre = nombre.slice(0, m.index).trim();
    } else if (/\s\+\s*\$?\s*\d+([.,]\d+)*\s*(%|pesos|mxn)?\s*(mxn)?$/i.test(nombre)) {
      falla('no entendí el precio. Escríbelo en pesos enteros, como +150 o +100%.');
    }
    if (!nombre) falla('a la opción le falta el nombre.');
    grupos[grupos.length - 1].opciones.push({ nombre, precio, porcentaje, marcada: l[0] === '*' });
  });
  return grupos;
}

export function aTexto(grupos) {
  return (grupos || []).map((g) => [
    `# ${g.nombre} (${g.tipo}${g.obligatorio ? ', obligatorio' : ''})`,
    ...g.opciones.map((o) => `${o.marcada ? '*' : '-'} ${o.nombre}${o.precio ? ' +' + o.precio : o.porcentaje ? ' +' + o.porcentaje + '%' : ''}`),
  ].join('\n')).join('\n');
}

/** Devuelve el mensaje de error o null si la checklist es válida. */
export function revisar(grupos, personalizable) {
  if (!Array.isArray(grupos) || grupos.length > 12) return 'La checklist admite máximo 12 grupos.';
  const vistos = new Set();
  for (const g of grupos) {
    if (!g || typeof g.nombre !== 'string' || !g.nombre.trim() || g.nombre.length > 80) return 'Cada grupo necesita un nombre de hasta 80 caracteres.';
    if (vistos.has(g.nombre)) return `El grupo "${g.nombre}" está repetido.`;
    vistos.add(g.nombre);
    if (g.tipo !== 'uno' && g.tipo !== 'varios') return `"${g.nombre}": el tipo debe ser "uno" o "varios".`;
    if (!Array.isArray(g.opciones) || !g.opciones.length || g.opciones.length > 30) return `"${g.nombre}" necesita entre 1 y 30 opciones.`;
    const nombres = new Set();
    for (const o of g.opciones) {
      if (!o || typeof o.nombre !== 'string' || !o.nombre.trim() || o.nombre.length > 120) return `"${g.nombre}": cada opción necesita un nombre de hasta 120 caracteres.`;
      if (nombres.has(o.nombre)) return `"${g.nombre}": la opción "${o.nombre}" está repetida.`;
      nombres.add(o.nombre);
      if (!Number.isInteger(o.precio) || o.precio < 0 || o.precio > 1000000) return `"${o.nombre}": precio inválido.`;
      if (!Number.isInteger(o.porcentaje) || o.porcentaje < 0 || o.porcentaje > 500) return `"${o.nombre}": porcentaje inválido.`;
    }
    const marcadas = g.opciones.filter((o) => o.marcada).length;
    if (g.tipo === 'uno' && marcadas > 1) return `"${g.nombre}": solo puede haber una opción marcada.`;
    if (!personalizable && g.obligatorio && !marcadas) return `"${g.nombre}": en un paquete fijo marca con * la opción incluida.`;
  }
  return null;
}

/** Selección de inicio: [{ grupo, opciones: [nombre] }] */
export const marcadas = (grupos) =>
  grupos.map((g) => ({ grupo: g.nombre, opciones: g.opciones.filter((o) => o.marcada).map((o) => o.nombre) }));

/** Valida lo elegido y calcula el total. En paquetes fijos se ignora lo que mande el navegador. */
export function cotizar(servicio, seleccion) {
  const elegida = servicio.personalizable ? seleccion : marcadas(servicio.grupos);
  if (!Array.isArray(elegida)) throw new Error('Selección inválida.');
  const porGrupo = new Map(elegida.map((s) => [s && s.grupo, s && s.opciones]));
  const cambio = 'El servicio cambió. Recarga la página.';
  if ([...porGrupo.keys()].some((n) => !servicio.grupos.some((g) => g.nombre === n))) throw new Error(cambio);
  let fijo = 0, pct = 0;
  const detalle = [];
  for (const g of servicio.grupos) {
    const lista = porGrupo.get(g.nombre) || [];
    if (!Array.isArray(lista)) throw new Error('Selección inválida.');
    const nombres = [...new Set(lista)];
    if (g.tipo === 'uno' && nombres.length > 1) throw new Error(`Elige solo una opción en "${g.nombre}".`);
    if (g.obligatorio && !nombres.length) throw new Error(`Falta elegir "${g.nombre}".`);
    for (const n of nombres) {
      const o = g.opciones.find((x) => x.nombre === n);
      if (!o) throw new Error(cambio);
      fijo += o.precio;
      pct += o.porcentaje;
    }
    if (nombres.length) detalle.push({ grupo: g.nombre, opciones: nombres });
  }
  const base = servicio.precio_base;
  const total = base === null || base === undefined ? null : base + fijo + Math.round((base * pct) / 100);
  return { total, detalle };
}

export const pesos = (n) =>
  n === null || n === undefined ? 'A cotizar' : '$' + Number(n).toLocaleString('es-MX') + ' MXN';
