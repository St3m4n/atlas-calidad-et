// PRUEBAS UNITARIAS - Política de contraseñas (ERS v2.0 sección 2.4, DEF-ET-03)
// Mínimo 12 caracteres con mayúscula, minúscula, número y símbolo.
const { createUserSchema, updateUserSchema } = require("../../src/validations/users");
const { createEmpresaConUsuarioSchema } = require("../../src/validations/empresas");
const { largoMinimo } = require("../../src/validations/contrasena");

const base = { nombre_usuario: "usuario_prueba", correo: "usuario@prueba.cl" };

async function errores(contrasena) {
  try {
    await createUserSchema.validate({ ...base, contrasena_hash: contrasena }, { abortEarly: false });
    return [];
  } catch (e) {
    return e.errors;
  }
}

test("Acepta una contraseña de 12 caracteres con mayúscula, minúscula, número y símbolo", async () => {
  expect(await errores("ClaveSegura1!")).toEqual([]);
  expect(await errores("Abcdefghij1$")).toEqual([]); // exactamente 12 (valor límite)
});

test.each([
  ["Abcdefghi1$", "al menos 12 caracteres"], // 11 caracteres (valor límite inferior)
  ["clavesegura1!", "mayúscula"],
  ["CLAVESEGURA1!", "minúscula"],
  ["ClaveSegura!!", "número"],
  ["ClaveSegura12", "símbolo"],
  ["admin1", "al menos 12 caracteres"], // antes se aceptaba (mínimo 6)
])("Rechaza %s porque le falta: %s", async (contrasena, motivo) => {
  const lista = await errores(contrasena);
  expect(lista.join(" | ")).toContain(motivo);
});

test("La misma política se aplica al cambiar la contraseña", async () => {
  await expect(updateUserSchema.validate({ contrasena_hash: "corta" })).rejects.toThrow("12 caracteres");
  await expect(updateUserSchema.validate({ contrasena_hash: "OtraClave456#" })).resolves.toBeDefined();
});

test("La misma política se aplica en el registro con creación de empresa (RF-2.1)", async () => {
  const datos = {
    usuario: { nombre_usuario: "nuevo_admin", contrasena_hash: "secreto", correo: "nuevo@prueba.cl" },
    empresa: { nombre: "Empresa de prueba", direccion: "Calle 123", telefono: "+56912345678", correo: "empresa@prueba.cl" },
  };
  await expect(createEmpresaConUsuarioSchema.validate(datos)).rejects.toThrow("12 caracteres");
});

test("El mínimo es configurable pero nunca menor a 12", () => {
  const original = process.env.CONTRASENA_LARGO_MINIMO;
  process.env.CONTRASENA_LARGO_MINIMO = "16";
  expect(largoMinimo()).toBe(16);
  process.env.CONTRASENA_LARGO_MINIMO = "8";
  expect(largoMinimo()).toBe(12);
  if (original === undefined) delete process.env.CONTRASENA_LARGO_MINIMO;
  else process.env.CONTRASENA_LARGO_MINIMO = original;
});
