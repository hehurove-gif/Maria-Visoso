-- Usuarios que inician sesión con Google. Los clientes entran como 'pendiente'
-- y Mari los aprueba o rechaza desde el panel.
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  nombre TEXT,
  foto TEXT,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'admin')),
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'aprobada', 'rechazada')),
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL,
  login_count INTEGER NOT NULL DEFAULT 1
);

-- Un renglón por inicio de sesión (para las métricas).
CREATE TABLE login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at INTEGER NOT NULL
);
CREATE INDEX idx_login_events_at ON login_events(at);

CREATE TABLE eventos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL,
  fecha TEXT NOT NULL,
  lugar TEXT,
  cupo TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  publicado INTEGER NOT NULL DEFAULT 0
);

-- Un testimonio solo se puede publicar si la persona dio su permiso.
CREATE TABLE testimonios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  texto TEXT NOT NULL,
  nombre TEXT,
  contexto TEXT,
  permiso INTEGER NOT NULL DEFAULT 0,
  publicado INTEGER NOT NULL DEFAULT 0,
  CHECK (publicado = 0 OR permiso = 1)
);

CREATE TABLE vales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT NOT NULL UNIQUE,
  servicio TEXT NOT NULL,
  comprador TEXT NOT NULL,
  destinatario TEXT,
  canjeado INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Ajustes del sitio (WhatsApp, enlace del libro, interruptor de pagos).
CREATE TABLE ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
