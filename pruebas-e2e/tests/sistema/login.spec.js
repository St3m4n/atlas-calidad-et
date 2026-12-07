// PRUEBAS DE SISTEMA (caja negra): Atlas completo funcionando,
// frontend + backend + base de datos, usado como lo haría una persona.
const { test, expect } = require("@playwright/test");
const { iniciarSesion } = require("../apoyo");

test("La página de inicio de sesión carga correctamente", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Iniciar Sesión" })).toBeVisible();
});

test("Credenciales incorrectas muestran un mensaje y no dan acceso", async ({ page }) => {
  // Se usa un usuario que no existe y distinto en cada ejecución: la API bloquea
  // tras 5 intentos fallidos cada 15 minutos por usuario (RF-1.3), y las 6
  // configuraciones de navegador fallaban con el mismo nombre en una misma corrida
  const usuario = `inexistente-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await iniciarSesion(page, usuario, "clave-equivocada");
  await expect(page.getByText("Credenciales inválidas").first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("Una ruta protegida sin sesión redirige al login", async ({ page }) => {
  await page.goto("/clientes");
  await expect(page).toHaveURL(/\/login/);
});
