const express = require("express");
const { pool } = require("../db");
const { responderError } = require("../middleware/errores");
const { requireAuth } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { clienteSchema } = require("../validations/clients");
const { cifrarCliente, descifrarCliente } = require("../utils/cifrado");
const router = express.Router();

// R-06: los datos del cliente se leen igual al crear y al actualizar
// (antes la lista de los 25 campos estaba repetida en las dos rutas).
// El orden es el de las columnas en el INSERT y el UPDATE.
const CAMPOS_CLIENTE = [
  "nombre", "correo", "telefono", "direccion",
  "es_empresa", "nombre_banco", "numero_cuenta", "titular_cuenta",
  "rut", "nombre_fantasia", "giro_actividad_economica", "nombre_representante",
  "cargo_representante", "correo_representante", "telefono_representante", "relacion_representante",
  "direccion_calle", "direccion_numero", "direccion_ciudad", "direccion_region",
  "sitio_web", "telefono_corporativo", "metodo_pago", "dia_pago",
  "moneda",
];

// Valores enviados, en el orden de CAMPOS_CLIENTE. Un campo que no viene queda
// en null, salvo es_empresa, que queda en false.
// NFR-SEG-3: el RUT y los datos bancarios se guardan cifrados (utils/cifrado.js).
function valoresDelCliente(datos) {
  const cifrados = cifrarCliente(datos);
  return CAMPOS_CLIENTE.map((campo) => cifrados[campo] ?? (campo === "es_empresa" ? false : null));
}

// RF-4: un cliente eliminado (eliminación lógica) no se muestra ni se modifica:
// todas las consultas de clientes llevan la condición "eliminado_en IS NULL".
// La respuesta no incluye los datos internos de la eliminación y entrega
// descifrados el RUT y los datos bancarios (NFR-SEG-3).
function respuestaCliente(fila) {
  const cliente = descifrarCliente(fila);
  delete cliente.eliminado_en;
  delete cliente.eliminado_por;
  return cliente;
}

// NFR-SEG-3: si un dato cifrado fue alterado (o la clave no corresponde), se
// responde un error controlado sin mostrar el dato ni detalles internos.
function responderErrorCliente(res, err, titulo) {
  if (err?.code === "ECIFRADO") {
    console.error(`${titulo}: ${err.message}`);
    return res.status(500).json({
      error: titulo,
      glosa: "No fue posible leer los datos protegidos del cliente: el dato guardado no pasó la verificación de integridad",
    });
  }
  return responderError(res, err, titulo);
}

router.post("/", requireAuth, validate(clienteSchema), async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;

    const result = await pool.query(
      `INSERT INTO clientes (
        nombre, correo, telefono, direccion, es_empresa, nombre_banco, numero_cuenta, titular_cuenta,
        rut, nombre_fantasia, giro_actividad_economica,
        nombre_representante, cargo_representante, correo_representante, telefono_representante, relacion_representante,
        direccion_calle, direccion_numero, direccion_ciudad, direccion_region, sitio_web, telefono_corporativo,
        metodo_pago, dia_pago, moneda,
        empresa_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26) RETURNING *`,
      [...valoresDelCliente(req.body), empresaId]
    );

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CLIENTES_CREAR: creó cliente ${req.body.nombre}`,
      ]
    );

    res.status(201).json(respuestaCliente(result.rows[0]));
  } catch (err) {
    return responderErrorCliente(res, err, "Error al crear cliente");
  }
});

router.get("/", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM clientes WHERE empresa_id = $1 AND eliminado_en IS NULL ORDER BY id DESC",
      [req.authUser.empresaId]
    );
    res.json(result.rows.map(respuestaCliente));
  } catch (err) {
    return responderErrorCliente(res, err, "Error al listar clientes");
  }
});

router.get("/search", requireAuth, async (req, res) => {
  const { name } = req.query;
  try {
    const authUser = req.authUser;

    const result = await pool.query(
      "SELECT * FROM clientes WHERE nombre ILIKE $1 AND empresa_id = $2 AND eliminado_en IS NULL ORDER BY nombre ASC",
      [`%${name || ""}%`, authUser.empresaId]
    );
    // NFR-SEG-3: la búsqueda es por nombre. El RUT y el número de cuenta están
    // cifrados con un IV aleatorio, así que no se pueden buscar con LIKE.
    res.json(result.rows.map(respuestaCliente));
  } catch (err) {
    return responderErrorCliente(res, err, "Error en búsqueda");
  }
});

router.get("/:id", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const result = await pool.query(
      "SELECT * FROM clientes WHERE id=$1 AND empresa_id = $2 AND eliminado_en IS NULL",
      [req.params.id, authUser.empresaId]
    );

    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });

    res.json(respuestaCliente(result.rows[0]));
  } catch (err) {
    return responderErrorCliente(res, err, "Error al obtener cliente");
  }
});

router.put("/:id", requireAuth, validate(clienteSchema), async (req, res) => {
  try {
    const authUser = req.authUser;

    const result = await pool.query(
      `UPDATE clientes SET 
        nombre=$1, correo=$2, telefono=$3, direccion=$4, es_empresa=$5, nombre_banco=$6, numero_cuenta=$7, titular_cuenta=$8,
        rut=$9, nombre_fantasia=$10, giro_actividad_economica=$11,
        nombre_representante=$12, cargo_representante=$13, correo_representante=$14, telefono_representante=$15, relacion_representante=$16,
        direccion_calle=$17, direccion_numero=$18, direccion_ciudad=$19, direccion_region=$20, sitio_web=$21, telefono_corporativo=$22,
        metodo_pago=$23, dia_pago=$24, moneda=$25
      WHERE id=$26 AND empresa_id = $27 AND eliminado_en IS NULL RETURNING *`,
      [...valoresDelCliente(req.body), req.params.id, authUser.empresaId]
    );

    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CLIENTES_ACTUALIZAR: actualizó cliente ID ${req.params.id}`,
      ]
    );

    res.json(respuestaCliente(result.rows[0]));
  } catch (err) {
    return responderErrorCliente(res, err, "Error al actualizar cliente");
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    // RB-4 / RB-5: solo un administrador puede eliminar clientes
    if (authUser.rolNombre !== "administrador") {
      return res.status(403).json({
        error: "Acción no permitida",
        glosa: "Solo un administrador puede eliminar clientes",
      });
    }

    // RF-4: eliminación lógica. El cliente queda en la tabla con la fecha y el
    // usuario que lo eliminó, y deja de aparecer en listados, búsquedas, métricas
    // y en la creación de contratos. Sus contratos y documentos se conservan.
    const result = await pool.query(
      `UPDATE clientes SET eliminado_en = now(), eliminado_por = $3
       WHERE id = $1 AND empresa_id = $2 AND eliminado_en IS NULL RETURNING id, nombre`,
      [req.params.id, authUser.empresaId, authUser.usuarioId ?? null]
    );

    if (result.rows.length === 0)
      return res.status(404).json({ error: "No encontrado" });

    await pool.query(
      "INSERT INTO auditoria (usuario_id, accion) VALUES ($1, $2)",
      [
        authUser?.nombreUsuario || null,
        `CLIENTES_ELIMINAR: eliminó (eliminación lógica) cliente ID ${req.params.id} - ${result.rows[0].nombre}`,
      ]
    );

    res.json({ deleted: true, eliminacion: "logica" });
  } catch (err) {
    return responderError(res, err, "Error al eliminar cliente");
  }
});

module.exports = router;
