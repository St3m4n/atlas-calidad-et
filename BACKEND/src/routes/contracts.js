const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const { pool } = require("../db");
const { responderError } = require("../middleware/errores");
const { listarDeLaEmpresa } = require("../utils/listados");
const validate = require("../middleware/validate");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { createContractSchema, updateContractSchema } = require("../validations/contracts");
const { hashContrasena } = require("../utils/contrasenas");
const { filtroTiposArchivo, validarArchivosSubidos, cabecerasDescarga } = require("../utils/tiposArchivo");

const router = express.Router();
const storage = multer.memoryStorage();
// Límites explícitos de subida (Sonar javascript:S5693, revisado): 10 MB por archivo
// y máximo 10 archivos por solicitud, los mismos que valida el frontend e informa
// middleware/errores.js. Sonar sugiere 8 MB, pero 10 MB es el tamaño acordado para
// los documentos de contrato; el peor caso (100 MB en memoria) queda acotado y la
// ruta exige sesión y pasa por el limitador de solicitudes.
// RF-5.2: fileFilter deja pasar solo PDF, DOC, DOCX, PPT, PPTX, JPG y PNG (la firma
// del contenido se revisa después en validarArchivosSubidos). defParamCharset utf8:
// los navegadores envían el nombre en UTF-8 (con latin1, el valor por defecto de
// multer, "presentación.ppt" se guardaba mal).
const opcionesSubida = { fileFilter: filtroTiposArchivo, defParamCharset: "utf8" };
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024, files: 10 }, ...opcionesSubida }); // NOSONAR

// DEF-05: crear un contrato exige sesión, y el cliente debe ser de la empresa del usuario
router.post("/", requireAuth, upload.array("files", 10), validarArchivosSubidos, validate(createContractSchema), async (req, res) => {
  const {
    cliente_id,
    titulo,
    descripcion = null,
    fecha_inicio,
    fecha_fin,
  } = req.body;
  try {
    const clientIdNum = Number(cliente_id);
    const clienteDeLaEmpresa = await pool.query(
      "SELECT 1 FROM clientes WHERE id = $1 AND empresa_id = $2 AND eliminado_en IS NULL",
      [clientIdNum, req.authUser.empresaId]
    );
    if (clienteDeLaEmpresa.rows.length === 0) {
      return res.status(404).json({ error: "Cliente no encontrado" });
    }

    const contractInsert = await pool.query(
      "INSERT INTO contratos (cliente_id, titulo, descripcion, fecha_inicio, fecha_fin) VALUES ($1, $2, $3, $4, $5) RETURNING *",
      [clientIdNum, titulo, descripcion, fecha_inicio, fecha_fin]
    );

    const contractId = contractInsert.rows[0].id;

    // Procesar múltiples archivos
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        if (file.buffer) {
          await pool.query(
            "INSERT INTO documentos_contrato (contract_id, document, nombre_archivo) VALUES ($1, $2, $3)",
            [contractId, file.buffer, file.originalname || `archivo_${Date.now()}.pdf`]
          );
        }
      }
    }

    const result = contractInsert;
    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        req.authUser.nombreUsuario,
        `CONTRATOS_CREAR: creó contrato ${titulo} para cliente ${cliente_id}`,
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    return responderError(res, err, "Error al crear contrato");
  }
});

router.get("/", requireAuth, listarDeLaEmpresa("Error al listar contratos", `
      SELECT 
        c.id, 
        c.titulo, 
        c.descripcion, 
        c.fecha_inicio, 
        c.fecha_fin, 
        c.created_at,
        cl.nombre AS cliente_nombre
      FROM contratos c
      INNER JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL
      ORDER BY c.id DESC
    `));

router.get("/estados", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const hoy = new Date();
    const hoyFormateado = hoy.toISOString().split("T")[0]; // YYYY-MM-DD
    const fecha30Dias = new Date(hoy);
    fecha30Dias.setDate(fecha30Dias.getDate() + 30);
    const fecha30DiasFormateada = fecha30Dias.toISOString().split("T")[0];

    const porVencer = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, c.created_at
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3
       ORDER BY c.fecha_fin ASC
       LIMIT 3`,
      [empresaId, hoyFormateado, fecha30DiasFormateada]
    );

    const vencidos = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, c.created_at
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin < $2
       ORDER BY c.fecha_fin DESC
       LIMIT 3`,
      [empresaId, hoyFormateado]
    );

    const porVencerConEstado = porVencer.rows.map((contrato) => ({
      ...contrato,
      estado: "por_vencer",
    }));

    const vencidosConEstado = vencidos.rows.map((contrato) => ({
      ...contrato,
      estado: "vencido",
    }));

    res.json([...porVencerConEstado, ...vencidosConEstado]);
  } catch (err) {
    return responderError(res, err, "Error al obtener contratos por estado");
  }
});

