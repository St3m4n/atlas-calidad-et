// Campos del formulario de cliente, comunes a ClienteForm (crear y editar) y a la
// pestaña "Crear Cliente" (ClientesTabCreate). NFR-USAB-4 y OBS-03/U-05:
// - el error de cada campo aparece bajo el mismo campo (helperText enlazado con
//   aria-describedby; el campo queda con aria-invalid), en letra de 16 px y en un
//   rojo con contraste AA (#B71C1C sobre blanco, 6,6:1);
// - mientras no hay error, el texto bajo el campo muestra un ejemplo del formato;
// - si al enviar quedan errores, un resumen junto al botón dice cuántos son y
//   permite ir a cada campo (además, el cursor queda en el primero).
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Divider,
  Link,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { cargosRepresentante, regionesDeChile, bancosChile, giros } from "../../lib/utils";
import { CAMPOS_CLIENTE, ETIQUETAS, enfocarPrimerError, idCampo, rutConFormato } from "./formularioCliente";

const COLOR_ERROR = "#B71C1C";

// Texto bajo el campo: 16 px y, si es un error, en rojo oscuro y en negrita
const sxCampo = {
  flex: 1,
  minWidth: 200,
  "& .MuiFormHelperText-root": { fontSize: "1rem", lineHeight: 1.4, marginLeft: 0, color: "text.secondary" },
  "& .MuiFormHelperText-root.Mui-error": { color: COLOR_ERROR, fontWeight: 500 },
  "& .MuiOutlinedInput-root.Mui-error .MuiOutlinedInput-notchedOutline": { borderColor: COLOR_ERROR, borderWidth: 2 },
  "& .MuiInputLabel-root.Mui-error": { color: COLOR_ERROR },
};

const testId = (nombre) => `input-cliente-${nombre.replaceAll("_", "-")}`;

function estadoCampo(formik, nombre, ayuda) {
  const conError = Boolean(formik.touched[nombre] && formik.errors[nombre]);
  return { error: conError, helperText: conError ? formik.errors[nombre] : ayuda || " " };
}

function Campo({ formik, nombre, ayuda, onBlur, sx, inputProps, ...props }) {
  return (
    <TextField
      id={idCampo(nombre)}
      name={nombre}
      label={ETIQUETAS[nombre]}
      value={formik.values[nombre] ?? ""}
      onChange={formik.handleChange}
      onBlur={onBlur || formik.handleBlur}
      {...estadoCampo(formik, nombre, ayuda)}
      inputProps={{ "data-testid": testId(nombre), ...inputProps }}
      sx={{ ...sxCampo, ...sx }}
      variant="outlined"
      fullWidth
      required
      {...props}
    />
  );
}

function CampoLista({ formik, nombre, opciones, dataTestId }) {
  return (
    <Autocomplete
      id={idCampo(nombre)}
      options={opciones}
      value={formik.values[nombre] || null}
      onChange={(_evento, valor) => formik.setFieldValue(nombre, valor || "")}
      onBlur={() => formik.setFieldTouched(nombre, true)}
      sx={{ flex: 1, minWidth: 200 }}
      renderInput={(params) => (
        <TextField
          {...params}
          name={nombre}
          label={ETIQUETAS[nombre]}
          {...estadoCampo(formik, nombre)}
          inputProps={{ ...params.inputProps, "data-testid": dataTestId }}
          sx={sxCampo}
          required
        />
      )}
    />
  );
}

function CampoSeleccion({ formik, nombre, opciones, dataTestId }) {
  return (
    <TextField
      select
      id={idCampo(nombre)}
      name={nombre}
      label={ETIQUETAS[nombre]}
      value={formik.values[nombre] || ""}
      onChange={(e) => formik.setFieldValue(nombre, e.target.value)}
      onBlur={() => formik.setFieldTouched(nombre, true)}
      {...estadoCampo(formik, nombre)}
      inputProps={{ "data-testid": dataTestId }}
      sx={sxCampo}
      required
    >
      <MenuItem value="">Seleccionar</MenuItem>
      {opciones.map(([valor, texto]) => (
        <MenuItem key={valor} value={valor}>
          {texto}
        </MenuItem>
      ))}
    </TextField>
  );
}

function Seccion({ titulo, children }) {
  return (
    <Stack spacing={2} component="fieldset" sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      <Typography component="legend" variant="h6" sx={{ fontWeight: 600, color: "primary.main", mb: 2 }}>
        {titulo}
      </Typography>
      {children}
    </Stack>
  );
}

const Fila = ({ children }) => (
  <Stack direction={{ xs: "column", md: "row" }} spacing={2} useFlexGap>
    {children}
  </Stack>
);

export function ResumenErrores({ formik, visible }) {
  const conError = CAMPOS_CLIENTE.filter(([nombre]) => formik.touched[nombre] && formik.errors[nombre]);
  if (!visible || conError.length === 0) return null;
  return (
    <Alert severity="error" role="alert" data-testid="resumen-errores-cliente" sx={{ fontSize: "1rem" }}>
      <AlertTitle sx={{ fontSize: "1.05rem", fontWeight: 600 }}>
        No se pudo guardar: {conError.length === 1 ? "hay 1 campo" : `hay ${conError.length} campos`} por corregir
      </AlertTitle>
      Cada error aparece en rojo bajo su campo. Puedes ir directamente a cada uno:
      <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
        {conError.map(([nombre, etiqueta]) => (
          <li key={nombre}>
            <Link
              component="button"
              type="button"
              onClick={() => enfocarPrimerError({ [nombre]: true })}
              sx={{ fontSize: "1rem", color: COLOR_ERROR, textAlign: "left", verticalAlign: "baseline" }}
            >
              {etiqueta}: {formik.errors[nombre]}
            </Link>
          </li>
        ))}
      </ul>
    </Alert>
  );
}

