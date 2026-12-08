import * as yup from "yup";

// Mismas reglas que la API (BACKEND/src/validations/invitaciones.js), para
// mostrar el error junto al campo apenas se escribe (NFR-USAB-4)
const correo = yup
  .string()
  .trim()
  .required("Escribe un correo electrónico")
  .email("Revisa el correo: debe tener la forma nombre@dominio.cl")
  .max(254, "El correo es demasiado largo");

export const invitacionSchema = yup.object({
  correo,
  permiso: yup.string().oneOf(["ver", "descargar"], "Elige un permiso").required("Elige un permiso"),
  dias_vigencia: yup
    .number()
    .typeError("Escribe un número de días")
    .required("Escribe un número de días")
    .integer("Escribe un número entero de días")
    .min(1, "Debe durar al menos 1 día")
    .max(30, "Puede durar como máximo 30 días"),
});

export const accesoInvitacionSchema = yup.object({ correo });
