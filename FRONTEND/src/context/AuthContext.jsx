import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  setAuthToken,
  guardarSesion,
  cerrarSesionEnApi,
  CLAVES_SESION,
  EVENTO_SESION,
} from "../lib/api";
import { AuthContext } from "./authContextInstance";
import { jwtDecode } from "jwt-decode";

// Datos del usuario a partir del token de acceso (el token trae empresa y rol)
function usuarioDesdeToken(token, nombreUsuario) {
  let decodedToken = null;
  try {
    decodedToken = jwtDecode(token);
  } catch (error) {
    console.error("Error al decodificar JWT:", error);
  }
  return {
    nombre_usuario: nombreUsuario ?? decodedToken?.nombreUsuario,
    ...(decodedToken || {}),
  };
}

export default function AuthProvider({ children }) {
  const [token, setToken] = useState(
    () => localStorage.getItem(CLAVES_SESION.token) || null
  );
  const [user, setUser] = useState(() => {
    const u = localStorage.getItem(CLAVES_SESION.user);
    return u ? JSON.parse(u) : null;
  });
  const [loading, setLoading] = useState(false);

  // Obtener el rol del usuario desde el token decodificado
  const role = useMemo(() => {
    if (user?.rolNombre) {
      return user.rolNombre;
    }
    // Fallback para compatibilidad
    return user?.rolId === 1 ? "administrador" : "editor";
  }, [user]);

  useEffect(() => {
    setAuthToken(token);
  }, [token]);

  const aplicarToken = useCallback((nuevoToken, nombreUsuario) => {
    const userData = usuarioDesdeToken(nuevoToken, nombreUsuario);
    setToken(nuevoToken);
    setUser(userData);
    localStorage.setItem(CLAVES_SESION.user, JSON.stringify(userData));
  }, []);

  // api.jsx avisa cuando renovó el token (refresh) o cuando la sesión terminó
  // (refresh rechazado): así las rutas protegidas vuelven al login
  useEffect(() => {
    const alCambiarSesion = (evento) => {
      if (evento.detail?.tipo === "renovada") {
        aplicarToken(evento.detail.token);
      } else {
        setToken(null);
        setUser(null);
      }
    };
    window.addEventListener(EVENTO_SESION, alCambiarSesion);
    return () => window.removeEventListener(EVENTO_SESION, alCambiarSesion);
  }, [aplicarToken]);

  const login = useCallback(async ({ nombre_usuario, password }) => {
    setLoading(true);
    try {
      const { data } = await api.post("/autenticacion/login", {
        nombre_usuario,
        password,
      });
      guardarSesion(data);
      aplicarToken(data?.token, nombre_usuario);
    } finally {
      setLoading(false);
    }
  }, [aplicarToken]);

  // RF-1.2: el cierre de sesión revoca la sesión en la API, no solo en el navegador
  const logout = useCallback(async () => {
    await cerrarSesionEnApi();
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ token, user, role, loading, login, logout }),
    [token, user, role, loading, login, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
