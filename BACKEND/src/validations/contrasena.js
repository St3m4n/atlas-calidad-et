const yup = require("yup");

// Política de contraseñas del ERS v2.0 (sección 2.4, DEF-ET-03): mínimo
// configurable, por defecto 12 caracteres, con mayúsculas, minúsculas,
// número y símbolo. Antes se aceptaban contraseñas de 6 caracteres.
// Se aplica al crear usuarios y al cambiar contraseñas, no al iniciar sesión.
function largoMinimo() {
  const valor = Number.parseInt(process.env.CONTRASENA_LARGO_MINIMO, 10);
  return Number.isInteger(valor) && valor >= 12 ? valor : 12;
}

function contrasenaSegura() {
  const minimo = largoMinimo();
  return yup
    .string()
    .min(minimo, `La contraseña debe tener al menos ${minimo} caracteres`)
    .max(128, "La contraseña no puede exceder 128 caracteres")
    .matches(/[A-Z]/, "La contraseña debe incluir al menos una mayúscula")
    .matches(/[a-z]/, "La contraseña debe incluir al menos una minúscula")
    .matches(/\d/, "La contraseña debe incluir al menos un número")
    .matches(/[^A-Za-z0-9]/, "La contraseña debe incluir al menos un símbolo");
}

module.exports = { contrasenaSegura, largoMinimo };
