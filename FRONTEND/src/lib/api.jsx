import axios from "axios";
import { toast } from "sonner";

// NFR-SEG-1: por defecto la API se llama en el mismo origen HTTPS (nginx la
// reenvía desde /api). En desarrollo con "npm run dev" se usa VITE_API_URL del .env
const API_URL = import.meta.env.VITE_API_URL || "/api";

// RF-1.2 / 3.1.2 del ERS v2.0: la sesión usa un token de acceso de 15 minutos y
// un refresh token que lo renueva (cada refresh token sirve una sola vez).
export const CLAVES_SESION = { token: "token", refreshToken: "refreshToken", user: "user" };
// Aviso que la pantalla de login muestra cuando la sesión terminó sola
export const CLAVE_AVISO_SESION = "avisoSesion";
// Evento con el que AuthContext se entera de que la sesión terminó o se renovó
export const EVENTO_SESION = "atlas:sesion";

export const api = axios.create({
  baseURL: API_URL,
});

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

export function guardarSesion({ token, refreshToken }) {
  localStorage.setItem(CLAVES_SESION.token, token);
  if (refreshToken) localStorage.setItem(CLAVES_SESION.refreshToken, refreshToken);
  setAuthToken(token);
}

export function borrarSesion() {
  Object.values(CLAVES_SESION).forEach((clave) => localStorage.removeItem(clave));
  setAuthToken(null);
}

function avisarCambioDeSesion(detalle) {
  window.dispatchEvent(new CustomEvent(EVENTO_SESION, { detail: detalle }));
}

// Rutas de autenticación: un 401 aquí es la respuesta final (credenciales malas,
// refresh token vencido), no un motivo para intentar renovar la sesión
const esRutaDeAutenticacion = (url = "") => url.includes("/autenticacion/");

// Interceptor para agregar el token automáticamente a todas las peticiones (excepto login y registro)
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(CLAVES_SESION.token);
    const url = config.url || "";

    // Rutas públicas que no requieren token
    const isLogin = url.includes("/autenticacion/login");
    // El registro es POST a /empresas cuando no hay token (usuario nuevo)
    const isRegister =
      url.includes("/empresas") &&
      config.method?.toLowerCase() === "post" &&
      !token;
    // Rutas públicas de invitaciones (la persona invitada no tiene sesión)
    const isPublicContract = url.includes("/public/invitaciones");

    // Si no es login, registro ni ruta pública, agregar el token si existe
    if (!isLogin && !isRegister && !isPublicContract && token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Una sola renovación a la vez: si varias peticiones reciben 401 juntas, todas
// esperan el mismo refresh (dos refresh con el mismo token se verían como una
// reutilización y la API cerraría la sesión)
let renovacionEnCurso = null;

async function renovarSesion() {
  const refreshToken = localStorage.getItem(CLAVES_SESION.refreshToken);
  if (!refreshToken) throw new Error("Sin refresh token");
  // axios directo (no "api") para no pasar por estos mismos interceptores
  const { data } = await axios.post(`${API_URL}/autenticacion/refresh`, { refreshToken });
  guardarSesion(data);
  avisarCambioDeSesion({ tipo: "renovada", token: data.token });
  return data.token;
}

function renovarUnaVez() {
  renovacionEnCurso ??= renovarSesion().finally(() => {
    renovacionEnCurso = null;
  });
  return renovacionEnCurso;
}

// La sesión no se pudo renovar: se cierra en el navegador y se vuelve al login
// con un mensaje claro (sin el toast técnico del 401)
function terminarSesionExpirada() {
  const habiaSesion = Boolean(localStorage.getItem(CLAVES_SESION.token));
  borrarSesion();
  if (habiaSesion) {
    sessionStorage.setItem(CLAVE_AVISO_SESION, "Tu sesión expiró o fue cerrada. Inicia sesión nuevamente para continuar.");
  }
  avisarCambioDeSesion({ tipo: "expirada" });
}

function mostrarError(error) {
  // Si hay respuesta del servidor
  if (error.response) {
    const { data } = error.response;

    // Si el error tiene el formato esperado { error, glosa }
    if (data && data.error && data.glosa) {
      // Mostrar toast con título y descripción
      toast.error(data.error, {
        description: data.glosa,
        duration: 5000,
      });
    } else if (data && data.error) {
      // Si solo hay error sin glosa
      toast.error(data.error);
    } else if (data && data.message) {
      // Si hay un mensaje genérico
      toast.error(data.message);
    } else {
      // Mensaje de error genérico
      toast.error(
        `Error: ${error.response.status} - ${
          error.response.statusText || "Error en la petición"
        }`
      );
    }
  } else if (error.request) {
    // Error de red (sin respuesta del servidor)
    toast.error("Error de conexión. Verifica tu conexión a internet.");
  } else {
    // Otro tipo de error
    toast.error(error.message || "Ocurrió un error inesperado");
  }
}

// Interceptor de respuestas: ante un 401 de una ruta protegida intenta renovar la
// sesión UNA vez y repite la petición; si no se puede, cierra la sesión.
// El resto de los errores se muestran con un toast.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const esSesionVencida =
      error.response?.status === 401 && original && !original._reintentado && !esRutaDeAutenticacion(original.url);

    if (esSesionVencida) {
      original._reintentado = true;
      let token;
      try {
        token = await renovarUnaVez();
      } catch {
        terminarSesionExpirada();
        return Promise.reject(error);
      }
      // La petición repetida pasa otra vez por este interceptor: si falla por
      // otro motivo, su error se muestra como cualquier otro
      original.headers.Authorization = `Bearer ${token}`;
      return api(original);
    }

    mostrarError(error);
    // Rechazar la promesa para que el código que llama pueda manejarla si lo necesita
    return Promise.reject(error);
  }
);

// RF-1.2: cierra la sesión también en la API (revoca el token de acceso y el
// refresh token). Aunque la API no responda, la sesión se borra del navegador.
export async function cerrarSesionEnApi() {
  const token = localStorage.getItem(CLAVES_SESION.token);
  const refreshToken = localStorage.getItem(CLAVES_SESION.refreshToken);
  try {
    if (token || refreshToken) {
      await axios.post(
        `${API_URL}/autenticacion/logout`,
        refreshToken ? { refreshToken } : {},
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
      );
    }
  } catch {
    // La sesión del navegador se borra igual; si la API no respondió, el token
    // de acceso vence solo en 15 minutos
  } finally {
    borrarSesion();
  }
}
