-- Migración de referencia: deja registrada la versión del esquema.
CREATE TABLE IF NOT EXISTS esquema_version (
  version text PRIMARY KEY,
  aplicada_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO esquema_version (version) VALUES ('000-esquema-version') ON CONFLICT DO NOTHING;
