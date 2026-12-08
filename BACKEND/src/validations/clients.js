const yup = require("yup");

// NFR-USAB-4: reglas alineadas con FRONTEND/src/validations/clients.js, para que
// el formulario muestre junto al campo el mismo error que rechazaría la API.

// RUT chileno: cuerpo de 7 u 8 dígitos (con o sin puntos), guion y dígito
// verificador (0-9 o K) calculado con el módulo 11.
const FORMATO_RUT = /^(\d{1,2}(?:\.?\d{3}){2})-([\dkK])$/;

function digitoVerificador(cuerpo) {
  let suma = 0;
  let factor = 2;
  for (const digito of [...cuerpo].reverse()) {
    suma += Number(digito) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const resto = 11 - (suma % 11);
  if (resto === 11) return "0";
  if (resto === 10) return "K";
  return String(resto);
}

function rutValido(valor) {
  const partes = FORMATO_RUT.exec(String(valor || "").trim());
  if (!partes) return false;
  return digitoVerificador(partes[1].replaceAll(".", "")) === partes[2].toUpperCase();
}

// Teléfono chileno: 9 dígitos, opcionalmente con +56 adelante. Se permiten
// espacios, guiones y paréntesis para escribirlo como uno quiera.
function telefonoValido(valor) {
  return /^(\+?56)?\d{9}$/.test(String(valor || "").replaceAll(/[\s()-]/g, ""));
}

const MENSAJE_TELEFONO = "debe tener 9 dígitos (por ejemplo, 912345678 o +56 9 1234 5678)";

const telefono = (nombre) =>
  yup
    .string()
    .required(`El ${nombre} es requerido`)
    .max(50, `El ${nombre} no puede exceder 50 caracteres`)
    .test("telefono-chileno", `El ${nombre} ${MENSAJE_TELEFONO}`, (valor) => !valor || telefonoValido(valor));

const clienteSchema = yup.object().shape({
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
  es_empresa: yup
    .boolean()
    .default(false),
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
    .test("dia-del-mes", "El día de pago debe ser un número entre 1 y 31", (valor) => {
      if (!valor) return true;
      const dia = Number(valor);
      return Number.isInteger(dia) && dia >= 1 && dia <= 31;
    }),
  moneda: yup
    .string()
    .required("La moneda es requerida")
    .oneOf(["CLP", "USD", "EUR"], "Moneda inválida"),
});

module.exports = {
  clienteSchema,
  rutValido,
  telefonoValido,
};
