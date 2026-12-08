// Envío de correos de Atlas (ERS v2.0, sección 2.5: "Integración de correo
// electrónico para verificación y notificaciones").
// Se configura con las variables SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER,
// SMTP_PASS y SMTP_FROM (ver .env.example). Si no hay SMTP_HOST (por ejemplo, en
// el Docker local) no se envía nada: se deja constancia en el registro del
// servidor, sin el enlace completo, y la API entrega el enlace al administrador
// para que lo copie y lo haga llegar por otro medio.
const nodemailer = require("nodemailer");
const { tokenAbreviado } = require("./invitaciones");

const TEXTO_PERMISO = {
  ver: "ver los documentos",
  descargar: "ver y descargar los documentos",
};

function crearTransporte() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  const usuario = process.env.SMTP_USER;
  return nodemailer.createTransport({
    host,
    port: Number.parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth: usuario ? { user: usuario, pass: process.env.SMTP_PASS } : undefined,
  });
}

function textoInvitacion({ enlace, tituloContrato, permiso, venceEn, invitadoPor }) {
  const fecha = new Date(venceEn).toLocaleDateString("es-CL", { timeZone: "America/Santiago" });
  return [
    "Hola:",
    "",
    `${invitadoPor} te invitó a ${TEXTO_PERMISO[permiso] || TEXTO_PERMISO.ver} del contrato "${tituloContrato}" en Atlas.`,
    "",
    "Para entrar, abre este enlace y escribe tu correo electrónico:",
    enlace,
    "",
    `El enlace vence el ${fecha}. Si no esperabas este mensaje, puedes ignorarlo.`,
  ].join("\n");
}

// Envía la invitación. Nunca lanza error: devuelve { enviado, motivo } para que
// la creación de la invitación no falle si el servidor de correo no responde.
async function enviarInvitacion({ para, token, enlace, tituloContrato, permiso, venceEn, invitadoPor }) {
  const transporte = crearTransporte();
  if (!transporte) {
    console.info(
      `[correo] SMTP no configurado: invitación para ${para} (token ${tokenAbreviado(token)}) no enviada; el administrador debe copiar el enlace`
    );
    return { enviado: false, motivo: "sin_smtp" };
  }
  try {
    await transporte.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: para,
      subject: `Invitación para ver documentos del contrato "${tituloContrato}"`,
      text: textoInvitacion({ enlace, tituloContrato, permiso, venceEn, invitadoPor }),
    });
    return { enviado: true };
  } catch (err) {
    console.error(`[correo] No se pudo enviar la invitación a ${para}: ${err.message}`);
    return { enviado: false, motivo: "error_envio" };
  }
}

module.exports = { enviarInvitacion, textoInvitacion };
