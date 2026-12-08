// Sección "Invitaciones" del detalle del contrato (ERS v2.0, sección 2.2).
// El administrador invita por correo a una persona para ver (o ver y descargar)
// los documentos del contrato, ve el estado de cada invitación y puede revocarla.
// El editor solo ve la lista (RB-4).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { useFormik } from "formik";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { invitacionSchema } from "../../validations/invitaciones";
import { BOTON_GRANDE, ESTADO_INVITACION, TEXTO_PERMISO, fechaLegible } from "../../lib/invitaciones";

const ACTIVAS = new Set(["pendiente", "aceptada"]);

function EnlaceGenerado({ resultado, onCopiar, cajaRef }) {
  return (
    <Alert
      severity="success"
      ref={cajaRef}
      tabIndex={-1}
      data-testid="invitacion-enlace-generado"
      sx={{ "& .MuiAlert-message": { width: "100%" } }}
    >
      <Stack spacing={1.5}>
        <Typography fontWeight={600}>
          {resultado.correo_enviado
            ? `Enviamos la invitación a ${resultado.invitacion.correo}.`
            : `Invitación creada para ${resultado.invitacion.correo}. Copia el enlace y envíaselo: no se volverá a mostrar.`}
        </Typography>
        <TextField
          label="Enlace de la invitación"
          value={resultado.enlace}
          fullWidth
          slotProps={{ input: { readOnly: true }, htmlInput: { "data-testid": "input-invitacion-enlace" } }}
        />
        <Box>
          <Button variant="contained" startIcon={<ContentCopyIcon />} onClick={onCopiar} sx={BOTON_GRANDE}>
            Copiar enlace
          </Button>
        </Box>
      </Stack>
    </Alert>
  );
}

function FilaInvitacion({ invitacion, puedeRevocar, onRevocar }) {
  const estado = ESTADO_INVITACION[invitacion.estado] || ESTADO_INVITACION.pendiente;
  return (
    <Box
      component="li"
      data-testid={`invitacion-${invitacion.id}`}
      sx={{ p: 2, border: "1px solid", borderColor: "grey.300", borderRadius: 1, listStyle: "none" }}
    >
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography fontWeight={600} sx={{ wordBreak: "break-all" }}>
            {invitacion.correo}
          </Typography>
          <Typography variant="body2">
            {TEXTO_PERMISO[invitacion.permiso]} · Vence el {fechaLegible(invitacion.vence_en)} · Accesos:{" "}
            {invitacion.accesos}
          </Typography>
        </Box>
        <Chip label={`Estado: ${estado.texto}`} color={estado.color} />
        {puedeRevocar && ACTIVAS.has(invitacion.estado) && (
          <Button
            variant="outlined"
            color="error"
            onClick={() => onRevocar(invitacion)}
            aria-label={`Revocar la invitación de ${invitacion.correo}`}
            sx={BOTON_GRANDE}
          >
            Revocar
          </Button>
        )}
      </Stack>
    </Box>
  );
}

