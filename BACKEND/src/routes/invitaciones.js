// Invitaciones a los documentos de un contrato (ERS v2.0, sección 2.2), con sesión.
// Se montan en routes/contracts.js bajo /contratos/:id/invitaciones, después de
// requireAuth y de comprobar que el contrato es de la empresa del usuario (RB-2).
// Crear y revocar son solo para administradores (RB-4: el editor es de solo
// lectura; RB-5); el editor puede ver la lista.
const express = require("express");
const { pool } = require("../db");
const { requireAdmin } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { responderError } = require("../middleware/errores");
const { crearInvitacionSchema } = require("../validations/invitaciones");
const { registrarAuditoria } = require("../utils/auditoria");
const { enviarInvitacion } = require("../utils/correo");
const {
  generarToken,
  hashToken,
  normalizarCorreo,
  fechaDeVencimiento,
  estadoInvitacion,
  enlaceInvitacion,
} = require("../utils/invitaciones");

const router = express.Router({ mergeParams: true });

// Columnas que se pueden mostrar (nunca el hash del token)
const COLUMNAS = `id, contrato_id, correo, permiso, vence_en, creada_por, creada_en,
  aceptada_en, ultimo_acceso_en, accesos, revocada_en, revocada_por`;

const conEstado = (fila) => ({ ...fila, estado: estadoInvitacion(fila) });

// Crea la invitación, la envía por correo (si hay SMTP) y entrega el enlace una sola vez
router.post("/", requireAdmin, validate(crearInvitacionSchema), async (req, res) => {
  try {
    const { correo, permiso, dias_vigencia: dias } = crearInvitacionSchema.cast(req.body, { stripUnknown: true });
    const contratoId = req.params.id;
    const usuario = req.authUser.nombreUsuario;
    const token = generarToken();

    const creada = await pool.query(
      `INSERT INTO invitaciones_contrato (contrato_id, correo, token_hash, permiso, vence_en, creada_por)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNAS}`,
      [contratoId, normalizarCorreo(correo), hashToken(token), permiso, fechaDeVencimiento(dias), usuario]
    );
    const invitacion = conEstado(creada.rows[0]);
    const contrato = await pool.query("SELECT titulo FROM contratos WHERE id = $1", [contratoId]);
    const enlace = enlaceInvitacion(token);

    await registrarAuditoria(
      usuario,
      `INVITACION_CREAR: invitó a ${invitacion.correo} a ${permiso === "descargar" ? "ver y descargar" : "ver"} los documentos del contrato ID ${contratoId} (invitación ${invitacion.id}, vence ${invitacion.vence_en.toISOString()})`
    );

    const correoEnviado = await enviarInvitacion({
      para: invitacion.correo,
      token,
      enlace,
      tituloContrato: contrato.rows[0]?.titulo || `#${contratoId}`,
      permiso,
      venceEn: invitacion.vence_en,
      invitadoPor: usuario,
    });

    res.status(201).json({
      invitacion,
      enlace,
      correo_enviado: correoEnviado.enviado,
      mensaje: correoEnviado.enviado
        ? "Invitación creada y enviada por correo"
        : "Invitación creada. Copia el enlace y envíalo a la persona invitada: no se volverá a mostrar",
    });
  } catch (err) {
    return responderError(res, err, "Error al crear la invitación");
  }
});

// Lista las invitaciones del contrato (administrador y editor)
router.get("/", async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNAS} FROM invitaciones_contrato WHERE contrato_id = $1 ORDER BY id DESC`,
      [req.params.id]
    );
    res.json(rows.map(conEstado));
  } catch (err) {
    return responderError(res, err, "Error al listar las invitaciones");
  }
});

// Revoca una invitación: el enlace deja de funcionar de inmediato
router.delete("/:invitacionId", requireAdmin, async (req, res) => {
  const noEncontrada = () =>
    res.status(404).json({
      error: "No encontrada",
      glosa: "La invitación no existe, no es de este contrato o ya estaba revocada",
    });
  if (!/^\d+$/.test(req.params.invitacionId)) return noEncontrada();
  try {
    const usuario = req.authUser.nombreUsuario;
    const { rows } = await pool.query(
      `UPDATE invitaciones_contrato SET revocada_en = now(), revocada_por = $1
       WHERE id = $2 AND contrato_id = $3 AND revocada_en IS NULL
       RETURNING ${COLUMNAS}`,
      [usuario, req.params.invitacionId, req.params.id]
    );
    if (rows.length === 0) return noEncontrada();
    const invitacion = conEstado(rows[0]);
    await registrarAuditoria(
      usuario,
      `INVITACION_REVOCAR: revocó la invitación ${invitacion.id} de ${invitacion.correo} al contrato ID ${req.params.id}`
    );
    res.json({ invitacion, mensaje: "Invitación revocada" });
  } catch (err) {
    return responderError(res, err, "Error al revocar la invitación");
  }
});

module.exports = router;
