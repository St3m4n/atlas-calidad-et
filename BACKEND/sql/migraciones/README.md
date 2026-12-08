# Migraciones de la base de datos

Cada cambio del esquema posterior al dump original va en un archivo
`NNN-descripcion.sql` de esta carpeta. `init-db.sh` los aplica en orden
alfabético al crear la base de datos (contenedor nuevo o `docker compose down -v`).

Reglas:

- Deben ser **idempotentes** (`CREATE TABLE IF NOT EXISTS`,
  `ADD COLUMN IF NOT EXISTS`, etc.), para poder aplicarlas también sobre una base
  que ya existe sin borrarla.
- Un archivo por cambio; no se edita un archivo que ya está en `main`.
- Para aplicarlas sobre la base local que ya está corriendo:

```bash
docker exec atlas-postgres-et sh -c 'for f in /tmp/migraciones/*.sql; do psql -v ON_ERROR_STOP=1 -U postgres -d atlas -f "$f"; done'
```
