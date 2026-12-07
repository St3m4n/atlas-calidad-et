// PRUEBAS DE ACEPTACIÓN - Política de contraseñas (ERS v2.0 sección 2.4, DEF-ET-03)
// y validación directa en el campo (NFR-USAB-4). Formato: Dado / Cuando / Entonces.
const { test, expect } = require("@playwright/test");

test("CA-POL: el registro muestra la regla y rechaza en el campo una contraseña débil", async ({ page }) => {
  // Dado un visitante en el formulario de registro
  await page.goto("/registro");
  const campo = page.getByTestId("input-registro-password");
  // Entonces ve la regla de contraseñas antes de escribir
  await expect(page.getByText("Mínimo 12 caracteres, con mayúscula, minúscula, número y símbolo.")).toBeVisible();

  // Cuando escribe una contraseña de 6 caracteres (antes se aceptaba) y sale del campo
  await campo.fill("admin1");
  await campo.blur();
  // Entonces el error aparece junto al campo, sin enviar el formulario
  await expect(page.getByText("La contraseña debe tener al menos 12 caracteres")).toBeVisible();

  // Cuando escribe una de 12 caracteres sin símbolo
  await campo.fill("ClaveSegura12");
  await campo.blur();
  await expect(page.getByText("La contraseña debe incluir al menos un símbolo")).toBeVisible();

  // Cuando escribe una que cumple la política, el error desaparece
  await campo.fill("ClaveSegura12!");
  await campo.blur();
  await expect(page.getByText(/La contraseña debe/)).toHaveCount(0);
});
