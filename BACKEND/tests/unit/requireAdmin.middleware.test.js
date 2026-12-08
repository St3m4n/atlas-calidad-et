// PRUEBA UNITARIA CON SIMULACIONES (mocks) - DEF-02, RF-1.2 y alertas de auditoría
// Probamos el control de acceso por rol sin servidor ni base de datos: la
// consulta de la sesión (tabla sesiones) y la auditoría se simulan.
const jwt = require("jsonwebtoken");
const requireAdmin = require("../../src/middleware/requireAdmin");
const { requireAuth } = require("../../src/middleware/auth");
const sesiones = require("../../src/utils/sesiones");
const { pool } = require("../../src/db");

let sesionAbierta;
let auditoria;

beforeEach(() => {
  sesionAbierta = jest.spyOn(sesiones, "sesionVigente").mockResolvedValue(true);
  auditoria = jest.spyOn(pool, "query").mockResolvedValue({ rows: [], rowCount: 1 });
});

afterEach(() => {
  jest.restoreAllMocks();
});

function crearRespuestaFalsa() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.once = jest.fn();
  return res;
}

function peticionCon(payload) {
  const token = jwt.sign({ sid: 7, ...payload }, process.env.JWT_SECRET);
  return { method: "DELETE", originalUrl: "/clientes/1?x=1", ip: "10.0.0.9", headers: { authorization: `Bearer ${token}` } };
}

test("Sin encabezado Authorization -> 401", async () => {
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAdmin({ headers: {} }, res, next);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test("Token firmado con otra clave -> 401", async () => {
  const token = jwt.sign({ sid: 7, empresaId: 1, rolNombre: "administrador" }, "otra-clave");
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAdmin({ headers: { authorization: `Bearer ${token}` } }, res, next);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test("Token sin empresa asociada -> 401", async () => {
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAdmin(peticionCon({ rolNombre: "administrador" }), res, next);
  expect(res.status).toHaveBeenCalledWith(401);
});

test("RF-1.2: token sin sesión (sid), como los de 2 horas de antes -> 401", async () => {
  const token = jwt.sign({ empresaId: 1, rolNombre: "administrador" }, process.env.JWT_SECRET);
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAuth({ headers: { authorization: `Bearer ${token}` } }, res, next);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
});

test("RF-1.2: token bien firmado pero con la sesión cerrada -> 401", async () => {
  sesionAbierta.mockResolvedValue(false);
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAuth(peticionCon({ empresaId: 1, rolNombre: "administrador" }), res, next);
  expect(sesionAbierta).toHaveBeenCalledWith(7);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(res.json.mock.calls[0][0].glosa).toMatch(/sesión fue cerrada/);
  expect(next).not.toHaveBeenCalled();
});

test("Si la consulta de la sesión falla -> 500 genérico, sin detalles", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  sesionAbierta.mockRejectedValue(new Error('relation "sesiones" does not exist'));
  for (const middleware of [requireAuth, requireAdmin]) {
    const res = crearRespuestaFalsa();
    const next = jest.fn();
    await middleware(peticionCon({ empresaId: 1, rolNombre: "administrador" }), res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toMatch(/relation/);
    expect(next).not.toHaveBeenCalled();
  }
});

test("Usuario editor -> 403 y queda la alerta ACCESO_DENEGADO en la auditoría", async () => {
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAdmin(peticionCon({ empresaId: 1, rolNombre: "editor", nombreUsuario: "editor" }), res, next);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(next).not.toHaveBeenCalled();
  const [sql, valores] = auditoria.mock.calls[0];
  expect(sql).toMatch(/INSERT INTO auditoria/);
  expect(valores[0]).toBe("editor");
  expect(valores[1]).toBe("ACCESO_DENEGADO: DELETE /clientes/1 (rol editor, IP 10.0.0.9) requiere rol administrador");
});

test("Si la auditoría falla, el editor igual recibe 403 (la alerta no rompe la respuesta)", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  auditoria.mockRejectedValue(new Error("sin base de datos"));
  const res = crearRespuestaFalsa();
  await requireAdmin(peticionCon({ empresaId: 1, rolNombre: "editor" }), res, jest.fn());
  expect(res.status).toHaveBeenCalledWith(403);
});

test("Usuario administrador -> deja pasar y guarda el usuario", async () => {
  const req = peticionCon({ empresaId: 1, rolNombre: "administrador", nombreUsuario: "admin" });
  const res = crearRespuestaFalsa();
  const next = jest.fn();
  await requireAdmin(req, res, next);
  expect(next).toHaveBeenCalled();
  expect(req.authUser.nombreUsuario).toBe("admin");
  expect(res.once).toHaveBeenCalledWith("finish", expect.any(Function));
});
