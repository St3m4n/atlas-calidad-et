-- RF-4 (ERS v2.0): "Se debe realizar una eliminación lógica solicitando al usuario
-- confirmación antes de proceder". Antes DELETE /clientes/:id borraba la fila.
-- Ahora la API marca el cliente como eliminado (fecha y usuario) y todas las
-- consultas de la aplicación filtran "eliminado_en IS NULL".

ALTER TABLE clientes ADD COLUMN IF NOT EXISTS eliminado_en timestamptz;
ALTER TABLE clientes ADD COLUMN IF NOT EXISTS eliminado_por bigint;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'clientes_eliminado_por_fkey') THEN
    ALTER TABLE clientes
      ADD CONSTRAINT clientes_eliminado_por_fkey
      FOREIGN KEY (eliminado_por) REFERENCES usuarios(id) ON DELETE SET NULL;
  END IF;
END $$;

-- El correo era único en toda la tabla (clientes_correo_key). Con la eliminación
-- lógica, un cliente eliminado impediría volver a registrar el mismo correo: la
-- unicidad pasa a aplicarse solo a los clientes vigentes (índice parcial).
ALTER TABLE clientes DROP CONSTRAINT IF EXISTS clientes_correo_key;
CREATE UNIQUE INDEX IF NOT EXISTS clientes_correo_vigente_key
  ON clientes (correo) WHERE eliminado_en IS NULL;

-- Las consultas por empresa siempre llevan "eliminado_en IS NULL": índice parcial
-- que solo contiene los clientes vigentes.
CREATE INDEX IF NOT EXISTS clientes_empresa_vigentes_idx
  ON clientes (empresa_id) WHERE eliminado_en IS NULL;

INSERT INTO esquema_version (version) VALUES ('030-eliminacion-logica-clientes') ON CONFLICT DO NOTHING;
