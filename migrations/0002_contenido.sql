-- Contenido publicable: recursos gratuitos y artículos del blog.
CREATE TABLE recursos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  descripcion TEXT,
  enlace TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  publicado INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE articulos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  resumen TEXT,
  cuerpo TEXT NOT NULL,
  fecha TEXT,
  publicado INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
