// Acceso de la persona invitada a los documentos de un contrato (ERS v2.0,
// sección 2.2), sin cuenta en Atlas. Reemplaza a public-contracts.js (enlace con
// contraseña del ERS v1) y conserva sus propiedades de seguridad:
// - el token del enlace se busca por su hash SHA-256 (no se guarda en claro);
// - token y correo viajan en el cuerpo de un POST, nunca en la URL de la API;
// - el correo de la persona invitada funciona como segundo factor ligero;
// - límite de intentos fallidos por IP e invitación (middleware/limites.js);
// - un único mensaje de error que no revela si la invitación existe, venció,
//   fue revocada o si el correo no coincide.
// Auditoría (RF-6.1): los accesos quedan a nombre de quien creó la invitación,
// porque la pantalla de auditoría muestra solo los registros de usuarios de la
// empresa (routes/audit.js une auditoria.usuario_id con usuarios.nombre_usuario).
// El texto del registro indica el correo de la persona invitada y la IP.
const express = require("express");
const rateLimit = require("express-rate-limit");
const { pool } = require("../db");
const validate = require("../middleware/validate");
const { responderError } = require("../middleware/errores");
const { opcionesLimiteInvitacion } = require("../middleware/limites");
const { accesoInvitacionSchema, documentoInvitacionSchema } = require("../validations/invitaciones");
const { registrarAuditoria } = require("../utils/auditoria");
const {
  hashToken,
  tokenConFormatoValido,
  normalizarCorreo,
  estadoInvitacion,
} = require("../utils/invitaciones");

const router = express.Router();
const limiteInvitacion = rateLimit(opcionesLimiteInvitacion());

const INVITACION_NO_VALIDA = {
  error: "Invitación no válida",
  glosa: "No pudimos abrir la invitación. Revisa que el correo sea el mismo al que llegó la invitación, o pide una nueva a quien te invitó",
};

// Las respuestas con datos del contrato no se guardan en cachés
function sinCache(req, res, next) {
  res.setHeader("Cache-Control", "no-store");
  next();
}

// Revisa token y correo. Si algo falla responde y entrega null; si no, la invitación.
async function invitacionVerificada(req, res) {
  const { token, correo } = req.body;
  if (!tokenConFormatoValido(token)) {
    res.status(404).json(INVITACION_NO_VALIDA);
    return null;
  }
  const { rows } = await pool.query(
    `SELECT i.id, i.contrato_id, i.correo, i.permiso, i.vence_en, i.creada_por,
            i.aceptada_en, i.revocada_en,
            c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, cl.nombre AS cliente_nombre
     FROM invitaciones_contrato i
     INNER JOIN contratos c ON c.id = i.contrato_id
     INNER JOIN clientes cl ON cl.id = c.cliente_id
     WHERE i.token_hash = $1`,
    [hashToken(token)]
  );
  const invitacion = rows[0];
  if (!invitacion) {
    res.status(404).json(INVITACION_NO_VALIDA);
    return null;
  }

  const estado = estadoInvitacion(invitacion);
  let motivo = null;
  if (estado === "revocada" || estado === "vencida") motivo = `invitación ${estado}`;
  else if (normalizarCorreo(correo) !== invitacion.correo) motivo = "el correo no coincide";
  if (motivo) {
    await registrarAuditoria(
      invitacion.creada_por,
      `INVITACION_ACCESO_RECHAZADO: intento de acceso a la invitación ${invitacion.id} (contrato ID ${invitacion.contrato_id}) rechazado: ${motivo} (IP ${req.ip})`
    );
    res.status(404).json(INVITACION_NO_VALIDA);
    return null;
  }
  return invitacion;
}

