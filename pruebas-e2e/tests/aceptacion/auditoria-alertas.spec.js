// PRUEBA DE ACEPTACIÓN: módulo de auditoría con alertas de seguridad
// (enunciado del ET: "registra acciones de los usuarios y alertas de seguridad").
// Dado un editor que intenta una acción de administrador, cuando el administrador
// abre Auditoría, entonces ve la alerta destacada y puede filtrar solo las alertas.
const { test, expect } = require("@playwright/test");
const { API_URL, iniciarSesion } = require("../apoyo");

test("Auditoría: las alertas de seguridad se ven destacadas y se pueden filtrar", async ({ page, request }) => {
  // Dado: el editor intenta eliminar un usuario (solo un administrador puede) -> 403
  const login = await request.post(`${API_URL}/autenticacion/login`, {
    data: { nombre_usuario: "editor", password: "editor" },
  });
  const { token } = await login.json();
  const intento = await request.delete(`${API_URL}/usuarios/999999`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(intento.status()).toBe(403);

  // Cuando el administrador abre la pantalla de Auditoría
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  await page.goto("/auditoria");

  // Entonces puede filtrar solo las alertas y la del editor aparece con su chip (texto, no solo color)
  await page.getByTestId("filtro-auditoria-alertas").click();
  const fila = page.getByRole("row").filter({ hasText: "ACCESO_DENEGADO: DELETE /usuarios/999999" }).first();
  await expect(fila).toBeVisible();
  await expect(fila.getByTestId("chip-alerta-seguridad")).toHaveText("Alerta de seguridad: Acceso denegado");
  // Con el filtro activo no aparecen registros comunes como el inicio de sesión
  await expect(page.getByRole("row").filter({ hasText: "LOGIN: usuario inició sesión" })).toHaveCount(0);
});
