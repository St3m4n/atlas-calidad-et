#!/usr/bin/env node
// NFR-SEG-3: cifra los RUT y datos bancarios de clientes que aún estén en claro.
//
// Uso (desde la carpeta BACKEND, con DATABASE_URL y DATA_ENCRYPTION_KEY en el
// entorno o en BACKEND/.env):
//   node scripts/cifrar-datos-existentes.js
//
// Es idempotente: un valor que ya empieza con "v1:" no se vuelve a cifrar, así que
// se puede ejecutar las veces que sea necesario. La API hace lo mismo al iniciar
// (src/app.js), por lo que este script solo hace falta para cifrar una base sin
// encender la API (por ejemplo, antes de cargar datos reales o tras restaurar un
// respaldo antiguo).
//
// IMPORTANTE: usar la misma DATA_ENCRYPTION_KEY que usa la API. Si se pierde la
// clave, los datos cifrados no se pueden recuperar.
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const { pool } = require("../src/db");
const { cifrarPendientes } = require("../src/utils/cifrado");

async function main() {
  try {
    const cantidad = await cifrarPendientes(pool);
    console.log(`Clientes con datos cifrados en esta ejecución: ${cantidad}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("No se pudieron cifrar los datos:", err.message);
  process.exitCode = 1;
});
