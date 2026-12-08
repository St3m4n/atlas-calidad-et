const yup = require("yup");

const loginSchema = yup.object().shape({
  nombre_usuario: yup
    .string()
    .required("El nombre de usuario es requerido")
    .min(3, "El nombre de usuario debe tener al menos 3 caracteres")
    .max(50, "El nombre de usuario no puede exceder 50 caracteres"),
  password: yup
    .string()
    .required("La contraseña es requerida")
    .min(1, "La contraseña es requerida"),
});

// Refresh token opaco: 32 bytes en base64url (43 caracteres)
const refreshSchema = yup.object().shape({
  refreshToken: yup
    .string()
    .required("El refresh token es requerido")
    .max(200, "El refresh token no es válido"),
});

module.exports = {
  loginSchema,
  refreshSchema,
};
