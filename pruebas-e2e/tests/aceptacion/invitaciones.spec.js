// PRUEBA DE ACEPTACIÓN: compartir los documentos de un contrato mediante invitación
// (ERS v2.0, sección 2.2; reemplaza al enlace con contraseña del ERS v1).
// El administrador invita a una persona por correo, la persona abre el enlace sin
// cuenta, confirma su correo y ve y descarga los documentos. Luego el administrador
// revoca la invitación y el enlace deja de funcionar. El editor ve la lista, pero
// no puede invitar ni revocar (RB-4).
// Si se define CAPTURAS (carpeta), se guardan capturas para las evidencias.
const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { API_URL, iniciarSesion, crearContratoConPdf, borrarContrato } = require("../apoyo");

const PDF_DE_PRUEBA = Buffer.from("%PDF-1.4\n% documento de prueba para la invitación\n");
const NOMBRE_ARCHIVO = "contrato-invitacion.pdf";

let tokenAdmin;
let contratoId;

async function capturar(pagina, testInfo, nombre) {
  if (!process.env.CAPTURAS || testInfo.project.name !== "computador") return;
  await pagina.screenshot({ path: path.join(process.env.CAPTURAS, `ET-INV-${nombre}.png`), fullPage: true });
}

// Cada perfil (computador, celular, etc.) crea su propio contrato por la API
test.beforeEach(async ({ request }, testInfo) => {
  ({ token: tokenAdmin, contratoId } = await crearContratoConPdf(request, {
    titulo: `Contrato invitación ${testInfo.project.name} ${Date.now()}`,
    nombreArchivo: NOMBRE_ARCHIVO,
    pdf: PDF_DE_PRUEBA,
  }));
});

test.afterEach(async ({ request }) => {
  await borrarContrato(request, tokenAdmin, contratoId);
});

