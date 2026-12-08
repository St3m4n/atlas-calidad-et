const express = require("express");
const { pool } = require("../db");
const { responderError } = require("../middleware/errores");
const { listarDeLaEmpresa } = require("../utils/listados");
const validate = require("../middleware/validate");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { revocarSesionesYAuditar } = require("../utils/sesiones");
const {
  createEmpresaUsuarioSchema,
  updateEmpresaUsuarioSchema,
} = require("../validations/empresa_usuarios");
const { hashContrasena } = require("../utils/contrasenas");

const router = express.Router();

// DEF-05 (RB-5): solo un administrador agrega usuarios a su empresa
// (antes bastaba cualquier sesión, incluida la de un editor)
router.post("/", requireAdmin, validate(createEmpresaUsuarioSchema), async (req, res) => {
  try {
    const authUser = req.authUser;
    const empresaId = authUser.empresaId;
    let usuarioId;
    const { usuario_id, rol_id, nombre_usuario, contrasena_hash, correo } =
      req.body;

    if (usuario_id) {
      usuarioId = usuario_id;
    } else if (nombre_usuario && contrasena_hash && correo) {
      const usuarioResult = await pool.query(
        "INSERT INTO usuarios (nombre_usuario, contrasena_hash, correo) VALUES ($1, $2, $3) RETURNING id, nombre_usuario, correo, created_at",
        [nombre_usuario, await hashContrasena(contrasena_hash), correo]
      );
      usuarioId = usuarioResult.rows[0].id;
    } else {
      return res.status(400).json({
        error: "Datos inválidos",
        glosa:
          "Debe proporcionar usuario_id o los datos del usuario (nombre_usuario, contrasena_hash, correo)",
      });
    }

    if (!rol_id) {
      return res.status(400).json({
        error: "Datos inválidos",
        glosa: "El campo rol_id es requerido",
      });
    }

    const result = await pool.query(
      "INSERT INTO empresa_usuarios (empresa_id, usuario_id, rol_id) VALUES ($1, $2, $3) RETURNING *",
      [empresaId, usuarioId, rol_id]
    );

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `EMPRESA_USUARIOS_CREAR: vinculó usuario ${usuarioId} a empresa ${empresaId} con rol ${rol_id}`,
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    return responderError(res, err, "Error al crear vínculo");
  }
});

router.get("/", requireAuth, listarDeLaEmpresa("Error al listar usuarios", `
      SELECT 
        u.id,
        u.nombre_usuario,
        u.correo,
        eu.created_at,
        eu.rol_id,
        r.nombre AS rol_nombre
      FROM empresa_usuarios eu
      INNER JOIN usuarios u ON u.id = eu.usuario_id
      LEFT JOIN roles r ON r.id = eu.rol_id
      WHERE eu.empresa_id = $1
      ORDER BY eu.created_at DESC
    `));

// DEF-05 (RB-2): solo se entregan vínculos de la empresa del usuario
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM empresa_usuarios WHERE id=$1 AND empresa_id=$2",
      [req.params.id, req.authUser.empresaId]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });
    res.json(result.rows[0]);
  } catch (err) {
    return responderError(res, err, "Error al obtener vínculo");
  }
});

// DEF-05: solo el administrador modifica vínculos, y solo dentro de su empresa
// (antes, sin sesión, se podía mover a cualquier usuario a otra empresa como administrador)
router.put("/:id", requireAdmin, validate(updateEmpresaUsuarioSchema), async (req, res) => {
  const { empresa_id, usuario_id, rol_id } = req.body;
  try {
    const authUser = req.authUser;
    if (Number(empresa_id) !== Number(authUser.empresaId)) {
      return res.status(404).json({ error: "No encontrado" });
    }
    const result = await pool.query(
      "UPDATE empresa_usuarios SET usuario_id=$1, rol_id=$2 WHERE id=$3 AND empresa_id=$4 RETURNING *",
      [usuario_id, rol_id, req.params.id, authUser.empresaId]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `EMPRESA_USUARIOS_ACTUALIZAR: actualizó vínculo ID ${req.params.id}`,
      ]
    );

    res.json(result.rows[0]);
  } catch (err) {
    return responderError(res, err, "Error al actualizar vínculo");
  }
});

// DEF-02: solo un administrador puede eliminar, y solo vínculos de su empresa
router.delete("/:id", requireAdmin, async (req, res) => {
  try {
    const authUser = req.authUser;
    const result = await pool.query(
      "DELETE FROM empresa_usuarios WHERE id=$1 AND empresa_id=$2 RETURNING *",
      [req.params.id, authUser.empresaId]
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });

    // RF-1.2: quien sale de la empresa pierde de inmediato sus sesiones abiertas
    await revocarSesionesYAuditar({
      usuarioId: result.rows[0].usuario_id,
      motivo: "SALIDA_DE_LA_EMPRESA",
      autor: authUser.nombreUsuario,
    });

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser.nombreUsuario,
        `EMPRESA_USUARIOS_ELIMINAR: eliminó vínculo ID ${req.params.id}`,
      ]
    );

    res.json({ deleted: true });
  } catch (err) {
    return responderError(res, err, "Error al eliminar vínculo");
  }
});

module.exports = router;