router.get("/dashboard", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const hoy = new Date();
    const hoyFormateado = hoy.toISOString().split("T")[0];

    const fecha7Dias = new Date(hoy);
    fecha7Dias.setDate(fecha7Dias.getDate() + 7);
    const fecha7DiasFormateada = fecha7Dias.toISOString().split("T")[0];

    const fecha15Dias = new Date(hoy);
    fecha15Dias.setDate(fecha15Dias.getDate() + 15);
    const fecha15DiasFormateada = fecha15Dias.toISOString().split("T")[0];

    const fecha30Dias = new Date(hoy);
    fecha30Dias.setDate(fecha30Dias.getDate() + 30);
    const fecha30DiasFormateada = fecha30Dias.toISOString().split("T")[0];

    const totalUsuariosResult = await pool.query(
      "SELECT COUNT(*) as total FROM empresa_usuarios WHERE empresa_id = $1",
      [empresaId]
    );
    const totalUsuarios = parseInt(totalUsuariosResult.rows[0].total);

    const totalClientesResult = await pool.query(
      "SELECT COUNT(*) as total FROM clientes WHERE empresa_id = $1 AND eliminado_en IS NULL",
      [empresaId]
    );
    const totalClientes = parseInt(totalClientesResult.rows[0].total);

    const contratos7DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha7DiasFormateada]
    );
    const contratos7Dias = parseInt(contratos7DiasResult.rows[0].total);

    const contratos15DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha15DiasFormateada]
    );
    const contratos15Dias = parseInt(contratos15DiasResult.rows[0].total);

    const contratos30DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha30DiasFormateada]
    );
    const contratos30Dias = parseInt(contratos30DiasResult.rows[0].total);

    res.json({
      totalUsuarios,
      totalClientes,
      contratosVencen7Dias: contratos7Dias,
      contratosVencen15Dias: contratos15Dias,
      contratosVencen30Dias: contratos30Dias,
    });
  } catch (err) {
    return responderError(res, err, "Error al obtener estadísticas");
  }
});

// DEF-003: exige sesión y solo entrega contratos de clientes de la empresa del
// usuario; si el contrato es de otra empresa responde 404 para no revelar que existe
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo, c.descripcion, c.fecha_inicio, c.fecha_fin, c.created_at
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [req.params.id, req.authUser.empresaId]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (err) {
    return responderError(res, err, "Error al obtener contrato");
  }
});

router.put("/:id", requireAuth, upload.array("files", 10), validarArchivosSubidos, validate(updateContractSchema), async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const contratoId = req.params.id;

    const contratoExistente = await pool.query(
      `SELECT c.id, c.cliente_id, c.titulo
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [contratoId, empresaId]
    );

    if (contratoExistente.rows.length === 0) {
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Contrato no encontrado o no pertenece a tu empresa",
      });
    }

    const { cliente_id, titulo, descripcion, fecha_inicio, fecha_fin } =
      req.body;

    const updates = [];
    const values = [];
    let paramIndex = 1;

    if (cliente_id !== undefined) {
      // RF-4: el contrato solo se puede pasar a un cliente vigente de la misma empresa
      const clienteNuevo = await pool.query(
        "SELECT 1 FROM clientes WHERE id = $1 AND empresa_id = $2 AND eliminado_en IS NULL",
        [Number(cliente_id), empresaId]
      );
      if (clienteNuevo.rows.length === 0) {
        return res.status(404).json({ error: "Cliente no encontrado" });
      }
      updates.push(`cliente_id = $${paramIndex}`);
      values.push(Number(cliente_id));
      paramIndex++;
    }

    if (titulo !== undefined) {
      updates.push(`titulo = $${paramIndex}`);
      values.push(titulo);
      paramIndex++;
    }

    if (descripcion !== undefined) {
      updates.push(`descripcion = $${paramIndex}`);
      values.push(descripcion);
      paramIndex++;
    }

    if (fecha_inicio !== undefined) {
      updates.push(`fecha_inicio = $${paramIndex}`);
      values.push(fecha_inicio);
      paramIndex++;
    }

    if (fecha_fin !== undefined) {
      updates.push(`fecha_fin = $${paramIndex}`);
      values.push(fecha_fin);
      paramIndex++;
    }

    if (updates.length === 0 && (!req.files || req.files.length === 0)) {
      const contratoActual = await pool.query(
        "SELECT * FROM contratos WHERE id = $1",
        [contratoId]
      );
      return res.json(contratoActual.rows[0]);
    }

    if (updates.length > 0) {
      values.push(contratoId);
      const result = await pool.query(
        `UPDATE contratos 
         SET ${updates.join(", ")}
         WHERE id = $${paramIndex}
         RETURNING *`,
        values
      );
    }

    // Procesar múltiples archivos nuevos
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        if (file.buffer) {
          await pool.query(
            "INSERT INTO documentos_contrato (contract_id, document, nombre_archivo) VALUES ($1, $2, $3)",
            [contratoId, file.buffer, file.originalname || `archivo_${Date.now()}.pdf`]
          );
        }
      }
    }

    const result = await pool.query(
      "SELECT * FROM contratos WHERE id = $1",
      [contratoId]
    );

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CONTRATOS_ACTUALIZAR: actualizó contrato ID ${contratoId} - ${
          titulo || contratoExistente.rows[0].titulo
        }`,
      ]
    );

    res.json(result.rows[0]);
  } catch (err) {
    return responderError(res, err, "Error al actualizar contrato");
  }
});

