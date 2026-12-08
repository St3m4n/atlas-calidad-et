// Registro en la bitácora de auditoría (RF-6.1)
const { pool } = require("../db");

function registrarAuditoria(usuario, accion) {
  return pool.query("INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)", [usuario, accion]);
}

module.exports = { registrarAuditoria };
