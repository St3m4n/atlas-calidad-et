const express = require("express");
const { pool } = require("../db");
const { responderError } = require("../middleware/errores");
const { requireAuth } = require("../middleware/auth");
const router = express.Router();

function calcularDiasEntreFechas(fecha1, fecha2) {
  const date1 = new Date(fecha1);
  const date2 = new Date(fecha2);
  date1.setHours(0, 0, 0, 0);
  date2.setHours(0, 0, 0, 0);
  const diffTime = date2 - date1;
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays;
}

router.get("/", requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;

    const empresaId = authUser.empresaId;
    const hoy = new Date();
    const hoyFormateado = hoy.toISOString().split("T")[0]; // YYYY-MM-DD

    const fecha15Dias = new Date(hoy);
    fecha15Dias.setDate(fecha15Dias.getDate() + 15);
    const fecha15DiasFormateada = fecha15Dias.toISOString().split("T")[0];

    const fecha30Dias = new Date(hoy);
    fecha30Dias.setDate(fecha30Dias.getDate() + 30);
    const fecha30DiasFormateada = fecha30Dias.toISOString().split("T")[0];

    const contratosProximosAVencerResult = await pool.query(
      `SELECT 
        c.id, 
        c.fecha_fin,
        cl.nombre AS cliente
      FROM contratos c
      INNER JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
        AND c.fecha_fin >= $2 
        AND c.fecha_fin <= $3
      ORDER BY c.fecha_fin ASC
      LIMIT 10`,
      [empresaId, hoyFormateado, fecha30DiasFormateada]
    );

    const contratosProximosAVencer = contratosProximosAVencerResult.rows.map(
      (contrato) => {
        const diasRestantes = calcularDiasEntreFechas(
          hoyFormateado,
          contrato.fecha_fin
        );
        return {
          id: contrato.id,
          cliente: contrato.cliente,
          fechaVencimiento: contrato.fecha_fin,
          diasRestantes: diasRestantes,
        };
      }
    );

    const contratosVencidosResult = await pool.query(
      `SELECT 
        c.id, 
        c.fecha_fin,
        cl.nombre AS cliente
      FROM contratos c
      INNER JOIN clientes cl ON cl.id = c.cliente_id
      WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
        AND c.fecha_fin < $2
      ORDER BY c.fecha_fin DESC
      LIMIT 10`,
      [empresaId, hoyFormateado]
    );

    const contratosVencidos = contratosVencidosResult.rows.map((contrato) => {
      const diasVencidos = Math.abs(
        calcularDiasEntreFechas(contrato.fecha_fin, hoyFormateado)
      );
      return {
        id: contrato.id,
        cliente: contrato.cliente,
        fechaVencimiento: contrato.fecha_fin,
        diasVencidos: diasVencidos,
      };
    });

    const totalUsuariosResult = await pool.query(
      "SELECT COUNT(*) as total FROM empresa_usuarios WHERE empresa_id = $1",
      [empresaId]
    );
    const totalUsuarios = Number.parseInt(totalUsuariosResult.rows[0].total, 10);

    const totalClientesResult = await pool.query(
      "SELECT COUNT(*) as total FROM clientes WHERE empresa_id = $1 AND eliminado_en IS NULL",
      [empresaId]
    );
    const totalClientes = Number.parseInt(totalClientesResult.rows[0].total, 10);

    const contratos15DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha15DiasFormateada]
    );
    const contratos15Dias = Number.parseInt(contratos15DiasResult.rows[0].total, 10);

    const contratos30DiasResult = await pool.query(
      `SELECT COUNT(*) as total 
       FROM contratos c
       INNER JOIN clientes cl ON cl.id = c.cliente_id
       WHERE cl.empresa_id = $1 AND cl.eliminado_en IS NULL 
         AND c.fecha_fin >= $2 
         AND c.fecha_fin <= $3`,
      [empresaId, hoyFormateado, fecha30DiasFormateada]
    );
    const contratos30Dias = Number.parseInt(contratos30DiasResult.rows[0].total, 10);

    res.json({
      contratosProximosAVencer,
      contratosVencidos,
      metricas: {
        totalUsuarios,
        totalClientes,
        contratos15Dias,
        contratos30Dias,
      },
    });
  } catch (err) {
    return responderError(res, err, "Error al obtener métricas");
  }
});

module.exports = router;
