-- Al cerrar sesión sube la versión y las cookies anteriores dejan de valer.
ALTER TABLE users ADD COLUMN sesion INTEGER NOT NULL DEFAULT 0;
-- Huella (no la IP) para limitar envíos automáticos de solicitudes.
ALTER TABLE solicitudes ADD COLUMN huella TEXT;
