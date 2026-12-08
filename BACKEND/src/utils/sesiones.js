// Sesiones y refresh tokens (RF-1.2, interfaz 3.1.2 y NFR-SEG-9 del ERS v2.0).
//
// - Cada inicio de sesión crea una fila en "sesiones" con vencimiento absoluto
//   de 8 horas (una jornada laboral): pasado ese plazo hay que volver a escribir
//   la contraseña aunque se haya usado el sistema todo el tiempo.
// - El refresh token es un valor aleatorio de 32 bytes (256 bits) que se entrega
//   una sola vez; en la base de datos solo queda su hash SHA-256, así que una
//   copia de la base de datos no sirve para suplantar a nadie.
// - Rotación: cada uso del refresh token lo marca como usado y entrega uno nuevo.
//   Si alguien presenta un token ya usado (lo robaron y lo usó primero el
//   atacante o la víctima), se revoca la sesión completa (detección de reutilización).
const crypto = require("crypto");
const { pool } = require("../db");
const { ALERTAS, registrarAuditoria } = require("./auditoria");

const BYTES_REFRESH = 32;
const DURACION_SESION_HORAS = 8;

const hashDe = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

const nuevoRefresh = () => crypto.randomBytes(BYTES_REFRESH).toString("base64url");

async function guardarRefresh(cliente, sesionId) {
  const refreshToken = nuevoRefresh();
  await cliente.query("INSERT INTO tokens_refresco (hash, sesion_id) VALUES ($1, $2)", [
    hashDe(refreshToken),
    sesionId,
  ]);
  return refreshToken;
}

// Crea la sesión de un inicio de sesión correcto y su primer refresh token
async function crearSesion({ usuarioId, nombreUsuario, empresaId, ip, agenteUsuario }) {
  const { rows } = await pool.query(
    `INSERT INTO sesiones (usuario_id, nombre_usuario, empresa_id, ip, agente_usuario, expira_en)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(hours => $6))
     RETURNING id, expira_en`,
    [usuarioId, nombreUsuario, empresaId, ip, agenteUsuario ? String(agenteUsuario).slice(0, 300) : null, DURACION_SESION_HORAS]
  );
  const refreshToken = await guardarRefresh(pool, rows[0].id);
  return { sesionId: rows[0].id, expiraEn: rows[0].expira_en, refreshToken };
}

// La usa requireAuth en cada petición: una consulta por clave primaria
async function sesionVigente(sesionId) {
  const { rows } = await pool.query(
    "SELECT 1 FROM sesiones WHERE id = $1 AND revocada_en IS NULL AND expira_en > now()",
    [sesionId]
  );
  return rows.length > 0;
}

async function revocarSesion(sesionId, motivo) {
  const { rowCount } = await pool.query(
    "UPDATE sesiones SET revocada_en = now(), motivo_revocacion = $2 WHERE id = $1 AND revocada_en IS NULL",
    [sesionId, motivo]
  );
  return rowCount > 0;
}

// Revoca todas las sesiones abiertas de un usuario (cambio de contraseña, salida
// de la empresa). exceptoSesionId permite conservar la sesión de quien hace el cambio.
async function revocarSesionesDeUsuario(usuarioId, motivo, exceptoSesionId = null) {
  const { rowCount } = await pool.query(
    `UPDATE sesiones SET revocada_en = now(), motivo_revocacion = $2
     WHERE usuario_id = $1 AND revocada_en IS NULL AND ($3::bigint IS NULL OR id <> $3::bigint)`,
    [usuarioId, motivo, exceptoSesionId]
  );
  return rowCount;
}

// Igual que revocarSesionesDeUsuario, y deja la alerta SESION_REVOCADA en la
// auditoría a nombre de quien hizo el cambio (si se cerró al menos una sesión)
async function revocarSesionesYAuditar({ usuarioId, motivo, autor, exceptoSesionId = null }) {
  const cerradas = await revocarSesionesDeUsuario(usuarioId, motivo, exceptoSesionId);
  if (cerradas > 0) {
    await registrarAuditoria(
      autor,
      `${ALERTAS.SESION_REVOCADA}: ${cerradas} sesión(es) del usuario ID ${usuarioId} cerradas (${motivo})`
    );
  }
  return cerradas;
}

// Busca la sesión a la que pertenece un refresh token (sin consumirlo)
async function sesionDelRefresh(refreshToken) {
  const { rows } = await pool.query(
    "SELECT s.id, s.usuario_id, s.nombre_usuario FROM tokens_refresco t JOIN sesiones s ON s.id = t.sesion_id WHERE t.hash = $1",
    [hashDe(refreshToken)]
  );
  return rows[0] || null;
}

// Consume un refresh token y entrega uno nuevo. Resultados posibles:
//   { estado: "invalido" }                      el token no existe
//   { estado: "vencida", sesion }               la sesión venció o ya estaba revocada
//   { estado: "reutilizado", sesion }           el token ya se había usado: se revoca la sesión
//   { estado: "ok", sesion, refreshToken }      rotación correcta
async function rotarRefresh(refreshToken) {
  const hash = hashDe(refreshToken);
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    const { rows } = await cliente.query(
      `SELECT t.usado_en, s.id, s.usuario_id, s.nombre_usuario,
              (s.revocada_en IS NULL AND s.expira_en > now()) AS vigente
       FROM tokens_refresco t JOIN sesiones s ON s.id = t.sesion_id
       WHERE t.hash = $1
       FOR UPDATE OF t, s`,
      [hash]
    );
    if (rows.length === 0) {
      await cliente.query("ROLLBACK");
      return { estado: "invalido" };
    }
    const { usado_en: usadoEn, vigente, ...sesion } = rows[0];
    if (!vigente) {
      await cliente.query("ROLLBACK");
      return { estado: "vencida", sesion };
    }
    if (usadoEn) {
      await cliente.query(
        "UPDATE sesiones SET revocada_en = now(), motivo_revocacion = 'REUTILIZACION_REFRESH' WHERE id = $1",
        [sesion.id]
      );
      await cliente.query("COMMIT");
      return { estado: "reutilizado", sesion };
    }
    await cliente.query("UPDATE tokens_refresco SET usado_en = now() WHERE hash = $1", [hash]);
    const nuevo = await guardarRefresh(cliente, sesion.id);
    await cliente.query("COMMIT");
    return { estado: "ok", sesion, refreshToken: nuevo };
  } catch (err) {
    await cliente.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    cliente.release();
  }
}

module.exports = {
  DURACION_SESION_HORAS,
  hashDe,
  crearSesion,
  sesionVigente,
  revocarSesion,
  revocarSesionesDeUsuario,
  revocarSesionesYAuditar,
  sesionDelRefresh,
  rotarRefresh,
};
