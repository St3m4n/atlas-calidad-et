// PRUEBAS DE INTEGRACIÓN - Único administrador de la empresa (routes/users.js)
// GET /usuarios/:id informa si el usuario es el único administrador (el
// formulario de edición bloquea el cambio de rol) y PUT /usuarios/:id no deja
// quitarle el rol al único administrador. El conteo llega de PostgreSQL como
// texto ("1"), por eso la ruta lo convierte con Number.parseInt(..., 10)
// (SonarQube S7773). La base de datos se simula para fijar cada caso.
const request = require("supertest");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const { firmarToken } = require("../../src/middleware/auth");

const sesiones = require("../../src/utils/sesiones");

// RF-1.2: el token lleva su sesión (sid); la sesión se da por abierta en cada prueba
const tokenAdmin = firmarToken({
  sid: 1,
  usuarioId: 1,
  nombreUsuario: "admin",
  empresaUsuarioId: 1,
  empresaId: 1,
  rolId: 1,
  rolNombre: "administrador",
});
const conToken = { Authorization: `Bearer ${tokenAdmin}` };

const USUARIO_ADMIN = { id: 5, nombre_usuario: "otro_admin", correo: "otro@prueba.cl", rol_id: 1 };

beforeEach(() => jest.spyOn(sesiones, "sesionVigente").mockResolvedValue(true));
afterEach(() => jest.restoreAllMocks());
afterAll(() => pool.end());

describe("GET /usuarios/:id informa si es el único administrador", () => {
  test.each([
    ["1", true],
    ["2", false],
  ])("con %s administrador(es) en la empresa -> es_unico_administrador = %s", async (conteo, esperado) => {
    jest
      .spyOn(pool, "query")
      .mockResolvedValueOnce({ rows: [{ ...USUARIO_ADMIN }] })
      .mockResolvedValueOnce({ rows: [{ count: conteo }] });

    const res = await request(app).get("/usuarios/5").set(conToken);

    expect(res.status).toBe(200);
    expect(res.body.es_unico_administrador).toBe(esperado);
  });

  test("un usuario que no es administrador nunca es el único administrador", async () => {
    const consulta = jest
      .spyOn(pool, "query")
      .mockResolvedValueOnce({ rows: [{ ...USUARIO_ADMIN, rol_id: 2 }] });

    const res = await request(app).get("/usuarios/5").set(conToken);

    expect(res.status).toBe(200);
    expect(res.body.es_unico_administrador).toBe(false);
    expect(consulta).toHaveBeenCalledTimes(1);
  });
});

describe("PUT /usuarios/:id no deja sin administrador a la empresa", () => {
  // El formulario envía el correo junto con el rol (el esquema exige al menos
  // un campo conocido; rol_id se lee del cuerpo original)
  function simularAdministradores(conteo) {
    return jest
      .spyOn(pool, "query")
      .mockResolvedValueOnce({ rows: [{ rol_id: 1 }] }) // vínculo con la empresa
      .mockResolvedValueOnce({ rows: [{ rol_id: 1 }] }) // rol actual: administrador
      .mockResolvedValueOnce({ rows: [{ count: conteo }] }); // administradores de la empresa
  }

  test("quitar el rol al único administrador -> 400", async () => {
    simularAdministradores("1");

    const res = await request(app).put("/usuarios/5").set(conToken).send({ correo: "otro@prueba.cl", rol_id: 2 });

    expect(res.status).toBe(400);
    expect(res.body.glosa).toMatch(/único administrador/);
  });

  test("si hay otro administrador el cambio de rol sigue adelante", async () => {
    const consulta = simularAdministradores("2").mockResolvedValue({
      rows: [{ id: 5, nombre_usuario: "otro_admin", correo: "otro@prueba.cl", rol_id: 2 }],
    });

    const res = await request(app).put("/usuarios/5").set(conToken).send({ correo: "otro@prueba.cl", rol_id: 2 });

    expect(res.status).not.toBe(400);
    expect(consulta.mock.calls.length).toBeGreaterThan(3);
  });
});
