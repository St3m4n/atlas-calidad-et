// PRUEBAS DE ACEPTACIÓN: formulario y eliminación de clientes
// - NFR-USAB-4 y OBS-03/U-05 (prueba con adultos mayores, Entrega 3): los errores
//   del formulario aparecían arriba, en letra pequeña y sin decir qué campo
//   corregir. Ahora cada error aparece junto a su campo, en 16 px, y al enviar el
//   cursor queda en el primer campo con error.
// - RF-4: la eliminación (lógica) pide confirmación antes de proceder.
const { test, expect } = require("@playwright/test");
const { API_URL, iniciarSesion } = require("../apoyo");

test("NFR-USAB-4: el error de RUT y de correo aparece junto a su campo", async ({ page }) => {
  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  await page.goto("/clientes/nuevo");

  const rut = page.getByTestId("input-cliente-rut");
  await rut.fill("12.345.678-9"); // dígito verificador incorrecto (el correcto es 5)
  await rut.blur();
  const errorRut = page.locator("#campo-cliente-rut-helper-text");
  await expect(errorRut).toHaveText(/El RUT no es válido: revisa los números y el dígito verificador/);
  await expect(rut).toHaveAttribute("aria-invalid", "true");
  await expect(rut).toHaveAttribute("aria-describedby", /campo-cliente-rut-helper-text/);

  const correo = page.getByTestId("input-cliente-correo");
  await correo.fill("correo-sin-arroba");
  await correo.blur();
  const errorCorreo = page.locator("#campo-cliente-correo-helper-text");
  await expect(errorCorreo).toHaveText("El correo debe tener un formato válido");
  await expect(correo).toHaveAttribute("aria-invalid", "true");

  // Letra legible: el mensaje mide al menos 16 px
  const tamano = await errorRut.evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize));
  expect(tamano).toBeGreaterThanOrEqual(16);

  // El mensaje está bajo su campo (no arriba del formulario)
  const cajaCampo = await rut.boundingBox();
  const cajaError = await errorRut.boundingBox();
  expect(cajaError.y).toBeGreaterThan(cajaCampo.y);
  expect(Math.abs(cajaError.x - cajaCampo.x)).toBeLessThan(40);

  // Al enviar: resumen junto al botón y el cursor en el primer campo con error
  await page.getByTestId("button-cliente-guardar").click();
  await expect(rut).toBeFocused();
  await expect(page.getByTestId("resumen-errores-cliente")).toContainText("por corregir");
  if (process.env.EVIDENCIA_PNG) {
    await rut.scrollIntoViewIfNeeded();
    await page.screenshot({ path: process.env.EVIDENCIA_PNG, fullPage: false });
  }

  // Al corregir el RUT el error desaparece y se ordena con puntos y guion
  await rut.fill("12345678-5");
  await rut.blur();
  await expect(rut).toHaveValue("12.345.678-5");
  await expect(rut).not.toHaveAttribute("aria-invalid", "true");
});

test("RF-4: eliminar un cliente pide confirmación y luego lo quita del listado", async ({ page, request }) => {
  const login = await request.post(`${API_URL}/autenticacion/login`, {
    data: { nombre_usuario: "admin", password: "admin" },
  });
  const token = (await login.json()).token;
  const id = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const nombre = `Cliente E2E RF4 ${id}`;
  const creado = await request.post(`${API_URL}/clientes`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      nombre,
      correo: `e2e${id}@prueba.cl`,
      telefono: "912345678",
      rut: "12.345.678-5",
      nombre_fantasia: "E2E SpA",
      giro_actividad_economica: "Servicios",
      nombre_representante: "Ana Pérez",
      cargo_representante: "Gerente",
      correo_representante: `rep${id}@prueba.cl`,
      telefono_representante: "912345678",
      relacion_representante: "Representante legal",
      direccion_calle: "Av. Siempre Viva",
      direccion_numero: "742",
      direccion_ciudad: "Santiago",
      direccion_region: "Metropolitana",
      sitio_web: "https://www.prueba.cl",
      telefono_corporativo: "223456789",
      nombre_banco: "Banco Estado",
      numero_cuenta: "123456",
      titular_cuenta: "E2E SpA",
      metodo_pago: "transferencia",
      dia_pago: "5",
      moneda: "CLP",
    },
  });
  expect(creado.status()).toBe(201);
  const clienteId = (await creado.json()).id;

  await iniciarSesion(page, "admin", "admin");
  await expect(page).toHaveURL(/\/home/);
  await page.goto("/clientes");
  const eliminar = page.getByTestId(`button-cliente-eliminar-${clienteId}`);
  await eliminar.click();

  // Se pide confirmación, con un texto claro; el foco queda en «Cancelar»
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole("heading")).toHaveText(`¿Eliminar al cliente ${nombre}?`);
  await expect(dialogo).toContainText("dejarán de mostrarse");
  await expect(page.getByTestId("button-cliente-eliminar-cancelar")).toBeFocused();

  // Cancelar no elimina
  await page.getByTestId("button-cliente-eliminar-cancelar").click();
  await expect(dialogo).toBeHidden();
  await expect(eliminar).toBeVisible();

  // Confirmar elimina (eliminación lógica): desaparece del listado y de la API
  await eliminar.click();
  await page.getByTestId("button-cliente-eliminar-confirmar").click();
  await expect(eliminar).toHaveCount(0);
  const detalle = await request.get(`${API_URL}/clientes/${clienteId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(detalle.status()).toBe(404);
});
