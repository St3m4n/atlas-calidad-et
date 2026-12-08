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
