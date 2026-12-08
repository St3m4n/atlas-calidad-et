const express = require("express");
const rateLimit = require("express-rate-limit");
const { pool } = require("../db");
const { responderError } = require("../middleware/errores");
const validate = require("../middleware/validate");
const { firmarToken, getUserFromAuthHeader, DURACION_ACCESO_SEGUNDOS } = require("../middleware/auth");
const { loginSchema, refreshSchema } = require("../validations/auth");
const { verificarContrasena } = require("../utils/contrasenas");
const { opcionesLimiteLogin } = require("../middleware/limites");
const sesiones = require("../utils/sesiones");
const { ALERTAS, ipDe, registrarAuditoria } = require("../utils/auditoria");
const router = express.Router();

const SESION_NO_VALIDA = {
  error: "No autorizado",
  glosa: "La sesión expiró o no es válida. Inicia sesión nuevamente",
};

// Empresa y rol vigentes del usuario. Se leen en cada login y en cada refresh,
// así un cambio de rol se aplica a más tardar cuando vence el token de acceso.
async function datosDeAcceso(usuarioId) {
  const { rows } = await pool.query(
    `SELECT eu.id, eu.empresa_id, eu.rol_id, r.nombre AS rol_nombre
     FROM empresa_usuarios eu
     LEFT JOIN roles r ON r.id = eu.rol_id
     WHERE eu.usuario_id = $1
     ORDER BY eu.id DESC
     LIMIT 1`,
    [usuarioId]
  );
  const vinculo = rows[0];
  return {
    empresaUsuarioId: vinculo?.id ?? null,
    empresaId: vinculo?.empresa_id ?? null,
    rolId: vinculo?.rol_id ?? null,
    rolNombre: vinculo?.rol_nombre ?? null,
  };
}

// RF-1.2 / 3.1.2: el token de acceso (JWT de 15 minutos) lleva el id de la sesión
// (sid) para que requireAuth pueda rechazarlo apenas la sesión se cierre.
// "token" mantiene el nombre de antes para no romper a quienes ya lo leían.
function respuestaDeSesion({ usuarioId, nombreUsuario, sesionId, acceso, refreshToken }) {
  const token = firmarToken({ usuarioId, nombreUsuario, ...acceso, sid: sesionId });
  return { token, refreshToken, tokenType: "Bearer", expiresIn: DURACION_ACCESO_SEGUNDOS };
}

// Freno a los intentos de adivinar contraseñas (fuerza bruta): ver middleware/limites.js
router.post("/login", rateLimit(opcionesLimiteLogin()), validate(loginSchema), async (req, res) => {
  const { nombre_usuario, password } = req.body;
  try {
    const result = await pool.query(
      "SELECT id, nombre_usuario, contrasena_hash FROM usuarios WHERE nombre_usuario = $1",
      [nombre_usuario]
    );
    const user = result.rows[0];
    // R-03: se compara contra el hash bcrypt guardado, no contra texto plano
    const contrasenaValida = user ? await verificarContrasena(password, user.contrasena_hash) : false;
    if (!contrasenaValida) {
      // Alerta de seguridad: nombre intentado e IP, nunca la contraseña
      const motivo = user ? "contraseña incorrecta" : "usuario inexistente";
      await registrarAuditoria(nombre_usuario, `${ALERTAS.LOGIN_FALLIDO}: ${motivo} (IP ${ipDe(req)})`);
      return res.status(401).json({ error: "Credenciales inválidas" });
    }

    const acceso = await datosDeAcceso(user.id);
    const { sesionId, refreshToken } = await sesiones.crearSesion({
      usuarioId: user.id,
      nombreUsuario: user.nombre_usuario,
      empresaId: acceso.empresaId,
      ip: ipDe(req),
      agenteUsuario: req.get("user-agent"),
    });

    await registrarAuditoria(user.nombre_usuario, "LOGIN: usuario inició sesión");

    res.json(
      respuestaDeSesion({ usuarioId: user.id, nombreUsuario: user.nombre_usuario, sesionId, acceso, refreshToken })
    );
  } catch (err) {
    return responderError(res, err, "Error en login");
  }
});

// Renueva el token de acceso. El refresh token se consume (rotación) y se entrega
// uno nuevo; presentar uno ya usado revoca la sesión completa.
router.post("/refresh", validate(refreshSchema), async (req, res) => {
  try {
    const resultado = await sesiones.rotarRefresh(req.body.refreshToken);
    if (resultado.estado === "reutilizado") {
      const { sesion } = resultado;
      await registrarAuditoria(
        sesion.nombre_usuario,
        `${ALERTAS.REUTILIZACION_REFRESH}: se presentó un refresh token ya usado; sesión ${sesion.id} revocada (IP ${ipDe(req)})`
      );
      return res.status(401).json(SESION_NO_VALIDA);
    }
    if (resultado.estado !== "ok") return res.status(401).json(SESION_NO_VALIDA);

    const { sesion, refreshToken } = resultado;
    const acceso = await datosDeAcceso(sesion.usuario_id);
    res.json(
      respuestaDeSesion({
        usuarioId: sesion.usuario_id,
        nombreUsuario: sesion.nombre_usuario,
        sesionId: sesion.id,
        acceso,
        refreshToken,
      })
    );
  } catch (err) {
    return responderError(res, err, "Error al renovar la sesión");
  }
});

// RF-1.2: cierra la sesión en el servidor. Desde ese momento ni el token de acceso
// ni el refresh token de esa sesión sirven. Acepta el token de acceso aunque ya
// haya vencido (se verifica su firma) o, si no viene, el refresh token del cuerpo.
router.post("/logout", async (req, res) => {
  try {
    let sesion = null;
    const datosToken = getUserFromAuthHeader(req, { ignorarVencimiento: true });
    if (datosToken?.sid) {
      sesion = { id: datosToken.sid, nombre_usuario: datosToken.nombreUsuario };
    } else if (typeof req.body?.refreshToken === "string") {
      sesion = await sesiones.sesionDelRefresh(req.body.refreshToken);
    }
    if (!sesion) return res.status(401).json(SESION_NO_VALIDA);

    if (await sesiones.revocarSesion(sesion.id, "LOGOUT")) {
      await registrarAuditoria(sesion.nombre_usuario, `LOGOUT: usuario cerró sesión (sesión ${sesion.id}, IP ${ipDe(req)})`);
    }
    return res.status(204).end();
  } catch (err) {
    return responderError(res, err, "Error al cerrar sesión");
  }
});

module.exports = router;
