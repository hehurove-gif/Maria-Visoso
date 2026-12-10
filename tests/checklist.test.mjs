import test from 'node:test';
import assert from 'node:assert/strict';
import { parsear, aTexto, revisar, cotizar, marcadas } from '../public/js/checklist.js';

const TEXTO = `# Modalidad (uno, obligatorio)
* En línea
- Presencial +100%
# Extras (varios)
- Material +150
- Grabación +1,200`;

const srv = (extra) => ({ precio_base: 1000, personalizable: 1, grupos: parsear(TEXTO), ...extra });

test('lee el texto y lo regresa igual', () => {
  const g = parsear(TEXTO);
  assert.equal(revisar(g, 1), null);
  assert.equal(g[1].opciones[1].precio, 1200);
  assert.deepEqual(parsear(aTexto(g)), g);
});

test('un paréntesis que no es regla queda en el nombre', () => {
  assert.equal(parsear('# Horario (CDMX)\n- Tarde')[0].nombre, 'Horario (CDMX)');
});

test('errores de formato señalan la línea', () => {
  assert.throws(() => parsear('- suelta'), /Línea 1/);
  assert.throws(() => parsear('# A\nsin guion'), /Línea 2/);
});

test('suma pesos y porcentaje sobre la base', () => {
  const r = cotizar(srv(), [{ grupo: 'Modalidad', opciones: ['Presencial'] }, { grupo: 'Extras', opciones: ['Material'] }]);
  assert.equal(r.total, 2150);
});

test('sin precio base queda a cotizar', () => {
  assert.equal(cotizar(srv({ precio_base: null }), marcadas(parsear(TEXTO))).total, null);
});

test('rechaza lo obligatorio vacío, dos opciones en "uno" y opciones inventadas', () => {
  assert.throws(() => cotizar(srv(), []), /Falta elegir/);
  assert.throws(() => cotizar(srv(), [{ grupo: 'Modalidad', opciones: ['En línea', 'Presencial'] }]), /solo una/);
  assert.throws(() => cotizar(srv(), [{ grupo: 'Modalidad', opciones: ['Gratis'] }]), /cambió/);
});

test('un paquete fijo ignora la selección del navegador', () => {
  const r = cotizar(srv({ personalizable: 0 }), [{ grupo: 'Modalidad', opciones: ['Presencial'] }]);
  assert.equal(r.total, 1000);
  assert.deepEqual(r.detalle, [{ grupo: 'Modalidad', opciones: ['En línea'] }]);
});

test('un paquete fijo exige marcar lo obligatorio', () => {
  assert.match(revisar(parsear('# A (uno, obligatorio)\n- x'), 0), /paquete fijo/);
});
