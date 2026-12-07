import * as yup from "yup";

// Política de contraseñas del ERS v2.0 (sección 2.4, DEF-ET-03), igual a la del
// backend: mínimo 12 caracteres con mayúscula, minúscula, número y símbolo.
// Se valida en el campo para mostrar el error antes de enviar (NFR-USAB-4).
export const REGLA_CONTRASENA =
  "Mínimo 12 caracteres, con mayúscula, minúscula, número y símbolo.";

export const contrasenaSegura = () =>
  yup
    .string()
    .required("La contraseña es requerida")
    .min(12, "La contraseña debe tener al menos 12 caracteres")
    .max(128, "La contraseña no puede exceder 128 caracteres")
    .matches(/[A-Z]/, "La contraseña debe incluir al menos una mayúscula")
    .matches(/[a-z]/, "La contraseña debe incluir al menos una minúscula")
    .matches(/\d/, "La contraseña debe incluir al menos un número")
    .matches(/[^A-Za-z0-9]/, "La contraseña debe incluir al menos un símbolo");

// Devuelve el primer error de la contraseña o null si cumple la política
export function errorContrasena(valor) {
  try {
    contrasenaSegura().validateSync(valor);
    return null;
  } catch (e) {
    return e.message;
  }
}
