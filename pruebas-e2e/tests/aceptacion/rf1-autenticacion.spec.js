// PRUEBAS DE ACEPTACIÓN: cada prueba corresponde a un criterio de aceptación
// escrito en la ERS de Atlas. Formato: Dado / Cuando / Entonces.
const { test, expect } = require("@playwright/test");
const { API_URL, iniciarSesion } = require("../apoyo");

const leerSesion = (page) =>
  page.evaluate(() => ({ token: localStorage.getItem("token"), refreshToken: localStorage.getItem("refreshToken") }));

test("CA-RF1: un login exitoso abre la sesión y muestra el panel", async ({ page }) => {
  // Dado un usuario registrado (admin)
  // Cuando ingresa sus credenciales correctas
  await iniciarSesion(page, "admin", "admin");
  // Entonces entra al panel principal y ve su nombre
  await expect(page).toHaveURL(/\/home/);
  await expect(page.getByText("Bienvenido")).toBeVisible();
});

// OBS-04: antes se omitía en celular y tablet porque «Cerrar sesión» quedaba oculto en
// el menú lateral; ahora esas pantallas lo muestran en la barra superior.
// RF-1.2 (ERS v2.0): «Logout invalida sesión». Antes el botón solo borraba el token
// del navegador y ese token seguía sirviendo 2 horas en la API.
test("CA-RF1: el cierre de sesión invalida el acceso", async ({ page, request }) => {
  // Dado un usuario con sesión iniciada
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  const anterior = await leerSesion(page);
  expect(anterior.token).toBeTruthy();
  expect(anterior.refreshToken).toBeTruthy();
  const conTokenAnterior = { headers: { Authorization: "Bearer " + anterior.token } };
  expect((await request.get(API_URL + "/clientes", conTokenAnterior)).status()).toBe(200);
  // Cuando cierra la sesión
  const cerrarSesion = page.getByRole("button", { name: "Cerrar sesión" });
  // Debe verse sin desplazarse ni abrir menús (OBS-04)
  await expect(cerrarSesion).toBeInViewport();
  await cerrarSesion.click();
  // Entonces vuelve al login y ya no puede entrar a páginas protegidas
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/clientes");
  await expect(page).toHaveURL(/\/login/);
  // Y el token anterior ya no sirve en la API, ni el refresh token para renovarlo
  expect((await request.get(API_URL + "/clientes", conTokenAnterior)).status()).toBe(401);
  const renovar = await request.post(API_URL + "/autenticacion/refresh", {
    data: { refreshToken: anterior.refreshToken },
  });
  expect(renovar.status()).toBe(401);
});

// 3.1.2: token de acceso de corta vigencia que el sitio renueva con el refresh token
test("CA-RF1: si el token de acceso ya no sirve, el sitio renueva la sesión sin pedir la contraseña", async ({ page }) => {
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  // Simula un token de acceso vencido (la API lo rechaza con 401)
  await page.evaluate(() => localStorage.setItem("token", "token.vencido.simulado"));
  await page.goto("/clientes");
  await expect(page).toHaveURL(/\/clientes/);
  await expect(page.getByText("Gestión de Clientes")).toBeVisible();
  await expect.poll(async () => (await leerSesion(page)).token).not.toBe("token.vencido.simulado");
});

test("CA-RF1: si la sesión no se puede renovar, vuelve al login con un mensaje claro", async ({ page }) => {
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  await page.evaluate(() => {
    localStorage.setItem("token", "token.vencido.simulado");
    localStorage.setItem("refreshToken", "refresh-token-revocado");
  });
  await page.goto("/clientes");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByTestId("aviso-sesion")).toContainText("Tu sesión expiró");
});

// OBS-04 (prueba de uso): en celular el menú lateral fijo ocupaba dos tercios de la
// pantalla; el contenido quedaba en una franja de unos 120 px y una de las personas
// no encontró «Cerrar sesión». Ahora el menú se abre con un botón y la barra superior
// muestra «Cerrar sesión»
test.describe("OBS-04 en un celular pequeño (360 x 640)", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("NFR-COMPAT-2: el contenido usa todo el ancho y «Cerrar sesión» está a la vista", async ({ page }) => {
    await iniciarSesion(page, "admin", "admin");
    await expect(page).toHaveURL(/\/home/);
    const anchoContenido = await page.locator("main").evaluate((e) => e.getBoundingClientRect().width);
    expect(anchoContenido).toBeGreaterThanOrEqual(340);
    await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeInViewport();

    // El menú sigue disponible desde el botón de la barra superior
    await page.getByRole("button", { name: "Abrir menú" }).click();
    await page.getByRole("link", { name: "Clientes" }).click();
    await expect(page).toHaveURL(/\/clientes/);
  });
});
