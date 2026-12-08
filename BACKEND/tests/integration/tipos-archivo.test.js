// PRUEBAS DE INTEGRACIÓN - RF-5.2 (ERS v2.0): documentos PDF, DOC, PPT, JPG y PNG
// Antes se aceptaba un archivo de cualquier tipo (por ejemplo un ejecutable) y la
// descarga respondía siempre "application/pdf" con el nombre del archivo copiado
// tal cual en Content-Disposition (un nombre con comillas o saltos de línea
// rompía la cabecera). Ahora se valida la extensión Y la firma del contenido, y la
// descarga entrega el tipo correcto, nosniff y el nombre saneado.
const request = require("supertest");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const { conToken, iniciarSesion, borrarContrato } = require("../apoyo");

const SUFIJO = Date.now();
const ARCHIVOS = {
  pdf: Buffer.from("%PDF-1.4\n% RF-5.2\n"),
  png: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]),
  jpg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]),
  docx: Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), Buffer.alloc(16)]),
  ppt: Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(16)]),
  exe: Buffer.concat([Buffer.from("MZ\x90\x00", "latin1"), Buffer.alloc(16)]),
};
const contratos = [];
let token;

function crearContrato(adjuntos, titulo = `Contrato RF-5.2 ${SUFIJO}`) {
  let solicitud = request(app)
    .post("/contratos")
    .set(conToken(token))
    .field("cliente_id", "1")
    .field("titulo", titulo)
    .field("fecha_inicio", "2026-01-01")
    .field("fecha_fin", "2026-12-31");
  for (const [contenido, nombre] of adjuntos) {
    solicitud = solicitud.attach("files", contenido, { filename: nombre, contentType: "application/octet-stream" });
  }
  return solicitud.then((res) => {
    if (res.body.id) contratos.push(res.body.id);
    return res;
  });
}

async function documentos(contratoId) {
  return (await pool.query("SELECT id, nombre_archivo FROM documentos_contrato WHERE contract_id = $1 ORDER BY id", [contratoId])).rows;
}

const binario = (res, cb) => {
  const partes = [];
  res.on("data", (p) => partes.push(p));
  res.on("end", () => cb(null, Buffer.concat(partes)));
};

beforeAll(async () => {
  token = await iniciarSesion("admin", "admin");
});

afterAll(async () => {
  for (const id of contratos) await borrarContrato(id);
  await pool.end();
});

