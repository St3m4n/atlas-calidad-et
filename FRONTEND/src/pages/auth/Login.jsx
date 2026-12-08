import { useForm } from "react-hook-form";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import FondoAutenticacion from "../../components/FondoAutenticacion";
import { toast } from "sonner";
import Logo from "../../assets/logo.svg";
import HelpIcon from "@mui/icons-material/Help";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import { lazy, Suspense, useEffect, useState } from "react";
import { CLAVE_AVISO_SESION } from "../../lib/api";

const GuiaInicialDialog = lazy(() => import("../../components/GuiaInicialDialog"));

export default function Login() {
  const { register, handleSubmit } = useForm({
    defaultValues: { nombre_usuario: "", password: "" },
  });
  const { login, loading } = useAuth();
  const [openDialog, setOpenDialog] = useState(false);
  const navigate = useNavigate();
  // RF-1.2: si la sesión expiró o se cerró en otro lado, se explica al llegar al login
  const [avisoSesion] = useState(() => sessionStorage.getItem(CLAVE_AVISO_SESION));
  useEffect(() => {
    if (avisoSesion) sessionStorage.removeItem(CLAVE_AVISO_SESION);
  }, [avisoSesion]);

  const onSubmit = async (values) => {
    try {
      await login(values);
      toast.success("Sesión iniciada");
      navigate("/home", { replace: true });
    } catch (error) {
      // 429: la API frenó el inicio de sesión por demasiados intentos fallidos
      if (error?.response?.status === 429) {
        toast.error(error.response.data?.glosa || "Demasiados intentos. Espera unos minutos");
      } else {
        toast.error("Credenciales inválidas");
      }
    }
  };

  const handleOpenDialog = () => {
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
  };

  return (
    <div className="min-h-screen w-full flex flex-row items-center justify-start relative overflow-hidden p-0">
      <FondoAutenticacion />

      <div className="w-full md:w-6/12 min-h-screen relative z-10 bg-white flex items-center justify-center shadow-lg">
        <div className="p-8 w-full max-w-md">
          <Box
            sx={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              mb: 8,
            }}
          >
            <img src={Logo} alt="Logo" width={200} height={47} />
          </Box>
          <h2 className="font-bold text-4xl text-center mb-6 text-primary">
            Iniciar Sesión
          </h2>
          {avisoSesion && (
            <Alert severity="info" role="status" data-testid="aviso-sesion" sx={{ mb: 3 }}>
              {avisoSesion}
            </Alert>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div>
              <label
                htmlFor="nombre_usuario"
                className="block text-sm font-medium text-gray-700 mb-2"
              >
                Nombre de usuario
              </label>
              <input
                id="nombre_usuario"
                type="text"
                data-testid="input-nombre-usuario"
                {...register("nombre_usuario", { required: true })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent hover:border-secondary transition-colors"
              />
            </div>
            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-gray-700 mb-2"
              >
                Contraseña
              </label>
              <input
                id="password"
                type="password"
                data-testid="input-password"
                {...register("password", { required: true })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent hover:border-secondary transition-colors"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              data-testid="button-login"
              className="w-full text-white mt-4 py-3 text-lg font-semibold bg-primary rounded-lg hover:bg-[#145a5b] hover:shadow-lg hover:-translate-y-0.5 disabled:bg-gray-500 disabled:text-gray-400 disabled:cursor-not-allowed transition-all duration-300"
            >
              {loading ? "Ingresando..." : "Entrar"}
            </button>
            <p className="text-center mt-4 text-gray-600 text-sm">
              ¿No tienes cuenta?{" "}
              <Link
                to="/registro"
                data-testid="link-registro"
                className="text-primary font-semibold no-underline hover:text-secondary hover:underline"
              >
                Regístrate
              </Link>
            </p>
          </form>
        </div>
      </div>

      {/* Botón fijo en la parte inferior izquierda */}
      <button
        onClick={handleOpenDialog}
        className="fixed bottom-6 left-6 z-20 px-4 py-2 bg-primary text-white rounded-lg shadow-lg hover:bg-secondary hover:shadow-xl transition-all duration-300 font-medium"
      >
        <HelpIcon className="mr-2 text-white" /> Guía inicial
      </button>

      {/* Guía inicial: se descarga solo al abrirla (OBS-02, JS sin usar en /login) */}
      {openDialog && (
        <Suspense fallback={null}>
          <GuiaInicialDialog open={openDialog} onClose={handleCloseDialog} />
        </Suspense>
      )}
    </div>
  );
}
