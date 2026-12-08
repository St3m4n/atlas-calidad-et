// Página pública /invitacion/:token (ERS v2.0, sección 2.2). Reemplaza a la
// página del enlace con contraseña (ContratoCompartido). La persona invitada no
// tiene cuenta: escribe el correo al que le llegó la invitación y, si coincide,
// ve los documentos del contrato y, según el permiso, puede descargarlos.
// El código de la invitación y el correo viajan en el cuerpo de un POST, nunca
// en la URL de la API.
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { Alert, Box, Button, Card, CardContent, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import DescriptionIcon from "@mui/icons-material/Description";
import VisibilityIcon from "@mui/icons-material/Visibility";
import DownloadIcon from "@mui/icons-material/Download";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import { useFormik } from "formik";
import { api } from "../../lib/api";
import { abrirPdfEnPestana, descargarArchivo } from "../../lib/pdf";
import { accesoInvitacionSchema } from "../../validations/invitaciones";
import { BOTON_GRANDE, TEXTO_PERMISO, diaLegible, fechaLegible } from "../../lib/invitaciones";

// Cliente sin sesión ni avisos automáticos: esta página muestra sus propios mensajes
const apiPublica = axios.create({ baseURL: api.defaults.baseURL });

const ERROR_GENERAL = "No pudimos abrir la invitación. Inténtalo de nuevo en unos minutos.";

function mensajeDeError(err) {
  return err.response?.data?.glosa || ERROR_GENERAL;
}

function Documento({ documento, permiso, onVer, onDescargar }) {
  const nombre = documento.nombre_archivo || `Documento ${documento.id}`;
  return (
    <Box component="li" sx={{ p: 2, border: "1px solid", borderColor: "grey.300", borderRadius: 1, listStyle: "none" }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
          <DescriptionIcon color="primary" aria-hidden="true" />
          <Typography sx={{ wordBreak: "break-all" }}>{nombre}</Typography>
        </Stack>
        <Button
          variant="outlined"
          startIcon={<VisibilityIcon />}
          onClick={() => onVer(documento)}
          aria-label={`Ver ${nombre}`}
          sx={BOTON_GRANDE}
        >
          Ver
        </Button>
        {permiso === "descargar" && (
          <Button
            variant="contained"
            startIcon={<DownloadIcon />}
            onClick={() => onDescargar(documento)}
            aria-label={`Descargar ${nombre}`}
            sx={BOTON_GRANDE}
          >
            Descargar
          </Button>
        )}
      </Stack>
    </Box>
  );
}

function Contrato({ datos, onVer, onDescargar, error, tituloRef }) {
  const { contrato, permiso, documentos } = datos;
  return (
    <Stack spacing={2}>
      <Typography variant="h5" component="h1" ref={tituloRef} tabIndex={-1}>
        {contrato.titulo}
      </Typography>
      <Typography>Cliente: {contrato.cliente_nombre}</Typography>
      <Typography>
        Vigencia del contrato: del {diaLegible(contrato.fecha_inicio)} al {diaLegible(contrato.fecha_fin)}
      </Typography>
      {contrato.descripcion && <Typography>{contrato.descripcion}</Typography>}
      <Alert severity="info">
        Tu permiso: {TEXTO_PERMISO[permiso]}. La invitación vence el {fechaLegible(datos.vence_en)}.
      </Alert>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography variant="h6" component="h2">
        Documentos ({documentos.length})
      </Typography>
      {documentos.length === 0 ? (
        <Typography>Este contrato todavía no tiene documentos.</Typography>
      ) : (
        <Stack component="ul" spacing={1.5} sx={{ p: 0, m: 0 }} aria-label="Documentos del contrato">
          {documentos.map((d) => (
            <Documento key={d.id} documento={d} permiso={permiso} onVer={onVer} onDescargar={onDescargar} />
          ))}
        </Stack>
      )}
    </Stack>
  );
}

export default function InvitacionAcceso() {
  const { token } = useParams();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const tituloRef = useRef(null);

  // Al abrir los documentos, el foco pasa al título del contrato
  useEffect(() => {
    if (datos) tituloRef.current?.focus();
  }, [datos]);

  const formik = useFormik({
    initialValues: { correo: "" },
    validationSchema: accesoInvitacionSchema,
    onSubmit: async ({ correo }) => {
      setError("");
      try {
        const { data } = await apiPublica.post("/public/invitaciones/acceso", { token, correo: correo.trim() });
        setDatos({ ...data, correo: correo.trim() });
      } catch (err) {
        setError(mensajeDeError(err));
      }
    },
  });

  const pedirDocumento = (documento, modo) =>
    apiPublica.post(
      `/public/invitaciones/documentos/${documento.id}`,
      { token, correo: datos.correo, modo },
      { responseType: "blob" }
    );

  const verDocumento = async (documento) => {
    setError("");
    const abierto = await abrirPdfEnPestana(() => pedirDocumento(documento, "ver"));
    if (!abierto) setError("No se pudo abrir el documento. Inténtalo de nuevo.");
  };

  const descargarDocumento = async (documento) => {
    setError("");
    try {
      const { data } = await pedirDocumento(documento, "descargar");
      descargarArchivo(data, documento.nombre_archivo);
    } catch {
      setError("No se pudo descargar el documento. Inténtalo de nuevo.");
    }
  };

  const errorCorreo = (formik.touched.correo || formik.submitCount > 0) && formik.errors.correo;

  return (
    <Box
      component="main"
      sx={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", bgcolor: "grey.50", p: 2 }}
    >
      <Card sx={{ maxWidth: 720, width: "100%" }}>
        <CardContent sx={{ p: { xs: 2, sm: 4 } }}>
          {datos ? (
            <Contrato
              datos={datos}
              onVer={verDocumento}
              onDescargar={descargarDocumento}
              error={error}
              tituloRef={tituloRef}
            />
          ) : (
            <Stack spacing={3}>
              <Stack direction="row" spacing={1} alignItems="center">
                <MailOutlineIcon color="primary" sx={{ fontSize: 40 }} aria-hidden="true" />
                <Typography variant="h5" component="h1">
                  Documentos compartidos contigo
                </Typography>
              </Stack>
              <Typography>
                Para ver los documentos, escribe el correo electrónico al que te llegó la invitación.
              </Typography>
              {error && (
                <Alert severity="error" role="alert" data-testid="invitacion-error">
                  {error}
                </Alert>
              )}
              <Box component="form" noValidate onSubmit={formik.handleSubmit}>
                <Stack spacing={2}>
                  <TextField
                    label="Tu correo electrónico"
                    name="correo"
                    type="email"
                    autoComplete="email"
                    required
                    fullWidth
                    autoFocus
                    value={formik.values.correo}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    error={Boolean(errorCorreo)}
                    helperText={errorCorreo || "El mismo correo al que llegó la invitación"}
                    slotProps={{ htmlInput: { "data-testid": "input-invitado-correo" } }}
                  />
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={formik.isSubmitting}
                    data-testid="button-invitado-acceder"
                    sx={BOTON_GRANDE}
                  >
                    {formik.isSubmitting ? <CircularProgress size={24} color="inherit" /> : "Ver documentos"}
                  </Button>
                </Stack>
              </Box>
            </Stack>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
