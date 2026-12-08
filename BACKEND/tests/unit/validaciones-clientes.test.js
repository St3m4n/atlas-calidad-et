// PRUEBAS UNITARIAS - NFR-USAB-4 (validaciones del cliente en la API)
// Las mismas reglas que el formulario muestra junto a cada campo
// (FRONTEND/src/validations/clients.js): RUT con dígito verificador, teléfono
// chileno, correo y día de pago entre 1 y 31.
const { clienteSchema, rutValido, telefonoValido } = require("../../src/validations/clients");
const { clienteDePrueba } = require("../apoyo");

describe("RUT chileno con dígito verificador (módulo 11)", () => {
  test.each([
    ["11.111.111-1", true],
    ["11111111-1", true],
    ["12.345.678-5", true],
    ["17654321-3", true],
    ["18933456-7", true],
    ["7.654.321-6", true],
    ["10.000.013-K", true],
    ["10000013-k", true],
    ["11.111.111-2", false],
    ["17654321-9", false],
    ["123456785", false],
    ["12.345.678", false],
    ["abc", false],
    ["", false],
    [undefined, false],
  ])("%s -> válido: %s", (rut, esperado) => {
    expect(rutValido(rut)).toBe(esperado);
  });

  test("Un RUT cuyo dígito verificador es 0", () => {
    expect(rutValido("4.000.007-0")).toBe(true);
  });
});

describe("Teléfono chileno de 9 dígitos", () => {
  test.each([
    ["912345678", true],
    ["+56912345678", true],
    ["+56 9 1234 5678", true],
    ["(2) 2345-6789", true],
    ["22345 6789", true],
    ["+56 9 1234 567", false],
    ["12345", false],
    ["91234567a", false],
    ["+1 912345678", false],
  ])("%s -> válido: %s", (telefono, esperado) => {
    expect(telefonoValido(telefono)).toBe(esperado);
  });
});

describe("Esquema completo del cliente", () => {
  const errores = async (datos) => {
    try {
      await clienteSchema.validate(datos, { abortEarly: false });
      return {};
    } catch (err) {
      return Object.fromEntries(err.inner.map((e) => [e.path, e.message]));
    }
  };

  test("Los datos de prueba son válidos", async () => {
    expect(await errores(clienteDePrueba())).toEqual({});
  });

  test("Cada error indica el campo y qué corregir", async () => {
    const resultado = await errores({
      ...clienteDePrueba(),
      rut: "11.111.111-2",
      correo: "no-es-correo",
      telefono: "123",
      telefono_corporativo: "abc",
      telefono_representante: "1",
      dia_pago: "32",
    });
    expect(resultado.rut).toMatch(/dígito verificador/);
    expect(resultado.correo).toMatch(/formato válido/);
    expect(resultado.telefono).toMatch(/^El teléfono debe tener 9 dígitos/);
    expect(resultado.telefono_corporativo).toMatch(/^El teléfono corporativo debe tener 9 dígitos/);
    expect(resultado.telefono_representante).toMatch(/^El teléfono del representante/);
    expect(resultado.dia_pago).toMatch(/entre 1 y 31/);
  });

  test.each([["0"], ["1.5"], ["x"]])("Día de pago %s -> inválido", async (dia) => {
    expect((await errores({ ...clienteDePrueba(), dia_pago: dia })).dia_pago).toBeDefined();
  });

  test("Campos vacíos: solo el mensaje de requerido", async () => {
    const resultado = await errores({ ...clienteDePrueba(), rut: "", telefono: "", dia_pago: "" });
    expect(resultado.rut).toBe("El RUT es requerido");
    expect(resultado.telefono).toBe("El teléfono es requerido");
    expect(resultado.dia_pago).toBe("El día de pago es requerido");
  });
});
