// PRUEBAS DE INTEGRACIÓN - RF-4 (ERS v2.0): eliminación lógica de clientes
// "Se debe realizar una eliminación lógica solicitando al usuario confirmación
// antes de proceder". Antes DELETE /clientes/:id borraba la fila de la tabla.
// Ahora el cliente queda en la tabla con eliminado_en y eliminado_por, y deja de
// aparecer en listados, búsquedas, detalle, métricas y en la creación de contratos.
// La prueba crea sus propios clientes y contrato, y los borra al terminar.
const request = require("supertest");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const { conToken, iniciarSesion, clienteDePrueba, crearContratoConPdf, borrarContrato } = require("../apoyo");

const SUFIJO = Date.now();
const PDF = Buffer.from("%PDF-1.4\n% RF-4\n");
const idsCreados = [];
let token;
let tokenEditor;
let cliente;
let contratoId;
let usuarioAdminId;

async function crearCliente(nombre, datos = {}) {
  const res = await request(app)
    .post("/clientes")
    .set(conToken(token))
    .send({ ...clienteDePrueba(nombre), ...datos });
  if (res.body.id) idsCreados.push(res.body.id);
  return res;
}

beforeAll(async () => {
  token = await iniciarSesion("admin", "admin");
  tokenEditor = await iniciarSesion("editor", "editor");
  usuarioAdminId = (await pool.query("SELECT id FROM usuarios WHERE nombre_usuario = 'admin'")).rows[0].id;
  cliente = (await crearCliente(`Cliente RF4 ${SUFIJO}`)).body;
  ({ contratoId } = await crearContratoConPdf(token, {
    clienteId: cliente.id,
    titulo: `Contrato RF4 ${SUFIJO}`,
    pdf: PDF,
    nombreArchivo: "rf4.pdf",
  }));
});

afterAll(async () => {
  await borrarContrato(contratoId);
  await pool.query("DELETE FROM clientes WHERE id = ANY($1::bigint[])", [idsCreados]);
  await pool.end();
});

describe("RF-4 Solo un administrador elimina clientes", () => {
  test("Un editor recibe 403 y el cliente sigue vigente", async () => {
    const res = await request(app).delete(`/clientes/${cliente.id}`).set(conToken(tokenEditor));
    expect(res.status).toBe(403);
    const fila = await pool.query("SELECT eliminado_en FROM clientes WHERE id = $1", [cliente.id]);
    expect(fila.rows[0].eliminado_en).toBeNull();
  });
});

