import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { RequireAuth, RequireAdmin, RequireAdminOrOwnUser } from "./components/RoleGuard";
import Login from "./pages/auth/Login";

// OBS-02: cada pantalla se descarga solo cuando se visita (code splitting).
// /login queda en el paquete inicial porque es la primera pantalla que ve el
// usuario; el resto se carga bajo demanda con React.lazy.
const Layout = lazy(() => import("./components/Layout"));
const Register = lazy(() => import("./pages/auth/Register"));
const Home = lazy(() => import("./pages/Home"));
const UsuariosList = lazy(() => import("./pages/usuarios/UsuariosList"));
const UsuarioForm = lazy(() => import("./pages/usuarios/UsuarioForm"));
const EmpresaForm = lazy(() => import("./pages/empresas/EmpresaForm"));
const ClientesList = lazy(() => import("./pages/clientes/ClientesList"));
const ClienteForm = lazy(() => import("./pages/clientes/ClienteForm"));
const ContratosList = lazy(() => import("./pages/contratos/ContratosList"));
const ContratoForm = lazy(() => import("./pages/contratos/ContratoForm"));
const ContratoDetalle = lazy(() => import("./pages/contratos/ContratoDetalle"));
const ContratoCompartido = lazy(() => import("./pages/contratos/ContratoCompartido"));
const AuditoriaList = lazy(() => import("./pages/auditoria/AuditoriaList"));

function CargandoPagina() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[40vh] flex items-center justify-center text-gray-600"
    >
      Cargando…
    </div>
  );
}

export default function App() {
  return (
    <>
      <Toaster 
        position="top-center" 
        richColors 
        closeButton 
      />
      <Suspense fallback={<CargandoPagina />}>
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/registro" element={<Register />} />
      <Route path="/contratos/compartido/:token" element={<ContratoCompartido />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Home />} />
        <Route path="/home" element={<Home />} />
        <Route path="/clientes" element={<ClientesList />} />
        <Route path="/clientes/nuevo" element={<ClienteForm />} />
        <Route path="/clientes/:id/editar" element={<ClienteForm />} />
        <Route path="/contratos" element={<ContratosList />} />
        <Route path="/contratos/nuevo" element={<ContratoForm />} />
        <Route path="/contratos/:id/editar" element={<ContratoForm />} />
        <Route path="/contratos/:id" element={<ContratoDetalle />} />
        <Route path="/empresas/:id/editar" element={<RequireAdmin><EmpresaForm /></RequireAdmin>} />
        <Route path="/auditoria" element={<AuditoriaList />} />
        <Route path="/usuarios" element={<UsuariosList />} />
        <Route
          path="/usuarios/:id/editar"
          element={
            <RequireAdminOrOwnUser>
              <UsuarioForm />
            </RequireAdminOrOwnUser>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
      </Suspense>
    </>
  );
}
