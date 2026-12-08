// PRUEBAS DE INTEGRACIÓN - ERS v2.0, sección 2.2: "Compartir y gestionar el acceso
// a documentos de un contrato mediante invitación" (reemplaza al enlace con
// contraseña del ERS v1, RF-5.5). También RB-2, RB-4, RB-5 y RF-6.1 (auditoría).
// La prueba crea sus propios contratos con varios PDF y los borra al terminar.
// El límite de intentos fallidos se baja a 5 solo para esta prueba.
process.env.LIMITE_INVITACION_FALLIDOS = "5";

jest.mock("nodemailer", () => {
  const sendMail = jest.fn().mockResolvedValue({ messageId: "prueba" });
  return { createTransport: jest.fn(() => ({ sendMail })), sendMail };
});

const crypto = require("node:crypto");
const request = require("supertest");
const nodemailer = require("nodemailer");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const {
  conToken,
  iniciarSesion,
  registrarOtraEmpresa,
  borrarOtraEmpresa,
  crearContratoConPdf,
  borrarContrato,
} = require("../apoyo");

const SUFIJO = Date.now();
const CORREO = `invitada-${SUFIJO}@prueba.cl`;
const PDF_A = Buffer.from("%PDF-1.4\n% documento A de la invitación\n");
const PDF_B = Buffer.from("%PDF-1.4\n% documento B de la invitación\n");
const GENERICO = {
  error: "Invitación no válida",
  glosa: expect.stringContaining("No pudimos abrir la invitación"),
};

let tokenAdmin;
let tokenEditor;
let otra;
let contratoId;
let otroContrato;
const documentos = [];

const tokenDe = (res) => res.body.enlace.split("/invitacion/")[1];
// Registros de un contrato (el número completo: "contrato ID 12" no debe tomar el 120)
const delContrato = (id) => `contrato ID ${id}\\y`;
const sha256 = (texto) => crypto.createHash("sha256").update(texto).digest("hex");

function invitar(datos, token = tokenAdmin, id = contratoId) {
  return request(app).post(`/contratos/${id}/invitaciones`).set(conToken(token)).send(datos);
}

function acceder(token, correo = CORREO) {
  return request(app).post("/public/invitaciones/acceso").send({ token, correo });
}

function documento(token, documentoId, modo, correo = CORREO) {
  return request(app).post(`/public/invitaciones/documentos/${documentoId}`).send({ token, correo, modo });
}

async function auditoria(prefijo) {
  const { rows } = await pool.query(
    "SELECT usuario_id, accion FROM auditoria WHERE accion LIKE $1 AND accion ~ $2 ORDER BY id",
    [`${prefijo}:%`, delContrato(contratoId)]
  );
  return rows;
}

beforeAll(async () => {
  tokenAdmin = await iniciarSesion("admin", "admin");
  tokenEditor = await iniciarSesion("editor", "editor");
  otra = await registrarOtraEmpresa("invita");

  // RF-5.2: un contrato con dos documentos subidos de una vez
  const creado = await request(app)
    .post("/contratos")
    .set(conToken(tokenAdmin))
    .field("cliente_id", "1")
    .field("titulo", `Contrato invitaciones ${SUFIJO}`)
    .field("fecha_inicio", "2026-01-01")
    .field("fecha_fin", "2026-12-31")
    .attach("files", PDF_A, { filename: "documento-a.pdf", contentType: "application/pdf" })
    .attach("files", PDF_B, { filename: "documento-b.pdf", contentType: "application/pdf" });
  contratoId = creado.body.id;
  const { rows } = await pool.query(
    "SELECT id, nombre_archivo FROM documentos_contrato WHERE contract_id = $1 ORDER BY id",
    [contratoId]
  );
  documentos.push(...rows);

  ({ contratoId: otroContrato } = await crearContratoConPdf(tokenAdmin, {
    titulo: `Otro contrato invitaciones ${SUFIJO}`,
    pdf: PDF_A,
    nombreArchivo: "otro.pdf",
  }));
});

