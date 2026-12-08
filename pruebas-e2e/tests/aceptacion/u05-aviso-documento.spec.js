// PRUEBA DE ACEPTACIÓN U-05 (prueba de usabilidad con adultos mayores):
// "El PDF del contrato se abre en otra pestaña sin aviso y un participante creyó
// que no había pasado nada". Ahora, al pulsar «Ver», la pantalla avisa que el
// documento se abre en una pestaña nueva (toast visible + región aria-live) y,
// si el navegador bloquea la pestaña, descarga el archivo y lo informa.
const { test, expect } = require("@playwright/test");
const { iniciarSesion, crearContratoConPdf, borrarContrato } = require("../apoyo");

const PDF_DE_PRUEBA = Buffer.from("%PDF-1.4\n% documento de prueba U-05\n");

let tokenAdmin;
let contratoId;

test.beforeEach(async ({ request }, testInfo) => {
  ({ token: tokenAdmin, contratoId } = await crearContratoConPdf(request, {
    titulo: `Contrato U-05 ${testInfo.project.name} ${Date.now()}`,
    nombreArchivo: "contrato-u05.pdf",
    pdf: PDF_DE_PRUEBA,
  }));
});

test.afterEach(async ({ request }) => {
  await borrarContrato(request, tokenAdmin, contratoId);
});

async function abrirDetalle(page) {
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  await page.goto(`/contratos/${contratoId}`);
  await expect(page.getByText("contrato-u05.pdf")).toBeVisible();
}

test("U-05: al pulsar «Ver» se avisa que el documento se abre en una pestaña nueva", async ({ page, context }) => {
  await abrirDetalle(page);

  const [pestana] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("button", { name: "Ver", exact: true }).click(),
  ]);
  expect(pestana).toBeTruthy();

  // Aviso visible (toast de sonner) en la pantalla original y anunciado a
  // lectores de pantalla en la región aria-live
  await expect(page.locator("[data-sonner-toast]").getByText("El documento se abrió en una pestaña nueva")).toBeVisible();
  await expect(page.getByRole("button", { name: "Descargar" })).toBeVisible();
  const region = page.getByTestId("aviso-documento");
  await expect(region).toHaveAttribute("aria-live", "polite");
  await expect(region).toContainText("pestaña nueva");
});

test("U-05: si el navegador bloquea la pestaña nueva, el documento se descarga y se avisa", async ({ page }) => {
  // Simula un bloqueador de ventanas emergentes: window.open no abre nada
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await abrirDetalle(page);

  const [descarga] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Ver", exact: true }).click(),
  ]);
  expect(descarga.suggestedFilename()).toMatch(/\.pdf$/);
  await expect(page.locator("[data-sonner-toast]").getByText("El navegador bloqueó la pestaña nueva")).toBeVisible();
  await expect(page.getByTestId("aviso-documento")).toContainText("se descargó");
});