export default function CamposCliente({ formik }) {
  return (
    <Stack spacing={4}>
      <Typography variant="body1" sx={{ fontSize: "1rem" }}>
        Los campos marcados con * son obligatorios.
      </Typography>

      <Seccion titulo="1. Información del cliente">
        <Fila>
          <TextField
            select
            id="campo-cliente-tipo"
            label="Tipo de cliente"
            value={formik.values.es_empresa ? "empresa" : "persona"}
            onChange={(e) => formik.setFieldValue("es_empresa", e.target.value === "empresa")}
            inputProps={{ "data-testid": "select-cliente-tipo" }}
            helperText=" "
            sx={{ ...sxCampo, flex: "0 0 180px" }}
          >
            <MenuItem value="persona">Persona</MenuItem>
            <MenuItem value="empresa">Empresa</MenuItem>
          </TextField>
          <Campo
            formik={formik}
            nombre="rut"
            ayuda="Con guion y dígito verificador, por ejemplo 12.345.678-5"
            onBlur={(e) => {
              formik.setFieldValue("rut", rutConFormato(e.target.value), false);
              formik.handleBlur(e);
            }}
          />
          <Campo formik={formik} nombre="nombre" />
        </Fila>
        <Fila>
          <Campo formik={formik} nombre="nombre_fantasia" />
          <CampoLista formik={formik} nombre="giro_actividad_economica" opciones={giros} dataTestId="autocomplete-cliente-giro" />
        </Fila>
      </Seccion>

      <Divider />

      <Seccion titulo="2. Información del representante del cliente">
        <Fila>
          <Campo formik={formik} nombre="nombre_representante" />
          <CampoLista
            formik={formik}
            nombre="cargo_representante"
            opciones={cargosRepresentante}
            dataTestId="autocomplete-cliente-cargo-representante"
          />
        </Fila>
        <Fila>
          <Campo formik={formik} nombre="correo_representante" type="email" ayuda="Por ejemplo, nombre@empresa.cl" />
          <Campo formik={formik} nombre="telefono_representante" type="tel" ayuda="9 dígitos, por ejemplo 912345678" />
        </Fila>
        <Campo formik={formik} nombre="relacion_representante" />
      </Seccion>

      <Divider />

      <Seccion titulo="3. Información de contacto">
        <Fila>
          <Campo formik={formik} nombre="direccion_calle" />
          <Campo formik={formik} nombre="direccion_numero" sx={{ flex: "0 0 160px", minWidth: 120 }} />
        </Fila>
        <Fila>
          <Campo formik={formik} nombre="direccion_ciudad" />
          <CampoLista
            formik={formik}
            nombre="direccion_region"
            opciones={regionesDeChile}
            dataTestId="autocomplete-cliente-direccion-region"
          />
        </Fila>
        <Fila>
          <Campo formik={formik} nombre="sitio_web" type="url" ayuda="Con https://, por ejemplo https://www.empresa.cl" />
          <Campo formik={formik} nombre="telefono_corporativo" type="tel" ayuda="9 dígitos, por ejemplo 223456789" />
        </Fila>
        <Fila>
          <Campo formik={formik} nombre="correo" type="email" ayuda="Por ejemplo, nombre@empresa.cl" />
          <Campo formik={formik} nombre="telefono" type="tel" ayuda="9 dígitos, por ejemplo 912345678" />
        </Fila>
      </Seccion>

      <Divider />

      <Seccion titulo="4. Información financiera">
        <Fila>
          <CampoSeleccion
            formik={formik}
            nombre="metodo_pago"
            dataTestId="select-cliente-metodo-pago"
            opciones={[
              ["transferencia", "Transferencia"],
              ["cheque", "Cheque"],
              ["efectivo", "Efectivo"],
              ["tarjeta", "Tarjeta"],
              ["otro", "Otro"],
            ]}
          />
          <Campo
            formik={formik}
            nombre="dia_pago"
            inputProps={{ inputMode: "numeric" }}
            ayuda="Un número del 1 al 31"
            sx={{ flex: "0 0 180px", minWidth: 150 }}
          />
          <CampoSeleccion
            formik={formik}
            nombre="moneda"
            dataTestId="select-cliente-moneda"
            opciones={[
              ["CLP", "CLP (Peso Chileno)"],
              ["USD", "USD (Dólar)"],
              ["EUR", "EUR (Euro)"],
            ]}
          />
        </Fila>
        <Fila>
          <CampoLista formik={formik} nombre="nombre_banco" opciones={bancosChile} dataTestId="autocomplete-cliente-nombre-banco" />
          <Campo formik={formik} nombre="numero_cuenta" inputProps={{ inputMode: "numeric" }} />
        </Fila>
        <Campo formik={formik} nombre="titular_cuenta" />
      </Seccion>
    </Stack>
  );
}