// DEF-04: los archivos de un contrato solo se entregan a usuarios de la empresa
// dueña del cliente. Si el contrato es de otra empresa (o no existe) responde 404,
// igual que GET /contratos/:id, para no revelar que existe.
async function contratoDeMiEmpresa(req, res, next) {
  const noEncontrado = () =>
    res.status(404).json({
      error: "No encontrado",
      glosa: "Contrato no encontrado o no pertenece a tu empresa",
    });
  // Un número de contrato que no es un entero no existe (y no llega a la base de datos)
  if (!/^\d+$/.test(req.params.id)) return noEncontrado();
  try {
    const result = await pool.query(
      `SELECT c.id FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [req.params.id, req.authUser.empresaId]
    );
    if (result.rows.length === 0) return noEncontrado();
    return next();
  } catch (err) {
    return next(err);
  }
}

// Endpoint para listar todos los archivos de un contrato
router.get("/:id/files", requireAuth, contratoDeMiEmpresa, async (req, res) => {
  try {
    const docs = await pool.query(
      "SELECT id, nombre_archivo, created_at FROM documentos_contrato WHERE contract_id=$1 ORDER BY created_at DESC",
      [req.params.id]
    );
    res.json(docs.rows);
  } catch (err) {
    return responderError(res, err, "Error al obtener archivos");
  }
});

// Entrega un documento del contrato y deja la descarga en la auditoría.
// RF-6.1 (DEF-ET-04): la descarga de documentos es una acción crítica. La usan
// la descarga por número de archivo y la ruta antigua (último archivo).
function descargarDocumento(consulta, parametros) {
  return async (req, res) => {
    try {
      const doc = await pool.query(consulta, parametros(req));
      if (doc.rows.length === 0)
        return res.status(404).json({ error: "Documento no encontrado" });
      const buffer = doc.rows[0].document;
      const nombreArchivo = doc.rows[0].nombre_archivo || "contrato.pdf";
      await pool.query(
        "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
        [
          req.authUser.nombreUsuario,
          `DOCUMENTOS_DESCARGAR: descargó el documento "${nombreArchivo}" del contrato ID ${req.params.id}`,
        ]
      );
      // RF-5.2: tipo según el archivo, nosniff y nombre saneado (utils/tiposArchivo.js)
      cabecerasDescarga(res, nombreArchivo, buffer);
      res.send(buffer);
    } catch (err) {
      return responderError(res, err, "Error al obtener archivo");
    }
  };
}

// Endpoint para descargar un archivo específico
router.get(
  "/:id/file/:fileId",
  requireAuth,
  contratoDeMiEmpresa,
  descargarDocumento(
    "SELECT document, nombre_archivo FROM documentos_contrato WHERE id=$1 AND contract_id=$2",
    (req) => [req.params.fileId, req.params.id]
  )
);

// Endpoint legacy para compatibilidad (devuelve el último archivo)
router.get(
  "/:id/file",
  requireAuth,
  contratoDeMiEmpresa,
  descargarDocumento(
    "SELECT document, nombre_archivo FROM documentos_contrato WHERE contract_id=$1 ORDER BY id DESC LIMIT 1",
    (req) => [req.params.id]
  )
);

// Endpoint para eliminar un archivo específico
router.delete("/:id/file/:fileId", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const contratoId = req.params.id;
    const fileId = req.params.fileId;

    // Verificar que el contrato pertenece a la empresa del usuario
    const contratoCheck = await pool.query(
      `SELECT c.id
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [contratoId, empresaId]
    );

    if (contratoCheck.rows.length === 0) {
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Contrato no encontrado o no pertenece a tu empresa",
      });
    }

    // Verificar que el archivo pertenece al contrato
    const fileCheck = await pool.query(
      "SELECT id, nombre_archivo FROM documentos_contrato WHERE id=$1 AND contract_id=$2",
      [fileId, contratoId]
    );

    if (fileCheck.rows.length === 0) {
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Archivo no encontrado o no pertenece a este contrato",
      });
    }

    await pool.query(
      "DELETE FROM documentos_contrato WHERE id=$1",
      [fileId]
    );

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CONTRATOS_ELIMINAR_ARCHIVO: eliminó archivo ${fileCheck.rows[0].nombre_archivo || fileId} del contrato ID ${contratoId}`,
      ]
    );

    res.json({ deleted: true });
  } catch (err) {
    return responderError(res, err, "Error al eliminar archivo");
  }
});

// DEF-02: solo un administrador puede eliminar, y solo contratos de su empresa
router.delete("/:id", requireAdmin, async (req, res) => {
  try {
    const authUser = req.authUser;

    const propio = await pool.query(
      `SELECT c.id FROM contratos c
       JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [req.params.id, authUser.empresaId]
    );
    if (propio.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });

    await pool.query("DELETE FROM documentos_contrato WHERE contract_id=$1", [
      req.params.id,
    ]);
    await pool.query("DELETE FROM contratos WHERE id=$1", [req.params.id]);

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser.nombreUsuario,
        `CONTRATOS_ELIMINAR: eliminó contrato ID ${req.params.id}`,
      ]
    );

    res.json({ deleted: true });
  } catch (err) {
    return responderError(res, err, "Error al eliminar contrato");
  }
});

