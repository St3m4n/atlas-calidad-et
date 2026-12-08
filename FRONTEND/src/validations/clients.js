import * as yup from "yup";
import { calculateRutVerifier } from "@fdograph/rut-utilities";

// NFR-USAB-4: reglas alineadas con BACKEND/src/validations/clients.js. El
// formulario muestra cada mensaje junto a su campo y dice qué corregir.

// RUT chileno: cuerpo de 7 u 8 dígitos (con o sin puntos), guion y dígito
// verificador (0-9 o K). El dígito se calcula con @fdograph/rut-utilities.
export function rutValido(valor) {
  const partes = /^(\d{1,2}(?:\.?\d{3}){2})-([\dkK])$/.exec(String(valor ?? "").trim());
  return Boolean(partes) && calculateRutVerifier(partes[1].replaceAll(".", "")).toUpperCase() === partes[2].toUpperCase();
}

// Teléfono chileno: 9 dígitos, opcionalmente con +56 adelante. Se permiten
// espacios, guiones y paréntesis.
export function telefonoValido(valor) {
  return /^(\+?56)?\d{9}$/.test(String(valor || "").replaceAll(/[\s()-]/g, ""));
}

// Mismos mensajes que la API para los tres teléfonos del cliente
function telefono(nombre) {
  const formato = `El ${nombre} debe tener 9 dígitos (por ejemplo, 912345678 o +56 9 1234 5678)`;
  return yup
    .string()
    .required(`El ${nombre} es requerido`)
    .test("telefono-chileno", formato, (valor) => !valor || telefonoValido(valor))
    .max(50, `El ${nombre} no puede exceder 50 caracteres`);
}

export const clienteSchema = yup.object().shape({
  nombre: yup
    .string()
    .required("El nombre es requerido")
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(255, "El nombre no puede exceder 255 caracteres"),
  correo: yup
    .string()
    .required("El correo es requerido")
    .email("El correo debe tener un formato válido")
    .max(255, "El correo no puede exceder 255 caracteres"),
  telefono: telefono("teléfono"),
  es_empresa: yup.boolean().default(false),
  rut: yup
    .string()
    .required("El RUT es requerido")
    .max(20, "El RUT no puede exceder 20 caracteres")
    .test(
      "rut-chileno",
      "El RUT no es válido: revisa los números y el dígito verificador (por ejemplo, 12.345.678-5)",
      (valor) => !valor || rutValido(valor)
    ),
  nombre_fantasia: yup
    .string()
    .required("El nombre de fantasía es requerido")
    .max(255, "El nombre de fantasía no puede exceder 255 caracteres"),
  giro_actividad_economica: yup
    .string()
    .required("El giro o actividad económica es requerido")
    .max(255, "El giro no puede exceder 255 caracteres"),
  nombre_representante: yup
    .string()
    .required("El nombre del representante es requerido")
    .max(255, "El nombre del representante no puede exceder 255 caracteres"),
  cargo_representante: yup
    .string()
    .required("El cargo del representante es requerido")
    .max(100, "El cargo no puede exceder 100 caracteres"),
  correo_representante: yup
    .string()
    .required("El correo del representante es requerido")
    .email("El correo del representante debe tener un formato válido")
    .max(255, "El correo no puede exceder 255 caracteres"),
  telefono_representante: telefono("teléfono del representante"),
  relacion_representante: yup
    .string()
    .required("La relación del representante es requerida")
    .max(100, "La relación no puede exceder 100 caracteres"),
  direccion_calle: yup
    .string()
    .required("La calle es requerida")
    .max(255, "La calle no puede exceder 255 caracteres"),
  direccion_numero: yup
    .string()
    .required("El número es requerido")
    .max(20, "El número no puede exceder 20 caracteres"),
  direccion_ciudad: yup
    .string()
    .required("La ciudad es requerida")
    .max(100, "La ciudad no puede exceder 100 caracteres"),
  direccion_region: yup
    .string()
    .required("La región es requerida")
    .max(100, "La región no puede exceder 100 caracteres"),
  sitio_web: yup
    .string()
    .required("El sitio web es requerido")
    .url("El sitio web debe ser una URL válida")
    .max(255, "El sitio web no puede exceder 255 caracteres"),
  telefono_corporativo: telefono("teléfono corporativo"),
  nombre_banco: yup
    .string()
    .required("El nombre del banco es requerido")
    .max(100, "El nombre del banco no puede exceder 100 caracteres"),
  numero_cuenta: yup
    .string()
    .required("El número de cuenta es requerido")
    .max(50, "El número de cuenta no puede exceder 50 caracteres"),
  titular_cuenta: yup
    .string()
    .required("El titular de la cuenta es requerido")
    .max(255, "El titular no puede exceder 255 caracteres"),
  metodo_pago: yup
    .string()
    .required("El método de pago es requerido")
    .oneOf(["transferencia", "cheque", "efectivo", "tarjeta", "otro"], "Método de pago inválido"),
  dia_pago: yup
    .string()
    .required("El día de pago es requerido")
    .max(10, "El día de pago no puede exceder 10 caracteres")
    .test("dia-del-mes", "El día de pago debe ser un número entre 1 y 31", (valor) =>
      !valor || (/^\d{1,2}$/.test(valor.trim()) && Number(valor) >= 1 && Number(valor) <= 31)
    ),
  moneda: yup
    .string()
    .required("La moneda es requerida")
    .oneOf(["CLP", "USD", "EUR"], "Moneda inválida"),
});
