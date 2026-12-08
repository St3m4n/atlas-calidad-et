const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const sesiones = require("../utils/sesiones");
const { ALERTAS, ipDe, registrarAuditoria } = require("../utils/auditoria");
const { responderError } = require("./errores");

/**
 * Control de acceso central del backend (NFR-SEG-4, NFR-SEG-9, RB-2, RB-4 y RB-5).
 * Es el único lugar que firma y verifica los tokens de acceso (R-06).
 *
 * firmarToken: crea el token de acceso (JWT HS256 de 15 minutos, con jti y el
 *   id de la sesión "sid"). Se renueva con el refresh token (POST /autenticacion/refresh).
 * getUserFromAuthHeader: lee y verifica la firma del token "Bearer" del encabezado
 *   Authorization. Devuelve los datos del token o null. No consulta la base de datos.
 *
 * requireAuth: exige un token válido, con empresa asociada y cuya sesión siga
 *   abierta en la tabla "sesiones" (RF-1.2: tras el logout el token deja de servir).
 * requireAdmin: además exige el rol "administrador" (403 si no lo tiene).
 * Ambos dejan la sesión en req.authUser. Son asíncronos (consultan la sesión) y
 * se usan igual que antes: router.get("/", requireAuth, ...).
 * Las respuestas 403 a usuarios con sesión quedan en la auditoría como ACCESO_DENEGADO.
 */

// R-01: la clave de los tokens viene SIEMPRE de la variable JWT_SECRET. Si falta,
// es corta o es un valor de ejemplo conocido, la API no inicia. Antes se usaba
// «inseguro» y cualquiera podía fabricar un token de administrador.
const LARGO_MINIMO_CLAVE = 32;
const CLAVES_CONOCIDAS = [
  "inseguro",
  "escribe-aqui-una-clave-larga-y-aleatoria",
  "your-secret-key-change-in-production",
];
// RF-1.2 / 3.1.2: token de acceso de corta vigencia. Si se filtra, sirve como
// máximo 15 minutos; la sesión continúa con el refresh token (ver utils/sesiones.js).
const DURACION_ACCESO_SEGUNDOS = 15 * 60;

function leerClaveJwt() {
  const clave = process.env.JWT_SECRET;
  if (!clave || clave.length < LARGO_MINIMO_CLAVE || CLAVES_CONOCIDAS.includes(clave)) {
    throw new Error(
      `Falta JWT_SECRET o no es segura: define en el archivo .env una clave aleatoria de al menos ${LARGO_MINIMO_CLAVE} caracteres (ver .env.example)`
    );
  }
  return clave;
}

const JWT_SECRET = leerClaveJwt();

function firmarToken(datos) {
  return jwt.sign(datos, JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: DURACION_ACCESO_SEGUNDOS,
    jwtid: crypto.randomUUID(),
  });
}

function leerBearer(req) {
  const auth = req.headers.authorization || "";
  return auth.startsWith("Bearer ") ? auth.substring(7) : null;
}

function getUserFromAuthHeader(req, { ignorarVencimiento = false } = {}) {
  const token = leerBearer(req);
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"], ignoreExpiration: ignorarVencimiento });
  } catch {
    return null;
  }
}

function noAutorizado(res, glosa = "Token inválido o sin empresa asociada") {
  return res.status(401).json({ error: "No autorizado", glosa });
}

// Verifica firma, vencimiento, empresa y que la sesión siga abierta.
// Devuelve los datos del token, o null después de responder 401.
async function sesionValida(req, res) {
  const authUser = getUserFromAuthHeader(req);
  if (!authUser?.empresaId || !authUser.sid) {
    noAutorizado(res);
    return null;
  }
  if (!(await sesiones.sesionVigente(authUser.sid))) {
    noAutorizado(res, "La sesión fue cerrada o expiró. Inicia sesión nuevamente");
    return null;
  }
  return authUser;
}

function descripcionAcceso(req, authUser) {
  const ruta = (req.originalUrl || req.url || "").split("?")[0];
  return `${req.method} ${ruta} (rol ${authUser.rolNombre || "sin rol"}, IP ${ipDe(req)})`;
}

// Las rutas que revisan el rol por su cuenta (por ejemplo, un editor que intenta
// editar a otro usuario) responden 403 directamente: se registran al terminar la respuesta
function auditarDenegaciones(req, res, authUser) {
  res.once("finish", () => {
    if (res.statusCode === 403) {
      // La respuesta ya se envió; registrarAuditoria nunca rechaza (registra sus errores)
      void registrarAuditoria(
        authUser.nombreUsuario,
        `${ALERTAS.ACCESO_DENEGADO}: ${descripcionAcceso(req, authUser)} respondió 403`
      );
    }
  });
}

async function requireAuth(req, res, next) {
  try {
    const authUser = await sesionValida(req, res);
    if (!authUser) return undefined;
    req.authUser = authUser;
    auditarDenegaciones(req, res, authUser);
    return next();
  } catch (err) {
    return responderError(res, err, "Error al verificar la sesión");
  }
}

async function requireAdmin(req, res, next) {
  try {
    const authUser = await sesionValida(req, res);
    if (!authUser) return undefined;
    if (authUser.rolNombre !== "administrador") {
      await registrarAuditoria(
        authUser.nombreUsuario,
        `${ALERTAS.ACCESO_DENEGADO}: ${descripcionAcceso(req, authUser)} requiere rol administrador`
      );
      return res.status(403).json({
        error: "Acción no permitida",
        glosa: "Solo un administrador puede realizar esta acción",
      });
    }
    req.authUser = authUser;
    auditarDenegaciones(req, res, authUser);
    return next();
  } catch (err) {
    return responderError(res, err, "Error al verificar la sesión");
  }
}

module.exports = {
  DURACION_ACCESO_SEGUNDOS,
  firmarToken,
  getUserFromAuthHeader,
  requireAuth,
  requireAdmin,
};
