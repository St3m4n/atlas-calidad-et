-- ERS v2.0, sección 2.2: "Compartir y gestionar el acceso a documentos de un
-- contrato mediante invitación". Reemplaza al enlace con contraseña del ERS v1
-- (RF-5.5: columnas share_token, share_password_hash y share_enabled de contratos).
--
-- Cada invitación es para un correo, con un permiso ('ver' o 'descargar') y una
-- fecha de vencimiento. El token del enlace se guarda SOLO como hash SHA-256: el
-- token en claro se entrega una única vez al crear la invitación.
CREATE TABLE IF NOT EXISTS invitaciones_contrato (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contrato_id bigint NOT NULL REFERENCES contratos(id) ON DELETE CASCADE,
  correo text NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  permiso text NOT NULL DEFAULT 'ver' CHECK (permiso IN ('ver', 'descargar')),
  vence_en timestamptz NOT NULL,
  -- nombre_usuario de quien la creó (mismo dato que auditoria.usuario_id)
  creada_por text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now(),
  aceptada_en timestamptz,
  ultimo_acceso_en timestamptz,
  accesos integer NOT NULL DEFAULT 0,
  revocada_en timestamptz,
  revocada_por text
);

CREATE INDEX IF NOT EXISTS invitaciones_contrato_contrato_idx
  ON invitaciones_contrato (contrato_id);

-- Se retira el enlace con contraseña: sus columnas guardaban tokens y hashes que
-- ya no usa ningún código (y que PUT /contratos/:id devolvía con SELECT *).
ALTER TABLE contratos DROP COLUMN IF EXISTS share_token;
ALTER TABLE contratos DROP COLUMN IF EXISTS share_password_hash;
ALTER TABLE contratos DROP COLUMN IF EXISTS share_enabled;

INSERT INTO esquema_version (version) VALUES ('010-invitaciones') ON CONFLICT DO NOTHING;
