import { useEffect } from "react";
import { Button, Card, CardContent, Stack, Typography, Divider } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import BusinessIcon from "@mui/icons-material/Business";
import { api } from "../../lib/api";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import CamposCliente, { ResumenErrores } from "./CamposCliente";
import { useFormularioCliente, valoresDesdeCliente } from "./formularioCliente";

export default function ClienteForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  // NFR-USAB-4: validación y errores junto a cada campo (formularioCliente.js)
  const { formik, enviar, intentoFallido } = useFormularioCliente(async (values) => {
    if (isEdit) {
      await api.put(`/clientes/${id}`, values);
      toast.success("Cliente actualizado");
    } else {
      await api.post("/clientes", values);
      toast.success("Cliente creado");
    }
    navigate("/clientes");
  });

  useEffect(() => {
    if (!isEdit) return;
    api
      .get(`/clientes/${id}`)
      .then(({ data }) => formik.setValues(valoresDesdeCliente(data), false))
      .catch(() => toast.error("Error al cargar cliente"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEdit]);

  const alEnviar = (evento) => {
    evento.preventDefault();
    return enviar();
  };

  return (
    <Stack spacing={3}>
      {isEdit && (
        <div className="flex flex-row gap-4">
          <BusinessIcon className="text-primary" sx={{ fontSize: 40 }} />
          <div className="flex flex-col pt-1">
            <Typography variant="h5" color="primary">
              Editar Cliente
            </Typography>
            <Typography variant="body" className="!pt-1 !mt-0 text-gray-800">
              Actualiza la información del cliente en el sistema. Puedes
              modificar todos los datos del cliente según tus permisos.
            </Typography>
          </div>
        </div>
      )}

      <Card sx={{ boxShadow: "0 2px 0px rgba(0,0,0,0.1)" }}>
        <CardContent className="!p-6">
          <div className="py-2">
            <Typography variant="h6" sx={{ fontWeight: 600 }}>
              {isEdit ? "Editar cliente" : "Crear nuevo cliente"}
            </Typography>
            <Typography variant="body" color="text.secondary">
              {isEdit
                ? "Actualiza los datos del cliente en el sistema."
                : "Ingresa los datos del nuevo cliente para crearlo en el sistema."}
            </Typography>
          </div>
          <Divider sx={{ mb: 3, mt: 2 }} />
          <Stack spacing={4} component="form" noValidate onSubmit={alEnviar} aria-label={isEdit ? "Editar cliente" : "Crear nuevo cliente"}>
            <CamposCliente formik={formik} />
            <ResumenErrores formik={formik} visible={intentoFallido} />
            <Stack direction="row" spacing={2} justifyContent="flex-end">
              <Button
                id="cancelar-cliente-form"
                variant="outlined"
                data-testid="button-cliente-cancelar"
                onClick={() => navigate("/clientes")}
                sx={{
                  minWidth: 120,
                  borderColor: "divider",
                  "&:hover": {
                    borderColor: "primary.main",
                    backgroundColor: "rgba(25, 118, 210, 0.04)",
                  },
                }}
              >
                Cancelar
              </Button>
              <Button
                id="crear-cliente-form"
                variant="contained"
                data-testid="button-cliente-guardar"
                type="submit"
                disabled={formik.isSubmitting}
                startIcon={isEdit ? <EditIcon /> : <PersonAddIcon />}
                sx={{
                  minWidth: 150,
                  backgroundColor: "#1B7576",
                  "&:hover": {
                    backgroundColor: "#155a5b",
                  },
                }}
              >
                {isEdit ? "Actualizar Cliente" : "Crear Cliente"}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
