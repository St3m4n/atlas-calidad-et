const yup = require("yup");
const { DIAS_VIGENCIA_POR_DEFECTO, DIAS_VIGENCIA_MAXIMO } = require("../utils/invitaciones");

const PERMISOS = ["ver", "descargar"];

const correo = (requerido) =>
  yup
    .string()
    .trim()
    .required(requerido)
    .email("El correo electrónico no es válido")
    .max(254, "El correo electrónico no puede exceder 254 caracteres");

// Creación de una invitación (solo administrador)
const crearInvitacionSchema = yup.object({
  correo: correo("El correo de la persona invitada es requerido"),
  permiso: yup
    .string()
    .oneOf(PERMISOS, "El permiso debe ser 'ver' o 'descargar'")
    .default("ver"),
  dias_vigencia: yup
    .number()
    .typeError("Los días de vigencia deben ser un número")
    .integer("Los días de vigencia deben ser un número entero")
    .min(1, "La invitación debe durar al menos 1 día")
    .max(DIAS_VIGENCIA_MAXIMO, `La invitación puede durar como máximo ${DIAS_VIGENCIA_MAXIMO} días`)
    .default(DIAS_VIGENCIA_POR_DEFECTO),
});

// Acceso de la persona invitada: el token del enlace y su correo van en el cuerpo
// de una petición POST (no en la URL de la API, que queda en los registros)
const accesoInvitacionSchema = yup.object({
  token: yup.string().required("Falta el código de la invitación"),
  correo: correo("Escribe tu correo electrónico"),
});

const documentoInvitacionSchema = accesoInvitacionSchema.shape({
  modo: yup.string().oneOf(PERMISOS, "El modo debe ser 'ver' o 'descargar'").default("ver"),
});

module.exports = { crearInvitacionSchema, accesoInvitacionSchema, documentoInvitacionSchema };
