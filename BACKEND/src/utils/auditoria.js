// Registro en la bitácora de auditoría (módulo de auditoría del enunciado del ET:
// "registra acciones de los usuarios y alertas de seguridad").
//
// La columna auditoria.usuario_id guarda el NOMBRE de usuario (así lo usa toda la
// API) y GET /auditoria muestra a cada empresa las filas cuyo nombre coincide con
// uno de sus usuarios. Por eso un intento con un nombre que no existe queda
// registrado, pero ninguna empresa lo ve en su pantalla (no es de nadie).
const { pool } = require("../db");

// Alertas de seguridad: el frontend las destaca en la pantalla de Auditoría
const ALERTAS = Object.freeze({
  LOGIN_FALLIDO: "LOGIN_FALLIDO",
  BLOQUEO_LOGIN: "BLOQUEO_LOGIN",
  ACCESO_DENEGADO: "ACCESO_DENEGADO",
  SESION_REVOCADA: "SESION_REVOCADA",
  REUTILIZACION_REFRESH: "REUTILIZACION_REFRESH",
});

const LARGO_MAXIMO_USUARIO = 100;

// IP de quien hace la petición (si Express está detrás de un proxy con
// "trust proxy", req.ip ya es la IP real del cliente)
function ipDe(req) {
  return req.ip || "desconocida";
}

// Guarda una fila en la bitácora. Nunca lanza: si la base de datos falla, el
// error queda en el registro del servidor y la petición sigue su curso (una
// alerta que no se pudo guardar no debe convertir un 401 en un 500).
async function registrarAuditoria(usuario, accion) {
  try {
    const nombre = String(usuario || "desconocido").slice(0, LARGO_MAXIMO_USUARIO);
    await pool.query("INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)", [nombre, accion]);
  } catch (err) {
    console.error("No se pudo registrar en la auditoría:", err);
  }
}

module.exports = { ALERTAS, ipDe, registrarAuditoria };
