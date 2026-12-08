// Límites de peticiones (hallazgo de CodeQL js/missing-rate-limiting).
// Aquí solo se arman las opciones; el limitador se crea con rateLimit() en
// app.js y en routes/auth.js. Los valores se pueden cambiar con variables de
// entorno, por ejemplo para el perfil "carga" de k6, que simula 200 personas
// desde un mismo equipo.
const { ipKeyGenerator } = require("express-rate-limit");
const { ALERTAS, ipDe, registrarAuditoria } = require("../utils/auditoria");
const { hashToken } = require("../utils/invitaciones");

const UN_MINUTO = 60 * 1000;
const QUINCE_MINUTOS = 15 * 60 * 1000;

function leerEntero(nombre, porDefecto) {
  const valor = Number.parseInt(process.env[nombre], 10);
  return Number.isInteger(valor) && valor > 0 ? valor : porDefecto;
}

// Límite general para toda la API: 1000 peticiones por minuto desde una misma IP
function opcionesLimiteGeneral() {
  return {
    windowMs: UN_MINUTO,
    limit: leerEntero("LIMITE_PETICIONES_POR_MINUTO", 1000),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Demasiadas peticiones",
      glosa: "Se superó el límite de peticiones. Espera un minuto y vuelve a intentarlo",
    },
  };
}

// Inicio de sesión (RF-1.3 del ERS v2.0, DEF-ET-02): bloqueo temporal de 15 minutos
// tras 5 intentos fallidos por IP y nombre de usuario. Antes eran 20, valor tomado de
// OWASP ASVS V2.2.1 (máximo 100 por hora), pero el ERS v2.0 fija 5 intentos.
// Los inicios de sesión correctos no se cuentan.
// Alerta de seguridad BLOQUEO_LOGIN: se registra una vez, en el primer intento
// rechazado de cada bloqueo (los siguientes rechazos no repiten la alerta).
async function responderBloqueoLogin(req, res, next, opciones) {
  const { used, limit } = req.rateLimit || {};
  if (used === limit + 1) {
    const usuario = String(req.body?.nombre_usuario || "");
    await registrarAuditoria(
      usuario,
      `${ALERTAS.BLOQUEO_LOGIN}: ${limit} intentos fallidos; inicio de sesión bloqueado 15 minutos (IP ${ipDe(req)})`
    );
  }
  res.status(opciones.statusCode).json(opciones.message);
}

function opcionesLimiteLogin() {
  return {
    windowMs: QUINCE_MINUTOS,
    limit: leerEntero("LIMITE_LOGIN_FALLIDOS", 5),
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => {
      const usuario = String(req.body?.nombre_usuario || "").toLowerCase();
      return `${ipKeyGenerator(req.ip)}:${usuario}`;
    },
    message: {
      error: "Demasiados intentos",
      glosa: "Demasiados intentos fallidos de inicio de sesión. Espera 15 minutos y vuelve a intentarlo",
    },
    handler: responderBloqueoLogin,
  };
}

// Invitaciones a documentos de un contrato (ERS v2.0, sección 2.2; antes R-08 para el
// enlace con contraseña): 10 intentos fallidos cada 15 minutos por IP e invitación,
// para que no se pueda adivinar el correo de la persona invitada probando muchos.
// El token llega en el cuerpo; la clave usa su hash para no guardarlo en memoria.
function opcionesLimiteInvitacion() {
  return {
    windowMs: QUINCE_MINUTOS,
    limit: leerEntero("LIMITE_INVITACION_FALLIDOS", 10),
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${hashToken(req.body?.token ?? "")}`,
    message: {
      error: "Demasiados intentos",
      glosa: "Demasiados intentos fallidos con esta invitación. Espera 15 minutos y vuelve a intentarlo",
    },
  };
}

// NFR-SEG-1: con Docker la API queda detrás de nginx (proxy inverso con TLS), así
// que todas las peticiones llegan desde la IP del contenedor de nginx. Para que los
// límites por IP sigan contando por cliente, Express debe tomar la IP real de
// X-Forwarded-For confiando solo en esa cantidad de proxies ("trust proxy").
// Por defecto 0 (sin proxy): si la API se publica directamente, un cliente no puede
// cambiar su IP enviando su propia cabecera X-Forwarded-For.
function proxiesDeConfianza() {
  const valor = Number.parseInt(process.env.PROXIES_DE_CONFIANZA, 10);
  return Number.isInteger(valor) && valor >= 0 ? valor : 0;
}

module.exports = {
  opcionesLimiteGeneral,
  opcionesLimiteLogin,
  opcionesLimiteInvitacion,
  proxiesDeConfianza,
};