// El nombre del archivo va limpio en el encabezado (sin comillas ni saltos de
// línea) y, con caracteres especiales, también codificado en filename*
function encabezadoArchivo(tipo, nombre) {
  const limpio = [...String(nombre)].map((c) => (c < " " || c === '"' || c === "\\" ? "_" : c)).join("");
  const ascii = limpio.replaceAll(/[^ -~]/g, "_");
  return `${tipo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(limpio)}`;
}

// Confirma el correo y entrega el contrato y la lista de documentos
router.post("/acceso", limiteInvitacion, sinCache, validate(accesoInvitacionSchema), async (req, res) => {
  try {
    const invitacion = await invitacionVerificada(req, res);
    if (!invitacion) return;

    await pool.query(
      `UPDATE invitaciones_contrato
       SET aceptada_en = COALESCE(aceptada_en, now()), ultimo_acceso_en = now(), accesos = accesos + 1
       WHERE id = $1`,
      [invitacion.id]
    );
    const documentos = await pool.query(
      "SELECT id, nombre_archivo, created_at FROM documentos_contrato WHERE contract_id = $1 ORDER BY created_at DESC",
      [invitacion.contrato_id]
    );
    await registrarAuditoria(
      invitacion.creada_por,
      `INVITACION_ACCESO: ${invitacion.correo} ${invitacion.aceptada_en ? "volvió a entrar" : "aceptó la invitación y entró"} a los documentos del contrato ID ${invitacion.contrato_id} (invitación ${invitacion.id}, IP ${req.ip})`
    );

    res.json({
      contrato: {
        id: invitacion.contrato_id,
        titulo: invitacion.titulo,
        descripcion: invitacion.descripcion,
        fecha_inicio: invitacion.fecha_inicio,
        fecha_fin: invitacion.fecha_fin,
        cliente_nombre: invitacion.cliente_nombre,
      },
      permiso: invitacion.permiso,
      vence_en: invitacion.vence_en,
      documentos: documentos.rows,
    });
  } catch (err) {
    return responderError(res, err, "Error al abrir la invitación");
  }
});

// Entrega un documento del contrato: para ver (inline) o, si el permiso lo
// permite, para descargar (attachment)
router.post(
  "/documentos/:documentoId",
  limiteInvitacion,
  sinCache,
  validate(documentoInvitacionSchema),
  async (req, res) => {
    try {
      const invitacion = await invitacionVerificada(req, res);
      if (!invitacion) return;

      const { modo } = documentoInvitacionSchema.cast(req.body, { stripUnknown: true });
      if (modo === "descargar" && invitacion.permiso !== "descargar") {
        return res.status(403).json({
          error: "Acción no permitida",
          glosa: "Esta invitación solo permite ver los documentos, no descargarlos",
        });
      }

      const documentoId = req.params.documentoId;
      const doc = /^\d+$/.test(documentoId)
        ? await pool.query(
            "SELECT document, nombre_archivo FROM documentos_contrato WHERE id = $1 AND contract_id = $2",
            [documentoId, invitacion.contrato_id]
          )
        : { rows: [] };
      if (doc.rows.length === 0) {
        return res.status(404).json({
          error: "Documento no encontrado",
          glosa: "El documento no existe o no pertenece a este contrato",
        });
      }

      const nombreArchivo = doc.rows[0].nombre_archivo || "contrato.pdf";
      const accion = modo === "descargar" ? "DOCUMENTOS_DESCARGAR_INVITACION" : "DOCUMENTOS_VER_INVITACION";
      await registrarAuditoria(
        invitacion.creada_por,
        `${accion}: ${invitacion.correo} ${modo === "descargar" ? "descargó" : "abrió"} el documento "${nombreArchivo}" del contrato ID ${invitacion.contrato_id} (invitación ${invitacion.id}, IP ${req.ip})`
      );
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", encabezadoArchivo(modo === "descargar" ? "attachment" : "inline", nombreArchivo));
      res.send(doc.rows[0].document);
    } catch (err) {
      return responderError(res, err, "Error al obtener el documento");
    }
  }
);

module.exports = router;