afterAll(async () => {
  await pool.query("DELETE FROM auditoria WHERE accion ~ $1 OR accion ~ $2", [
    delContrato(contratoId),
    delContrato(otroContrato),
  ]);
  await borrarContrato(contratoId);
  await borrarContrato(otroContrato);
  await borrarOtraEmpresa(otra);
  await pool.end();
});

describe("RF-5.2 Varios documentos por contrato", () => {
  test("Al crear el contrato se guardan todos los archivos enviados", () => {
    expect(documentos.map((d) => d.nombre_archivo)).toEqual(["documento-a.pdf", "documento-b.pdf"]);
  });

  test("Al editar se agregan más archivos sin borrar los anteriores, y cada uno se descarga", async () => {
    const res = await request(app)
      .put(`/contratos/${contratoId}`)
      .set(conToken(tokenAdmin))
      .attach("files", PDF_B, { filename: "anexo-1.pdf", contentType: "application/pdf" })
      .attach("files", PDF_A, { filename: "anexo-2.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(200);

    const lista = await request(app).get(`/contratos/${contratoId}/files`).set(conToken(tokenEditor));
    expect(lista.status).toBe(200);
    expect(lista.body.map((d) => d.nombre_archivo).sort()).toEqual([
      "anexo-1.pdf",
      "anexo-2.pdf",
      "documento-a.pdf",
      "documento-b.pdf",
    ]);
    documentos.splice(0, documentos.length, ...lista.body);

    for (const doc of lista.body) {
      const descarga = await request(app)
        .get(`/contratos/${contratoId}/file/${doc.id}`)
        .set(conToken(tokenAdmin));
      expect(descarga.status).toBe(200);
      expect(descarga.headers["content-type"]).toMatch(/application\/pdf/);
    }
  });

  test("Más de 10 archivos en una sola carga se rechaza con 400", async () => {
    let solicitud = request(app)
      .put(`/contratos/${contratoId}`)
      .set(conToken(tokenAdmin));
    for (let i = 0; i < 11; i++) {
      solicitud = solicitud.attach("files", PDF_A, { filename: `exceso-${i}.pdf`, contentType: "application/pdf" });
    }
    const res = await solicitud;
    expect(res.status).toBe(400);
  });
});

describe("Crear invitaciones (solo administrador de la empresa)", () => {
  let creada;

  test("El administrador crea una invitación: 201, enlace con token y solo el hash en la base", async () => {
    creada = await invitar({ correo: `  ${CORREO.toUpperCase()} ` });
    expect(creada.status).toBe(201);
    expect(creada.body.enlace).toMatch(/^https?:\/\/[^/]+\/invitacion\/[\w-]{43}$/);
    expect(creada.body.correo_enviado).toBe(false);
    expect(creada.body.invitacion).toMatchObject({
      correo: CORREO,
      permiso: "ver",
      estado: "pendiente",
      creada_por: "admin",
      accesos: 0,
    });
    expect(creada.body.invitacion.token_hash).toBeUndefined();

    // Vence en 7 días por defecto
    const dias = (new Date(creada.body.invitacion.vence_en) - Date.now()) / 86400000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThanOrEqual(7);

    const token = tokenDe(creada);
    const { rows } = await pool.query("SELECT token_hash FROM invitaciones_contrato WHERE id = $1", [
      creada.body.invitacion.id,
    ]);
    expect(rows[0].token_hash).toBe(sha256(token));
    expect(rows[0].token_hash).not.toContain(token);
  });

  test("Se puede elegir el permiso de descarga y otra vigencia (3 días)", async () => {
    const res = await invitar({ correo: CORREO, permiso: "descargar", dias_vigencia: 3 });
    expect(res.status).toBe(201);
    expect(res.body.invitacion.permiso).toBe("descargar");
    const dias = (new Date(res.body.invitacion.vence_en) - Date.now()) / 86400000;
    expect(Math.round(dias)).toBe(3);
  });

  test("Con SMTP configurado la invitación se envía por correo", async () => {
    process.env.SMTP_HOST = "smtp.prueba.local";
    try {
      const res = await invitar({ correo: CORREO });
      expect(res.status).toBe(201);
      expect(res.body.correo_enviado).toBe(true);
      const mensaje = nodemailer.sendMail.mock.calls.at(-1)[0];
      expect(mensaje.to).toBe(CORREO);
      expect(mensaje.text).toContain(res.body.enlace);
    } finally {
      delete process.env.SMTP_HOST;
    }
  });

  test("RB-4: el editor no puede crear invitaciones (403)", async () => {
    const res = await invitar({ correo: CORREO }, tokenEditor);
    expect(res.status).toBe(403);
  });

  test("RB-2: un administrador de otra empresa recibe 404", async () => {
    const res = await invitar({ correo: CORREO }, otra.token);
    expect(res.status).toBe(404);
  });

  test("Sin sesión responde 401", async () => {
    const res = await request(app).post(`/contratos/${contratoId}/invitaciones`).send({ correo: CORREO });
    expect(res.status).toBe(401);
  });

  test("Un contrato que no existe responde 404", async () => {
    expect((await invitar({ correo: CORREO }, tokenAdmin, 999999999)).status).toBe(404);
    expect((await invitar({ correo: CORREO }, tokenAdmin, "abc")).status).toBe(404);
  });

  test.each([
    [{}, "correo"],
    [{ correo: "no-es-un-correo" }, "correo"],
    [{ correo: CORREO, permiso: "editar" }, "permiso"],
    [{ correo: CORREO, dias_vigencia: 0 }, "dias_vigencia"],
    [{ correo: CORREO, dias_vigencia: 31 }, "dias_vigencia"],
    [{ correo: CORREO, dias_vigencia: 2.5 }, "dias_vigencia"],
    [{ correo: CORREO, dias_vigencia: "muchos" }, "dias_vigencia"],
  ])("Datos no válidos %j -> 400 en el campo %s", async (datos, campo) => {
    const res = await invitar(datos);
    expect(res.status).toBe(400);
    expect(res.body.detalles.map((d) => d.field)).toContain(campo);
  });
});

describe("Listar invitaciones", () => {
  test("Administrador y editor ven la lista con su estado, sin el hash del token", async () => {
    for (const token of [tokenAdmin, tokenEditor]) {
      const res = await request(app).get(`/contratos/${contratoId}/invitaciones`).set(conToken(token));
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThanOrEqual(3);
      expect(res.body.every((i) => i.estado && i.correo === CORREO)).toBe(true);
      expect(JSON.stringify(res.body)).not.toMatch(/token/);
    }
  });

  test("Otra empresa recibe 404 y sin sesión 401", async () => {
    const ruta = `/contratos/${contratoId}/invitaciones`;
    expect((await request(app).get(ruta).set(conToken(otra.token))).status).toBe(404);
    expect((await request(app).get(ruta)).status).toBe(401);
  });
});

describe("Acceso de la persona invitada (sin cuenta)", () => {
  let tokenVer;
  let tokenDescargar;

  beforeAll(async () => {
    tokenVer = tokenDe(await invitar({ correo: CORREO, permiso: "ver" }));
    tokenDescargar = tokenDe(await invitar({ correo: CORREO, permiso: "descargar" }));
  });

  test("Con el token y su correo (sin importar mayúsculas) ve el contrato y TODOS sus documentos", async () => {
    const res = await acceder(tokenVer, CORREO.toUpperCase());
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.permiso).toBe("ver");
    expect(res.body.contrato).toMatchObject({ id: contratoId, titulo: `Contrato invitaciones ${SUFIJO}` });
    expect(res.body.documentos).toHaveLength(4);
    expect(res.body.documentos[0].document).toBeUndefined();
  });

  test("Tras entrar, la invitación queda 'aceptada' y cuenta los accesos", async () => {
    await acceder(tokenVer);
    const { rows } = await pool.query(
      "SELECT aceptada_en, accesos FROM invitaciones_contrato WHERE token_hash = $1",
      [sha256(tokenVer)]
    );
    expect(rows[0].aceptada_en).not.toBeNull();
    expect(rows[0].accesos).toBe(2);
    const lista = await request(app).get(`/contratos/${contratoId}/invitaciones`).set(conToken(tokenAdmin));
    expect(lista.body.find((i) => i.accesos === 2).estado).toBe("aceptada");
  });

  test("Permiso 'ver': abre el documento (inline) pero no lo puede descargar (403)", async () => {
    const ver = await documento(tokenVer, documentos[0].id, "ver");
    expect(ver.status).toBe(200);
    expect(ver.headers["content-type"]).toMatch(/application\/pdf/);
    expect(ver.headers["content-disposition"]).toMatch(/^inline; filename="/);
    expect(ver.headers["x-content-type-options"]).toBe("nosniff");

    const descargar = await documento(tokenVer, documentos[0].id, "descargar");
    expect(descargar.status).toBe(403);
  });

  test("Permiso 'descargar': descarga el documento (attachment)", async () => {
    const res = await documento(tokenDescargar, documentos[1].id, "descargar");
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="/);
    expect(res.headers["content-disposition"]).toContain(documentos[1].nombre_archivo);
  });

  test("Un nombre de archivo con comillas o tildes no rompe el encabezado de descarga", async () => {
    const { rows } = await pool.query(
      "INSERT INTO documentos_contrato (contract_id, document, nombre_archivo) VALUES ($1, $2, $3) RETURNING id",
      [contratoId, PDF_A, 'informe "año"\\final\t.pdf']
    );
    const res = await documento(tokenDescargar, rows[0].id, "descargar");
    await pool.query("DELETE FROM documentos_contrato WHERE id = $1", [rows[0].id]);
    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toBe(
      `attachment; filename="informe _a_o__final.pdf"; filename*=UTF-8''${encodeURIComponent("informe _año__final.pdf")}`
    );
  });

  test("Un documento de otro contrato (o con número no válido) responde 404", async () => {
    const { rows } = await pool.query("SELECT id FROM documentos_contrato WHERE contract_id = $1", [otroContrato]);
    expect((await documento(tokenDescargar, rows[0].id, "ver")).status).toBe(404);
    expect((await documento(tokenDescargar, "abc", "ver")).status).toBe(404);
  });

  test("Correo con formato no válido responde 400", async () => {
    const res = await acceder(tokenDescargar, "no-es-correo");
    expect(res.status).toBe(400);
  });

  test("Correo equivocado, token inexistente o mal formado: el mismo error genérico (404)", async () => {
    const respuestas = [
      await acceder(tokenDescargar, "otra-persona@prueba.cl"),
      await acceder("x".repeat(43)),
      await acceder("corto"),
      await documento("y".repeat(43), documentos[0].id, "ver"),
    ];
    for (const res of respuestas) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(GENERICO);
    }
  });

  test("Una invitación vencida responde el mismo error genérico", async () => {
    const token = tokenDe(await invitar({ correo: CORREO }));
    await pool.query("UPDATE invitaciones_contrato SET vence_en = now() - interval '1 minute' WHERE token_hash = $1", [
      sha256(token),
    ]);
    const res = await acceder(token);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(GENERICO);
  });

  test("RF-4: si el cliente del contrato se eliminó (lógicamente), la invitación deja de funcionar", async () => {
    const token = tokenDe(await invitar({ correo: CORREO }));
    const marcar = (valor) =>
      pool.query(
        "UPDATE clientes SET eliminado_en = $1 WHERE id = (SELECT cliente_id FROM contratos WHERE id = $2)",
        [valor, contratoId]
      );
    await marcar(new Date());
    try {
      const res = await acceder(token);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(GENERICO);
    } finally {
      await marcar(null);
    }
  });

  test("Tras 5 intentos fallidos con una invitación responde 429, aun con el correo correcto", async () => {
    const token = tokenDe(await invitar({ correo: CORREO }));
    for (let i = 0; i < 5; i++) {
      expect((await acceder(token, `intento${i}@prueba.cl`)).status).toBe(404);
    }
    const bloqueado = await acceder(token);
    expect(bloqueado.status).toBe(429);
    // Otra invitación desde la misma IP sigue funcionando
    expect((await acceder(tokenVer)).status).toBe(200);
  });
});

describe("Revocar invitaciones (solo administrador)", () => {
  let invitacion;
  let token;

  beforeAll(async () => {
    const res = await invitar({ correo: CORREO });
    invitacion = res.body.invitacion;
    token = tokenDe(res);
  });

  test("RB-4: el editor no puede revocar (403); otra empresa recibe 404", async () => {
    const ruta = `/contratos/${contratoId}/invitaciones/${invitacion.id}`;
    expect((await request(app).delete(ruta).set(conToken(tokenEditor))).status).toBe(403);
    expect((await request(app).delete(ruta).set(conToken(otra.token))).status).toBe(404);
  });

  test("Una invitación de otro contrato o con número no válido responde 404", async () => {
    const otroContratoRuta = `/contratos/${otroContrato}/invitaciones/${invitacion.id}`;
    expect((await request(app).delete(otroContratoRuta).set(conToken(tokenAdmin))).status).toBe(404);
    const noValida = `/contratos/${contratoId}/invitaciones/abc`;
    expect((await request(app).delete(noValida).set(conToken(tokenAdmin))).status).toBe(404);
  });

  test("El administrador la revoca; el enlace deja de funcionar con el error genérico", async () => {
    expect((await acceder(token)).status).toBe(200);
    const ruta = `/contratos/${contratoId}/invitaciones/${invitacion.id}`;
    const res = await request(app).delete(ruta).set(conToken(tokenAdmin));
    expect(res.status).toBe(200);
    expect(res.body.invitacion).toMatchObject({ estado: "revocada", revocada_por: "admin" });

    const despues = await acceder(token);
    expect(despues.status).toBe(404);
    expect(despues.body).toEqual(GENERICO);

    // Revocarla otra vez responde 404
    expect((await request(app).delete(ruta).set(conToken(tokenAdmin))).status).toBe(404);
  });
});

describe("RF-6.1 Auditoría de las invitaciones", () => {
  test("Crear, revocar, acceder, rechazar, ver y descargar quedan registrados a nombre del administrador", async () => {
    for (const accion of [
      "INVITACION_CREAR",
      "INVITACION_REVOCAR",
      "INVITACION_ACCESO",
      "INVITACION_ACCESO_RECHAZADO",
      "DOCUMENTOS_VER_INVITACION",
      "DOCUMENTOS_DESCARGAR_INVITACION",
    ]) {
      const registros = await auditoria(accion);
      expect(registros.length).toBeGreaterThan(0);
      expect(registros.every((r) => r.usuario_id === "admin")).toBe(true);
    }
    const [acceso] = await auditoria("INVITACION_ACCESO");
    expect(acceso.accion).toContain(CORREO);
  });

  test("Los registros no contienen el token de ninguna invitación", async () => {
    const { rows } = await pool.query("SELECT accion FROM auditoria WHERE accion ~ $1", [delContrato(contratoId)]);
    expect(rows.some((r) => /[\w-]{43}/.test(r.accion))).toBe(false);
  });

  test("Los accesos de la persona invitada se ven en la auditoría de la empresa (GET /auditoria)", async () => {
    const res = await request(app).get("/auditoria").set(conToken(tokenAdmin));
    expect(res.status).toBe(200);
    const acciones = res.body.map((r) => r.accion);
    expect(acciones.some((a) => a.startsWith("INVITACION_ACCESO:") && a.includes(CORREO))).toBe(true);
  });

  test("Al eliminar el contrato se eliminan sus invitaciones", async () => {
    const { contratoId: temporal } = await crearContratoConPdf(tokenAdmin, {
      titulo: `Contrato temporal ${SUFIJO}`,
      pdf: PDF_A,
      nombreArchivo: "temporal.pdf",
    });
    await invitar({ correo: CORREO }, tokenAdmin, temporal);
    const borrar = await request(app).delete(`/contratos/${temporal}`).set(conToken(tokenAdmin));
    expect(borrar.status).toBe(200);
    const { rows } = await pool.query("SELECT 1 FROM invitaciones_contrato WHERE contrato_id = $1", [temporal]);
    expect(rows).toHaveLength(0);
    await pool.query("DELETE FROM auditoria WHERE accion ~ $1", [delContrato(temporal)]);
  });
});