describe("RF-4 El administrador elimina: eliminación lógica", () => {
  let respuesta;
  beforeAll(async () => {
    respuesta = await request(app).delete(`/clientes/${cliente.id}`).set(conToken(token));
  });

  test("DELETE /clientes/:id -> 200 e informa que la eliminación es lógica", () => {
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({ deleted: true, eliminacion: "logica" });
  });

  test("La fila sigue en la tabla con la fecha y el usuario que la eliminó", async () => {
    const fila = await pool.query("SELECT id, nombre, eliminado_en, eliminado_por FROM clientes WHERE id = $1", [cliente.id]);
    expect(fila.rows).toHaveLength(1);
    expect(fila.rows[0].nombre).toBe(cliente.nombre);
    expect(fila.rows[0].eliminado_en).toBeInstanceOf(Date);
    expect(String(fila.rows[0].eliminado_por)).toBe(String(usuarioAdminId));
  });

  test("La auditoría registra CLIENTES_ELIMINAR como eliminación lógica", async () => {
    const aud = await pool.query(
      "SELECT usuario_id, accion FROM auditoria WHERE accion LIKE $1 ORDER BY id DESC LIMIT 1",
      [`CLIENTES_ELIMINAR:%cliente ID ${cliente.id} %`]
    );
    expect(aud.rows[0].usuario_id).toBe("admin");
    expect(aud.rows[0].accion).toMatch(/eliminación lógica/);
  });

  test("No aparece en el listado ni en la búsqueda", async () => {
    const lista = await request(app).get("/clientes").set(conToken(token));
    expect(lista.body.map((c) => c.id)).not.toContain(cliente.id);
    const busqueda = await request(app).get(`/clientes/search?name=RF4 ${SUFIJO}`).set(conToken(token));
    expect(busqueda.status).toBe(200);
    expect(busqueda.body).toEqual([]);
  });

  test("Obtenerlo, editarlo o eliminarlo de nuevo responde 404", async () => {
    expect((await request(app).get(`/clientes/${cliente.id}`).set(conToken(token))).status).toBe(404);
    const editar = await request(app)
      .put(`/clientes/${cliente.id}`)
      .set(conToken(token))
      .send(clienteDePrueba(`Cliente RF4 editado ${SUFIJO}`));
    expect(editar.status).toBe(404);
    expect((await request(app).delete(`/clientes/${cliente.id}`).set(conToken(token))).status).toBe(404);
  });

  test("Las respuestas no incluyen los datos internos de la eliminación", async () => {
    const lista = await request(app).get("/clientes").set(conToken(token));
    expect(lista.body.length).toBeGreaterThan(0);
    expect(lista.body[0]).not.toHaveProperty("eliminado_en");
    expect(lista.body[0]).not.toHaveProperty("eliminado_por");
  });

  test("No se pueden crear contratos para el cliente eliminado -> 404", async () => {
    const res = await request(app)
      .post("/contratos")
      .set(conToken(token))
      .field("cliente_id", String(cliente.id))
      .field("titulo", `Contrato RF4 nuevo ${SUFIJO}`)
      .field("fecha_inicio", "2026-01-01")
      .field("fecha_fin", "2026-12-31");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("Cliente no encontrado");
  });

  test("Un contrato no se puede pasar a un cliente eliminado -> 404", async () => {
    const otro = (await crearCliente(`Cliente RF4 otro ${SUFIJO}`)).body;
    const propio = await crearContratoConPdf(token, {
      clienteId: otro.id,
      titulo: `Contrato RF4 otro ${SUFIJO}`,
      pdf: PDF,
      nombreArchivo: "rf4-otro.pdf",
    });
    try {
      const res = await request(app)
        .put(`/contratos/${propio.contratoId}`)
        .set(conToken(token))
        .field("cliente_id", String(cliente.id));
      expect(res.status).toBe(404);
      const sigue = await pool.query("SELECT cliente_id FROM contratos WHERE id = $1", [propio.contratoId]);
      expect(String(sigue.rows[0].cliente_id)).toBe(String(otro.id));
    } finally {
      await borrarContrato(propio.contratoId);
    }
  });

  test("Sus contratos se conservan en la base pero no se muestran", async () => {
    const enBase = await pool.query("SELECT id FROM contratos WHERE id = $1", [contratoId]);
    expect(enBase.rows).toHaveLength(1);
    const lista = await request(app).get("/contratos").set(conToken(token));
    expect(lista.body.map((c) => c.id)).not.toContain(contratoId);
    expect((await request(app).get(`/contratos/${contratoId}`).set(conToken(token))).status).toBe(404);
    expect((await request(app).get(`/contratos/${contratoId}/files`).set(conToken(token))).status).toBe(404);
  });

  test("Las métricas y el dashboard ya no lo cuentan", async () => {
    const metricas = (await request(app).get("/metricas").set(conToken(token))).body.metricas;
    const conteo = async (consulta) => Number((await pool.query(consulta)).rows[0].n);
    const vigentes = await conteo("SELECT COUNT(*) AS n FROM clientes WHERE empresa_id = 1 AND eliminado_en IS NULL");
    const todos = await conteo("SELECT COUNT(*) AS n FROM clientes WHERE empresa_id = 1");
    expect(metricas.totalClientes).toBe(vigentes);
    expect(metricas.totalClientes).toBeLessThan(todos);
    const dashboard = (await request(app).get("/contratos/dashboard").set(conToken(token))).body;
    expect(dashboard.totalClientes).toBe(metricas.totalClientes);
  });

  test("Se puede volver a registrar un cliente con el mismo correo", async () => {
    const res = await crearCliente(`Cliente RF4 nuevo ${SUFIJO}`, { correo: cliente.correo });
    expect(res.status).toBe(201);
  });

  test("Dos clientes vigentes no pueden tener el mismo correo -> 409", async () => {
    const res = await crearCliente(`Cliente RF4 repetido ${SUFIJO}`, { correo: cliente.correo });
    expect(res.status).toBe(409);
  });
});