// Endpoint para generar/compartir enlace con contraseña
router.post("/:id/share", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const contratoId = req.params.id;
    const { password } = req.body;

    if (!password || password.length < 4) {
      return res.status(400).json({
        error: "Contraseña inválida",
        glosa: "La contraseña debe tener al menos 4 caracteres",
      });
    }

    // Verificar que el contrato pertenece a la empresa del usuario
    const contratoCheck = await pool.query(
      `SELECT c.id, c.titulo
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [contratoId, empresaId]
    );

    if (contratoCheck.rows.length === 0) {
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Contrato no encontrado o no pertenece a tu empresa",
      });
    }

    // Generar token único
    const shareToken = crypto.randomBytes(32).toString("hex");

    // R-08 / DEF-006: la contraseña del enlace se guarda con hash bcrypt
    // (antes quedaba en texto plano en la columna share_password_hash)
    await pool.query(
      `UPDATE contratos 
       SET share_token = $1, share_password_hash = $2, share_enabled = true
       WHERE id = $3`,
      [shareToken, await hashContrasena(password), contratoId]
    );

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CONTRATOS_COMPARTIR: generó enlace compartido para contrato ID ${contratoId}`,
      ]
    );

    const baseUrl = process.env.FRONTEND_URL || "http://localhost:5173";
    const shareUrl = `${baseUrl}/contratos/compartido/${shareToken}`;

    res.json({
      shareUrl,
      shareToken,
      message: "Enlace compartido generado exitosamente",
    });
  } catch (err) {
    return responderError(res, err, "Error al generar enlace compartido");
  }
});

// Endpoint para desactivar compartir
router.delete("/:id/share", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const contratoId = req.params.id;

    // Verificar que el contrato pertenece a la empresa del usuario
    const contratoCheck = await pool.query(
      `SELECT c.id
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [contratoId, empresaId]
    );

    if (contratoCheck.rows.length === 0) {
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Contrato no encontrado o no pertenece a tu empresa",
      });
    }

    await pool.query(
      `UPDATE contratos 
       SET share_token = NULL, share_password_hash = NULL, share_enabled = false
       WHERE id = $1`,
      [contratoId]
    );

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CONTRATOS_COMPARTIR: desactivó enlace compartido para contrato ID ${contratoId}`,
      ]
    );

    res.json({ message: "Enlace compartido desactivado" });
  } catch (err) {
    return responderError(res, err, "Error al desactivar enlace compartido");
  }
});

// Endpoint para obtener información del enlace compartido (solo para el dueño)
router.get("/:id/share", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const contratoId = req.params.id;

    // Verificar que el contrato pertenece a la empresa del usuario
    const contratoCheck = await pool.query(
      `SELECT c.id, c.share_token, c.share_enabled
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE c.id = $1 AND cl.empresa_id = $2 AND cl.eliminado_en IS NULL`,
      [contratoId, empresaId]
    );

    if (contratoCheck.rows.length === 0) {
      return res.status(404).json({
        error: "No encontrado",
        glosa: "Contrato no encontrado o no pertenece a tu empresa",
      });
    }

    const contrato = contratoCheck.rows[0];
    const baseUrl = process.env.FRONTEND_URL || "http://localhost:5173";
    const shareUrl = contrato.share_token
      ? `${baseUrl}/contratos/compartido/${contrato.share_token}`
      : null;

    res.json({
      shareEnabled: contrato.share_enabled || false,
      shareToken: contrato.share_token,
      shareUrl,
    });
  } catch (err) {
    return responderError(res, err, "Error al obtener información de compartir");
  }
});

module.exports = router;
