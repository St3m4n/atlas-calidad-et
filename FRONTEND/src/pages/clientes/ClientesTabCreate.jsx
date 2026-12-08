import { Button, CardContent, Stack, Typography, Divider } from "@mui/material";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import { api } from "../../lib/api";
import { toast } from "sonner";
import CamposCliente, { ResumenErrores } from "./CamposCliente";
import { useFormularioCliente } from "./formularioCliente";

// Pestaña "Crear Cliente" de la página de clientes. Usa los mismos campos y la
// misma validación que ClienteForm (NFR-USAB-4: error junto a cada campo).
export default function ClientesTabCreate({ onSuccess, onLoad }) {
  const { formik, enviar, intentoFallido } = useFormularioCliente(async (values) => {
    await api.post("/clientes", values);
    toast.success("Cliente creado");
    formik.resetForm();
    onLoad();
    onSuccess(); // Cambiar a la pestaña de listar después de crear
  });

  const alEnviar = (evento) => {
    evento.preventDefault();
    return enviar();
  };

  return (
    <CardContent className="!p-6">
      <div className="py-2">
        <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
          Crear nuevo cliente
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Ingresa los datos del nuevo cliente para crearlo en el sistema.
        </Typography>
      </div>
      <Divider sx={{ mb: 3, mt: 2 }} />
      <Stack spacing={4} component="form" noValidate onSubmit={alEnviar} aria-label="Crear nuevo cliente">
        <CamposCliente formik={formik} />
        <ResumenErrores formik={formik} visible={intentoFallido} />
        <Stack direction="row" spacing={2} justifyContent="flex-end">
          <Button
            id="crear-cliente-create"
            variant="contained"
            type="submit"
            data-testid="button-cliente-crear-pestana"
            disabled={formik.isSubmitting}
            startIcon={<PersonAddIcon />}
            sx={{
              minWidth: 150,
              backgroundColor: "#1B7576",
              "&:hover": {
                backgroundColor: "#155a5b",
              },
            }}
          >
            Crear Cliente
          </Button>
        </Stack>
      </Stack>
    </CardContent>
  );
}
