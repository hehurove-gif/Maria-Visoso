-- Cobro con Stripe: Mari fija el monto de una solicitud y se genera un link de pago.
ALTER TABLE solicitudes ADD COLUMN monto_cobrar INTEGER;   -- pesos MXN; NULL = sin cobro habilitado
ALTER TABLE solicitudes ADD COLUMN token TEXT;             -- secreto del link /pagar/?s=…
CREATE UNIQUE INDEX idx_solicitudes_token ON solicitudes(token);

-- Un renglón por sesión de Stripe Checkout. Los montos van en centavos, como en Stripe.
CREATE TABLE pagos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  solicitud_id INTEGER NOT NULL REFERENCES solicitudes(id) ON DELETE CASCADE,
  stripe_session_id TEXT NOT NULL UNIQUE,
  stripe_payment_intent_id TEXT,
  centavos INTEGER NOT NULL,
  reembolsado INTEGER NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'abierto'
    CHECK (estado IN ('abierto', 'procesando', 'pagado', 'expirado', 'fallido', 'reembolso_parcial', 'reembolsado')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_pagos_solicitud ON pagos(solicitud_id);
CREATE INDEX idx_pagos_intent ON pagos(stripe_payment_intent_id);
