// Funciones de las invitaciones a documentos de un contrato (ERS v2.0, sección 2.2).
// El token del enlace se genera al azar (256 bits) y en la base de datos se guarda
// solo su hash SHA-256: con el contenido de la tabla no se puede armar un enlace.
const crypto = require("node:crypto");

const DIAS_VIGENCIA_POR_DEFECTO = 7;
const DIAS_VIGENCIA_MAXIMO = 30;
const UN_DIA = 24 * 60 * 60 * 1000;
const FORMATO_TOKEN = /^[\w-]{43}$/; // 32 bytes en base64url

function generarToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function tokenConFormatoValido(token) {
  return typeof token === "string" && FORMATO_TOKEN.test(token);
}

// El correo se compara sin mayúsculas ni espacios al inicio o al final
function normalizarCorreo(correo) {
  return String(correo ?? "").trim().toLowerCase();
}

function fechaDeVencimiento(dias = DIAS_VIGENCIA_POR_DEFECTO, ahora = new Date()) {
  return new Date(ahora.getTime() + dias * UN_DIA);
}

// Estado que se muestra de una invitación. La revocación manda sobre el resto.
function estadoInvitacion(invitacion, ahora = new Date()) {
  if (invitacion.revocada_en) return "revocada";
  if (new Date(invitacion.vence_en) <= ahora) return "vencida";
  if (invitacion.aceptada_en) return "aceptada";
  return "pendiente";
}

function enlaceInvitacion(token) {
  const base = (process.env.FRONTEND_URL || "https://localhost:3351").replace(/\/+$/, "");
  return `${base}/invitacion/${token}`;
}

// Solo el inicio del token, para los registros del servidor (nunca el token completo)
function tokenAbreviado(token) {
  return `${String(token).slice(0, 6)}…`;
}

module.exports = {
  DIAS_VIGENCIA_POR_DEFECTO,
  DIAS_VIGENCIA_MAXIMO,
  generarToken,
  hashToken,
  tokenConFormatoValido,
  normalizarCorreo,
  fechaDeVencimiento,
  estadoInvitacion,
  enlaceInvitacion,
  tokenAbreviado,
};
