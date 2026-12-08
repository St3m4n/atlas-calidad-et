// PRUEBAS DE INTEGRACIÓN - RF-6.1 (DEF-ET-04): la descarga de documentos es una
// acción crítica y debe quedar registrada en la auditoría, tanto la que hace un
// usuario con sesión como la que hace una persona invitada (invitaciones, ERS v2.0).
// La prueba crea su propio contrato con un PDF y lo borra al terminar.
const request = require("supertest");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const { conToken, iniciarSesion, crearContratoConPdf, borrarContrato } = require("../apoyo");

const PDF_DE_PRUEBA = Buffer.from("%PDF-1.4\n% documento de prueba DEF-ET-04\n");
const NOMBRE_ARCHIVO = `auditoria-${Date.now()}.pdf`;
const CORREO_INVITADO = `invitado-${Date.now()}@prueba.cl`;

let tokenAdmin;
let tokenEditor;
let contratoId;
let archivoId;

beforeAll(async () => {
  tokenAdmin = await iniciarSesion("admin", "admin");
  tokenEditor = await iniciarSesion("editor", "editor");
  ({ contratoId, archivoId } = await crearContratoConPdf(tokenAdmin, {
    titulo: `Contrato DEF-ET-04 ${Date.now()}`,
    pdf: PDF_DE_PRUEBA,
    nombreArchivo: NOMBRE_ARCHIVO,
  }));
});

afterAll(async () => {
  await pool.query("DELETE FROM auditoria WHERE accion LIKE $1", [`%${NOMBRE_ARCHIVO}%`]);
  await pool.query("DELETE FROM auditoria WHERE accion LIKE $1", [`%${CORREO_INVITADO}%`]);
  await borrarContrato(contratoId);
  await pool.end();
});

async function registrosDeDescarga() {
  const { rows } = await pool.query(
    "SELECT usuario_id, accion FROM auditoria WHERE accion LIKE $1 ORDER BY id",
    [`%${NOMBRE_ARCHIVO}%`]
  );
  return rows;
}

describe("RF-6.1 / DEF-ET-04 Auditoría de descargas de documentos", () => {
  test("La descarga de un administrador queda registrada con su usuario", async () => {
    const res = await request(app)
      .get(`/contratos/${contratoId}/file/${archivoId}`)
      .set(conToken(tokenAdmin));
    expect(res.status).toBe(200);

    const registros = await registrosDeDescarga();
    expect(registros).toHaveLength(1);
    expect(registros[0].usuario_id).toBe("admin");
    expect(registros[0].accion).toContain("DOCUMENTOS_DESCARGAR");
    expect(registros[0].accion).toContain(`contrato ID ${contratoId}`);
  });

  test("La descarga de un editor (solo lectura) también queda registrada", async () => {
    const res = await request(app).get(`/contratos/${contratoId}/file`).set(conToken(tokenEditor));
    expect(res.status).toBe(200);
    const registros = await registrosDeDescarga();
    expect(registros.map((r) => r.usuario_id)).toEqual(["admin", "editor"]);
  });

  test("El registro aparece en la auditoría de la empresa (GET /auditoria)", async () => {
    const res = await request(app).get("/auditoria").set(conToken(tokenAdmin));
    expect(res.status).toBe(200);
    const acciones = res.body.map((r) => r.accion);
    expect(acciones.some((a) => a.includes(NOMBRE_ARCHIVO))).toBe(true);
  });

  test("Una descarga rechazada (sin sesión) no genera registro de descarga", async () => {
    const antes = (await registrosDeDescarga()).length;
    const res = await request(app).get(`/contratos/${contratoId}/file/${archivoId}`);
    expect(res.status).toBe(401);
    expect(await registrosDeDescarga()).toHaveLength(antes);
  });

  test("La descarga de una persona invitada queda a nombre de quien la invitó, con su correo", async () => {
    const invitar = await request(app)
      .post(`/contratos/${contratoId}/invitaciones`)
      .set(conToken(tokenAdmin))
      .send({ correo: CORREO_INVITADO, permiso: "descargar" });
    expect(invitar.status).toBe(201);
    const token = invitar.body.enlace.split("/invitacion/")[1];

    const res = await request(app)
      .post(`/public/invitaciones/documentos/${archivoId}`)
      .send({ token, correo: CORREO_INVITADO, modo: "descargar" });
    expect(res.status).toBe(200);

    const ultimo = (await registrosDeDescarga()).at(-1);
    expect(ultimo.usuario_id).toBe("admin");
    expect(ultimo.accion).toContain("DOCUMENTOS_DESCARGAR_INVITACION");
    expect(ultimo.accion).toContain(CORREO_INVITADO);
  });
});