describe("RF-5.2 Se aceptan los tipos permitidos", () => {
  let contratoId;
  let docs;
  beforeAll(async () => {
    const res = await crearContrato([
      [ARCHIVOS.pdf, "contrato.pdf"],
      [ARCHIVOS.png, "plano.PNG"],
      [ARCHIVOS.jpg, "foto.jpg"],
      [ARCHIVOS.docx, "anexo.docx"],
      [ARCHIVOS.ppt, "presentación.ppt"],
    ]);
    expect(res.status).toBe(201);
    contratoId = res.body.id;
    docs = await documentos(contratoId);
  });

  test("Se guardan los 5 documentos (pdf, png, jpg, docx, ppt)", () => {
    expect(docs.map((d) => d.nombre_archivo)).toEqual([
      "contrato.pdf",
      "plano.PNG",
      "foto.jpg",
      "anexo.docx",
      "presentación.ppt",
    ]);
  });

  test.each([
    [0, "application/pdf", "inline"],
    [1, "image/png", "inline"],
    [2, "image/jpeg", "inline"],
    [3, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "attachment"],
    [4, "application/vnd.ms-powerpoint", "attachment"],
  ])("La descarga del documento %i responde Content-Type %s (%s) y nosniff", async (i, tipo, modo) => {
    const res = await request(app)
      .get(`/contratos/${contratoId}/file/${docs[i].id}`)
      .set(conToken(token))
      .buffer(true)
      .parse(binario);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe(tipo);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-disposition"].startsWith(`${modo}; filename="`)).toBe(true);
  });

  test("El nombre con acentos va en filename* (RFC 5987) y en ASCII en filename", async () => {
    const res = await request(app).get(`/contratos/${contratoId}/file/${docs[4].id}`).set(conToken(token));
    expect(res.headers["content-disposition"]).toBe(
      "attachment; filename=\"presentaci_n.ppt\"; filename*=UTF-8''presentaci%C3%B3n.ppt"
    );
  });

  test("Agregar un documento permitido al editar el contrato -> 200", async () => {
    const res = await request(app)
      .put(`/contratos/${contratoId}`)
      .set(conToken(token))
      .attach("files", ARCHIVOS.png, { filename: "nuevo.png", contentType: "image/png" });
    expect(res.status).toBe(200);
    expect((await documentos(contratoId)).map((d) => d.nombre_archivo)).toContain("nuevo.png");
  });
});

describe("RF-5.2 Se rechazan los demás tipos con 400 y un mensaje claro", () => {
  test("Un ejecutable .exe -> 400 y no se crea el contrato", async () => {
    const titulo = `Contrato RF-5.2 exe ${SUFIJO}`;
    const res = await crearContrato([[ARCHIVOS.exe, "programa.exe"]], titulo);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Tipo de archivo no permitido");
    expect(res.body.glosa).toMatch(/PDF, DOC, DOCX, PPT, PPTX, JPG y PNG/);
    expect(res.body.glosa).toMatch(/programa\.exe/);
    const creado = await pool.query("SELECT id FROM contratos WHERE titulo = $1", [titulo]);
    expect(creado.rows).toHaveLength(0);
  });

  test("Un ejecutable renombrado a .pdf se rechaza por su firma -> 400", async () => {
    const res = await crearContrato([[ARCHIVOS.exe, "factura.pdf"]]);
    expect(res.status).toBe(400);
    expect(res.body.glosa).toMatch(/factura\.pdf/);
    expect(res.body.glosa).toMatch(/corresponder a la extensión/);
  });

  test("Una imagen PNG renombrada a .docx -> 400", async () => {
    const res = await crearContrato([[ARCHIVOS.png, "informe.docx"]]);
    expect(res.status).toBe(400);
  });

  test("Un archivo vacío -> 400", async () => {
    const res = await crearContrato([[Buffer.alloc(0), "vacio.pdf"]]);
    expect(res.status).toBe(400);
  });

  test("Un archivo no permitido junto a uno válido -> 400 (no se guarda ninguno)", async () => {
    const titulo = `Contrato RF-5.2 mixto ${SUFIJO}`;
    const res = await crearContrato([[ARCHIVOS.pdf, "ok.pdf"], [ARCHIVOS.exe, "script.js"]], titulo);
    expect(res.status).toBe(400);
    expect(res.body.glosa).toMatch(/script\.js/);
    expect((await pool.query("SELECT id FROM contratos WHERE titulo = $1", [titulo])).rows).toHaveLength(0);
  });

  test("Al editar un contrato también se rechaza un tipo no permitido -> 400", async () => {
    const creado = await crearContrato([[ARCHIVOS.pdf, "base.pdf"]]);
    const res = await request(app)
      .put(`/contratos/${creado.body.id}`)
      .set(conToken(token))
      .attach("files", ARCHIVOS.exe, { filename: "virus.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(400);
    expect((await documentos(creado.body.id)).map((d) => d.nombre_archivo)).toEqual(["base.pdf"]);
  });
});

describe("RF-5.2 Nombres de archivo peligrosos en la descarga", () => {
  let contratoId;
  beforeAll(async () => {
    const res = await crearContrato([[ARCHIVOS.png, 'foto"\r\nX-Inyectada: si.png']]);
    expect(res.status).toBe(201);
    contratoId = res.body.id;
  });

  test("Un nombre con comillas y CRLF se sanea: no rompe ni inyecta cabeceras (antes 500)", async () => {
    const [doc] = await documentos(contratoId);
    const res = await request(app).get(`/contratos/${contratoId}/file/${doc.id}`).set(conToken(token));
    expect(res.status).toBe(200);
    expect(res.headers["x-inyectada"]).toBeUndefined();
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["content-disposition"]).toBe(
      "inline; filename=\"foto_X-Inyectada: si.png\"; filename*=UTF-8''foto_X-Inyectada%3A%20si.png"
    );
  });

  test("Un documento antiguo cuyo contenido no corresponde a su nombre se entrega como descarga genérica", async () => {
    const antiguo = await pool.query(
      "INSERT INTO documentos_contrato (contract_id, document, nombre_archivo) VALUES ($1, $2, $3) RETURNING id",
      [contratoId, ARCHIVOS.exe, "antiguo.pdf"]
    );
    const res = await request(app).get(`/contratos/${contratoId}/file/${antiguo.rows[0].id}`).set(conToken(token));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/octet-stream");
    expect(res.headers["content-disposition"].startsWith("attachment;")).toBe(true);
  });
});

describe("RF-5.2 La invitación también entrega el tipo correcto", () => {
  // ERS v2.0, sección 2.2: los documentos se comparten por invitación (sin cuenta)
  const CORREO_INVITADO = "invitado.rf52@example.com";
  const invitarYPedir = async (nombre, permiso, modo) => {
    const creado = await crearContrato([[ARCHIVOS.png, nombre]]);
    const contratoId = creado.body.id;
    const invitacion = await request(app)
      .post(`/contratos/${contratoId}/invitaciones`)
      .set(conToken(token))
      .send({ correo: CORREO_INVITADO, permiso });
    expect(invitacion.status).toBe(201);
    const tokenInvitacion = invitacion.body.enlace.split("/invitacion/")[1];
    const [doc] = await documentos(contratoId);
    return request(app)
      .post(`/public/invitaciones/documentos/${doc.id}`)
      .send({ token: tokenInvitacion, correo: CORREO_INVITADO, modo })
      .buffer(true)
      .parse(binario);
  };

  test("Ver una imagen -> image/png, nosniff y nombre saneado (inline)", async () => {
    const res = await invitarYPedir("plano compartido.png", "ver", "ver");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-disposition"]).toBe(
      "inline; filename=\"plano compartido.png\"; filename*=UTF-8''plano%20compartido.png"
    );
    expect(res.body.equals(ARCHIVOS.png)).toBe(true);
  });

  test("Descargar con permiso 'descargar' fuerza attachment aunque el tipo se pueda ver", async () => {
    const res = await invitarYPedir("plano descarga.png", "descargar", "descargar");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="plano descarga.png"/);
  });
});
