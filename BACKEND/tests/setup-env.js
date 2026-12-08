// Datos de conexión que usan las pruebas cuando no se indican otros.
// Apuntan a la base de datos que levanta docker compose (puerto 15433).
// NFR-SEG-1: PostgreSQL rechaza conexiones TCP sin TLS (BACKEND/sql/pg_hba.conf).
// Las pruebas cifran la conexión sin verificar el certificado autofirmado, que
// queda dentro del volumen de Docker; la API dentro de Docker sí lo verifica.
process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:15433/atlas?sslmode=no-verify";
// R-01: la API exige una clave de al menos 32 caracteres; si no se indica una,
// las pruebas usan una aleatoria distinta en cada ejecución
process.env.JWT_SECRET = process.env.JWT_SECRET || require("crypto").randomBytes(32).toString("hex");
// NFR-SEG-3: clave de cifrado de los datos de clientes. Si la base de datos local
// la encendió docker compose, la API ya cifró los clientes de ejemplo con la clave
// del archivo .env: las pruebas usan esa misma clave para poder leerlos. Si no hay
// una clave válida en el entorno ni en los .env, se usa una aleatoria.
function claveDeArchivosEnv() {
  const fs = require("fs");
  const path = require("path");
  const archivos = [path.join(__dirname, "..", ".env"), path.join(__dirname, "..", "..", ".env")];
  for (const archivo of archivos) {
    if (!fs.existsSync(archivo)) continue;
    const clave = require("dotenv").parse(fs.readFileSync(archivo)).DATA_ENCRYPTION_KEY;
    if (/^(?:[0-9a-fA-F]{64}|[A-Za-z0-9+/]{43}=?)$/.test(clave || "")) return clave;
  }
  return null;
}
process.env.DATA_ENCRYPTION_KEY =
  process.env.DATA_ENCRYPTION_KEY || claveDeArchivosEnv() || require("crypto").randomBytes(32).toString("hex");
