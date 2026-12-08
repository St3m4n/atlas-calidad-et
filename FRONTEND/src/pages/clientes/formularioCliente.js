// NFR-USAB-4 y OBS-03/U-05 (prueba con adultos mayores, Entrega 3): "Al registrar
// un cliente, los mensajes de error aparecen sobre el formulario, en letra pequeña y
// sin indicar qué campo corregir; dos participantes abandonaron la tarea".
// Lógica común de los dos formularios de cliente (ClienteForm y ClientesTabCreate):
// - cada error se muestra junto a su campo, al salir del campo y al enviar;
// - al enviar con errores, el cursor va al primer campo con error;
// - los errores que devuelve la API (400 con detalles, 409 correo repetido) también
//   se muestran junto a su campo.
import { useState } from "react";
import { useFormik } from "formik";
import { formatRut, RutFormat } from "@fdograph/rut-utilities";
import { clienteSchema, rutValido } from "../../validations/clients";

// Campos en el orden en que aparecen en pantalla, con su etiqueta
export const CAMPOS_CLIENTE = [
  ["rut", "RUT"],
  ["nombre", "Nombre completo"],
  ["nombre_fantasia", "Nombre de fantasía"],
  ["giro_actividad_economica", "Giro o actividad económica"],
  ["nombre_representante", "Nombre del representante"],
  ["cargo_representante", "Cargo del representante"],
  ["correo_representante", "Correo del representante"],
  ["telefono_representante", "Teléfono del representante"],
  ["relacion_representante", "Relación"],
  ["direccion_calle", "Calle"],
  ["direccion_numero", "Número"],
  ["direccion_ciudad", "Ciudad"],
  ["direccion_region", "Región"],
  ["sitio_web", "Sitio web"],
  ["telefono_corporativo", "Teléfono corporativo"],
  ["correo", "Correo"],
  ["telefono", "Teléfono"],
  ["metodo_pago", "Método de pago"],
  ["dia_pago", "Día de pago"],
  ["moneda", "Moneda"],
  ["nombre_banco", "Nombre del banco"],
  ["numero_cuenta", "Nº de cuenta bancaria"],
  ["titular_cuenta", "Titular de la cuenta"],
];

export const ETIQUETAS = Object.fromEntries(CAMPOS_CLIENTE);

export const VALORES_INICIALES = {
  es_empresa: false,
  direccion: "",
  ...Object.fromEntries(CAMPOS_CLIENTE.map(([nombre]) => [nombre, ""])),
};

export const idCampo = (nombre) => `campo-cliente-${nombre}`;

// Valores del formulario a partir de un cliente que entrega la API (edición)
export function valoresDesdeCliente(cliente) {
  const valores = { ...VALORES_INICIALES, es_empresa: Boolean(cliente.es_empresa) };
  for (const nombre of Object.keys(VALORES_INICIALES)) {
    if (nombre !== "es_empresa") valores[nombre] = cliente[nombre] ?? "";
  }
  if (rutValido(valores.rut)) valores.rut = formatRut(valores.rut, RutFormat.DOTS_DASH);
  return valores;
}

// El RUT se ordena (12.345.678-5) al salir del campo, solo si es válido: si no,
// se deja como lo escribió la persona para que vea qué corregir.
export function rutConFormato(valor) {
  return rutValido(valor) ? formatRut(valor.trim(), RutFormat.DOTS_DASH).toUpperCase() : valor;
}

// Lleva el cursor al primer campo con error, en el orden de la pantalla. Las listas
// de selección (método de pago, moneda) se enfocan por el botón que las abre.
export function enfocarPrimerError(errores) {
  const primero = CAMPOS_CLIENTE.map(([nombre]) => nombre).find((nombre) => errores[nombre]);
  if (!primero) return;
  const elemento =
    document.getElementById(`mui-component-select-${primero}`) ?? document.getElementById(idCampo(primero));
  elemento?.focus();
  elemento?.scrollIntoView?.({ block: "center" });
}

// Errores que devuelve la API, como { campo: mensaje }
export function erroresDeLaApi(error) {
  const datos = error?.response?.data;
  if (error?.response?.status === 409) return { correo: "Ya existe un cliente registrado con este correo" };
  const errores = {};
  for (const detalle of datos?.detalles || []) {
    if (detalle.field && !errores[detalle.field]) errores[detalle.field] = detalle.message;
  }
  return errores;
}

const todosTocados = () => Object.fromEntries(CAMPOS_CLIENTE.map(([nombre]) => [nombre, true]));

// Formik con las reglas del cliente. guardar(values) envía a la API; si la API
// rechaza los datos, sus errores quedan junto a cada campo.
export function useFormularioCliente(guardar) {
  const [intentoFallido, setIntentoFallido] = useState(false);

  const formik = useFormik({
    initialValues: VALORES_INICIALES,
    validationSchema: clienteSchema,
    onSubmit: async (values, { setErrors }) => {
      try {
        await guardar(values);
        setIntentoFallido(false);
      } catch (error) {
        const errores = erroresDeLaApi(error);
        if (Object.keys(errores).length > 0) {
          setErrors(errores);
          setIntentoFallido(true);
          enfocarPrimerError(errores);
        }
      }
    },
  });

  // Valida todo, muestra cada error junto a su campo y enfoca el primero.
  // Solo si no hay errores envía el formulario.
  const enviar = async () => {
    const errores = await formik.validateForm();
    if (Object.keys(errores).length > 0) {
      await formik.setTouched(todosTocados(), false);
      setIntentoFallido(true);
      enfocarPrimerError(errores);
      return;
    }
    await formik.submitForm();
  };

  return { formik, enviar, intentoFallido };
}