export default function InvitacionesContrato({ contratoId, esAdministrador }) {
  const [invitaciones, setInvitaciones] = useState([]);
  const [resultado, setResultado] = useState(null);
  const [porRevocar, setPorRevocar] = useState(null);
  const [revocando, setRevocando] = useState(false);
  const cajaEnlace = useRef(null);

  const cargar = useCallback(async () => {
    const { data } = await api.get(`/contratos/${contratoId}/invitaciones`);
    setInvitaciones(data || []);
  }, [contratoId]);

  useEffect(() => {
    cargar().catch(() => setInvitaciones([]));
  }, [cargar]);

  // Al crear una invitación, el foco pasa al enlace para que el lector de pantalla lo anuncie
  useEffect(() => {
    if (resultado) cajaEnlace.current?.focus();
  }, [resultado]);

  const formik = useFormik({
    initialValues: { correo: "", permiso: "ver", dias_vigencia: 7 },
    validationSchema: invitacionSchema,
    onSubmit: async (valores, { resetForm }) => {
      try {
        const { data } = await api.post(`/contratos/${contratoId}/invitaciones`, {
          ...valores,
          dias_vigencia: Number(valores.dias_vigencia),
        });
        setResultado(data);
        resetForm();
        await cargar();
      } catch {
        // El mensaje de error ya lo muestra el interceptor de la API
      }
    },
  });

  const copiarEnlace = async () => {
    try {
      await navigator.clipboard.writeText(resultado.enlace);
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar. Selecciona el enlace y cópialo a mano");
    }
  };

  const confirmarRevocar = async () => {
    setRevocando(true);
    try {
      await api.delete(`/contratos/${contratoId}/invitaciones/${porRevocar.id}`);
      toast.success("Invitación revocada");
      setPorRevocar(null);
      await cargar();
    } catch {
      // El mensaje de error ya lo muestra el interceptor de la API
    } finally {
      setRevocando(false);
    }
  };

  const errorDe = (campo) => (formik.touched[campo] || formik.submitCount > 0) && formik.errors[campo];

  return (
    <Card component="section" aria-labelledby="titulo-invitaciones">
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} alignItems="center">
            <MailOutlineIcon color="primary" aria-hidden="true" />
            <Typography variant="h6" component="h2" id="titulo-invitaciones">
              Invitaciones
            </Typography>
          </Stack>
          <Typography>
            Invita a una persona por su correo para que vea los documentos de este contrato sin crear una cuenta. La
            invitación vence sola y puedes revocarla cuando quieras.
          </Typography>
          <Divider />

          {esAdministrador ? (
            <Box component="form" noValidate onSubmit={formik.handleSubmit} aria-label="Nueva invitación">
              <Stack spacing={2}>
                <TextField
                  label="Correo de la persona invitada"
                  name="correo"
                  type="email"
                  autoComplete="off"
                  required
                  fullWidth
                  value={formik.values.correo}
                  onChange={formik.handleChange}
                  onBlur={formik.handleBlur}
                  error={Boolean(errorDe("correo"))}
                  helperText={errorDe("correo") || "Le llegará un enlace a este correo"}
                  slotProps={{ htmlInput: { "data-testid": "input-invitacion-correo" } }}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField
                    select
                    label="Permiso"
                    name="permiso"
                    fullWidth
                    value={formik.values.permiso}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    error={Boolean(errorDe("permiso"))}
                    helperText={errorDe("permiso") || "Qué podrá hacer con los documentos"}
                    slotProps={{ select: { SelectDisplayProps: { "data-testid": "select-invitacion-permiso" } } }}
                  >
                    <MenuItem value="ver">{TEXTO_PERMISO.ver}</MenuItem>
                    <MenuItem value="descargar">{TEXTO_PERMISO.descargar}</MenuItem>
                  </TextField>
                  <TextField
                    label="Días de vigencia"
                    name="dias_vigencia"
                    type="number"
                    required
                    fullWidth
                    value={formik.values.dias_vigencia}
                    onChange={formik.handleChange}
                    onBlur={formik.handleBlur}
                    error={Boolean(errorDe("dias_vigencia"))}
                    helperText={errorDe("dias_vigencia") || "Entre 1 y 30 días (7 si no lo cambias)"}
                    slotProps={{ htmlInput: { min: 1, max: 30, "data-testid": "input-invitacion-dias" } }}
                  />
                </Stack>
                <Box>
                  <Button
                    type="submit"
                    variant="contained"
                    startIcon={<MailOutlineIcon />}
                    disabled={formik.isSubmitting}
                    data-testid="button-invitacion-crear"
                    sx={BOTON_GRANDE}
                  >
                    Enviar invitación
                  </Button>
                </Box>
              </Stack>
            </Box>
          ) : (
            <Alert severity="info">Solo un administrador puede invitar personas o revocar invitaciones.</Alert>
          )}

          {resultado && <EnlaceGenerado resultado={resultado} onCopiar={copiarEnlace} cajaRef={cajaEnlace} />}

          <Typography variant="subtitle1" component="h3" fontWeight={600}>
            Personas invitadas ({invitaciones.length})
          </Typography>
          {invitaciones.length === 0 ? (
            <Typography>Todavía no hay invitaciones para este contrato.</Typography>
          ) : (
            <Stack component="ul" spacing={1.5} sx={{ p: 0, m: 0 }} aria-label="Invitaciones del contrato">
              {invitaciones.map((invitacion) => (
                <FilaInvitacion
                  key={invitacion.id}
                  invitacion={invitacion}
                  puedeRevocar={esAdministrador}
                  onRevocar={setPorRevocar}
                />
              ))}
            </Stack>
          )}
        </Stack>
      </CardContent>

      <Dialog open={Boolean(porRevocar)} onClose={() => setPorRevocar(null)} aria-labelledby="titulo-revocar">
        <DialogTitle id="titulo-revocar">¿Revocar la invitación?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {porRevocar?.correo} ya no podrá abrir los documentos con su enlace. Esta acción no se puede deshacer.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setPorRevocar(null)} variant="outlined" sx={BOTON_GRANDE} autoFocus>
            Cancelar
          </Button>
          <Button onClick={confirmarRevocar} color="error" variant="contained" disabled={revocando} sx={BOTON_GRANDE}>
            Sí, revocar
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