test("CA-INV-1: el administrador invita, la persona invitada confirma su correo y ve y descarga los documentos", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(60000);
  const correo = `invitada-${testInfo.project.name}-${Date.now()}@prueba.cl`;

  // 1. El administrador crea la invitación desde el detalle del contrato
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  await page.goto(`/contratos/${contratoId}`);
  await expect(page.getByRole("heading", { name: "Invitaciones" })).toBeVisible();

  // Validación directa en el campo (NFR-USAB-4)
  const campoCorreo = page.getByLabel("Correo de la persona invitada");
  await campoCorreo.fill("no-es-un-correo");
  await campoCorreo.blur();
  await expect(page.getByText("Revisa el correo: debe tener la forma nombre@dominio.cl")).toBeVisible();

  await campoCorreo.fill(correo);
  await page.getByTestId("select-invitacion-permiso").click();
  await page.getByRole("option", { name: "Ver y descargar los documentos" }).click();
  await page.getByLabel("Días de vigencia").fill("5");
  await capturar(page, testInfo, "01-seccion-invitaciones");
  await page.getByRole("button", { name: "Enviar invitación" }).click();

  const cajaEnlace = page.getByTestId("invitacion-enlace-generado");
  await expect(cajaEnlace).toBeVisible();
  await expect(cajaEnlace).toBeFocused();
  const enlace = await page.getByTestId("input-invitacion-enlace").inputValue();
  expect(enlace).toMatch(/\/invitacion\/[\w-]{43}$/);
  const token = enlace.split("/invitacion/")[1];
  const invitacion = page.getByRole("listitem").filter({ hasText: correo });
  await expect(invitacion.getByText("Estado: Pendiente")).toBeVisible();
  await capturar(page, testInfo, "02-enlace-generado");

  // 2. La persona invitada, sin sesión, abre el enlace en un navegador aparte
  const contexto = await browser.newContext();
  const visitante = await contexto.newPage();
  const urlsApi = [];
  contexto.on("request", (r) => {
    if (r.url().startsWith(API_URL)) urlsApi.push(r.url());
  });
  await visitante.goto(new URL(new URL(enlace).pathname, page.url()).href);
  await expect(visitante.getByRole("heading", { name: "Documentos compartidos contigo" })).toBeVisible();
  await capturar(visitante, testInfo, "03-pagina-invitado");

  // Con otro correo: mensaje genérico, sin revelar si la invitación existe
  await visitante.getByLabel("Tu correo electrónico").fill("otra-persona@prueba.cl");
  await visitante.getByRole("button", { name: "Ver documentos" }).click();
  await expect(visitante.getByTestId("invitacion-error")).toContainText("No pudimos abrir la invitación");

  // Con su correo (sin importar mayúsculas) ve el contrato y sus documentos
  await visitante.getByLabel("Tu correo electrónico").fill(correo.toUpperCase());
  await visitante.getByRole("button", { name: "Ver documentos" }).click();
  await expect(visitante.getByText(NOMBRE_ARCHIVO)).toBeVisible();
  await expect(visitante.getByText("Tu permiso: Ver y descargar los documentos")).toBeVisible();
  await capturar(visitante, testInfo, "04-invitado-documentos");

  // Descarga: el código y el correo van en el cuerpo de un POST
  const [respuesta] = await Promise.all([
    visitante.waitForResponse((r) => r.url().includes("/public/invitaciones/documentos/")),
    visitante.getByRole("button", { name: `Descargar ${NOMBRE_ARCHIVO}` }).click(),
  ]);
  expect(respuesta.request().method()).toBe("POST");
  expect(respuesta.request().postDataJSON()).toMatchObject({ token, modo: "descargar" });
  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()["content-disposition"]).toMatch(/^attachment/);
  expect((await respuesta.body()).equals(PDF_DE_PRUEBA)).toBe(true);
  // El código de la invitación nunca viaja en la URL de la API
  expect(urlsApi.filter((u) => u.includes(token))).toEqual([]);

  // 3. El administrador ve la invitación aceptada y la revoca con confirmación
  await page.reload();
  await expect(invitacion.getByText("Estado: Aceptada")).toBeVisible();
  await invitacion.getByRole("button", { name: `Revocar la invitación de ${correo}` }).click();
  await expect(page.getByRole("dialog", { name: "¿Revocar la invitación?" })).toBeVisible();
  await page.getByRole("button", { name: "Sí, revocar" }).click();
  await expect(invitacion.getByText("Estado: Revocada")).toBeVisible();

  // 4. El enlace revocado ya no abre los documentos
  await visitante.reload();
  await visitante.getByLabel("Tu correo electrónico").fill(correo);
  await visitante.getByRole("button", { name: "Ver documentos" }).click();
  await expect(visitante.getByTestId("invitacion-error")).toContainText("No pudimos abrir la invitación");
  await contexto.close();

  // 5. El acceso y la descarga de la persona invitada quedan en la auditoría de la empresa
  const auditoria = await page.request.get(`${API_URL}/auditoria`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
  });
  const acciones = (await auditoria.json()).map((r) => r.accion);
  expect(acciones.some((a) => a.startsWith("INVITACION_ACCESO:") && a.includes(correo))).toBe(true);
  expect(acciones.some((a) => a.startsWith("DOCUMENTOS_DESCARGAR_INVITACION:") && a.includes(correo))).toBe(true);
  if (process.env.CAPTURAS && testInfo.project.name === "computador") {
    await page.goto("/auditoria");
    await expect(page.getByText(`INVITACION_ACCESO: ${correo}`).first()).toBeVisible();
    await capturar(page, testInfo, "05-auditoria");
  }
});

test("CA-INV-2 (RB-4): el editor ve las invitaciones pero no puede invitar ni revocar", async ({ page, request }) => {
  const correo = `para-editor-${Date.now()}@prueba.cl`;
  const creada = await request.post(`${API_URL}/contratos/${contratoId}/invitaciones`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` },
    data: { correo },
  });
  expect(creada.status()).toBe(201);

  await iniciarSesion(page, "editor", "editor");
  await expect(page).toHaveURL(/\/home/);
  await page.goto(`/contratos/${contratoId}`);
  await expect(page.getByRole("heading", { name: "Invitaciones" })).toBeVisible();
  await expect(page.getByText(correo)).toBeVisible();
  await expect(page.getByText("Solo un administrador puede invitar personas o revocar invitaciones.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar invitación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Revocar/ })).toHaveCount(0);
});
