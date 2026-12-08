-- RF-1.2 y 3.1.2 del ERS v2.0: cierre de sesión, revocación de tokens y refresh token.
--
-- sesiones: una fila por inicio de sesión (la "familia" de refresh tokens).
--   Cada token de acceso (JWT de 15 minutos) lleva el id de su sesión (sid) y
--   requireAuth comprueba aquí que la sesión no está revocada ni vencida.
--   expira_en es absoluto (8 horas desde el inicio de sesión): rotar el refresh
--   token no lo alarga.
-- tokens_refresco: los refresh tokens emitidos, guardados SOLO como hash SHA-256.
--   usado_en marca un token ya rotado: si alguien lo vuelve a presentar es una
--   reutilización y se revoca la sesión completa.
CREATE TABLE IF NOT EXISTS sesiones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id bigint NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre_usuario text NOT NULL,
  empresa_id bigint,
  ip text,
  agente_usuario text,
  creada_en timestamptz NOT NULL DEFAULT now(),
  expira_en timestamptz NOT NULL,
  revocada_en timestamptz,
  motivo_revocacion text
);

CREATE INDEX IF NOT EXISTS sesiones_usuario_idx ON sesiones (usuario_id) WHERE revocada_en IS NULL;

CREATE TABLE IF NOT EXISTS tokens_refresco (
  hash text PRIMARY KEY,
  sesion_id bigint NOT NULL REFERENCES sesiones(id) ON DELETE CASCADE,
  creado_en timestamptz NOT NULL DEFAULT now(),
  usado_en timestamptz
);

CREATE INDEX IF NOT EXISTS tokens_refresco_sesion_idx ON tokens_refresco (sesion_id);

INSERT INTO esquema_version (version) VALUES ('020-sesiones') ON CONFLICT DO NOTHING;
