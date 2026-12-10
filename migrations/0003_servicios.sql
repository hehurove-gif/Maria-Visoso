-- Servicios que se arman como una checklist (paquete fijo o personalizable) y las
-- solicitudes que envían las personas. Los precios son pesos MXN enteros.
CREATE TABLE servicios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  descripcion TEXT,
  publico TEXT NOT NULL DEFAULT 'personas' CHECK (publico IN ('personas', 'organizaciones', 'ambos')),
  precio_base INTEGER,                 -- NULL = "a cotizar"
  personalizable INTEGER NOT NULL DEFAULT 1,
  grupos TEXT NOT NULL DEFAULT '[]',   -- checklist completa en JSON
  orden INTEGER NOT NULL DEFAULT 0,
  publicado INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Se guarda una copia de lo elegido: editar o borrar el servicio no altera solicitudes pasadas.
CREATE TABLE solicitudes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  servicio_id INTEGER REFERENCES servicios(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  servicio_titulo TEXT NOT NULL,
  nombre TEXT NOT NULL,
  contacto TEXT NOT NULL,
  seleccion TEXT NOT NULL,
  total INTEGER,
  notas TEXT,
  estado TEXT NOT NULL DEFAULT 'nueva' CHECK (estado IN ('nueva', 'atendida', 'descartada')),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_solicitudes_created ON solicitudes(created_at);
