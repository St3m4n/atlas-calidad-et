// U-05 (prueba con adultos mayores): "El PDF del contrato se abre en otra
// pestaña sin aviso y un participante creyó que no había pasado nada".
//
// abrirDocumento() abre un documento en una pestaña nueva avisando claramente:
//  1. Antes de pedir el archivo muestra un aviso ("Abriendo el documento en una
//     pestaña nueva…") y lo anuncia a lectores de pantalla (aria-live).
//  2. La pestaña nueva muestra "Cargando el documento…" mientras llega.
//  3. Al terminar confirma dónde quedó el documento y ofrece "Descargar".
//  4. Si el navegador bloquea la pestaña nueva, descarga el archivo y lo dice.
//
// Uso: const ok = await abrirDocumento(() => api.get(url, { responseType: "blob" }),
//                                      { nombreArchivo: "contrato.pdf" });
// Devuelve false si no se pudo obtener el archivo (la pantalla muestra el error).
import { toast } from "sonner";

export const MENSAJE_ABRIENDO = "Abriendo el documento en una pestaña nueva…";
export const MENSAJE_ABIERTO = "El documento se abrió en una pestaña nueva";
export const MENSAJE_BLOQUEADO = "El navegador bloqueó la pestaña nueva";

const ID_REGION_AVISOS = "aviso-documento-region";
const DURACION_AVISO_MS = 10000;
const VIDA_URL_TEMPORAL_MS = 60000;

// Región oculta a la vista, pero leída por lectores de pantalla.
function anunciar(mensaje) {
  let region = document.getElementById(ID_REGION_AVISOS);
  if (!region) {
    region = document.createElement("div");
    region.id = ID_REGION_AVISOS;
    region.className = "sr-only";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.dataset.testid = "aviso-documento";
    document.body.appendChild(region);
  }
  region.textContent = mensaje;
}

export function descargarDesdeUrl(url, nombreArchivo) {
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  enlace.rel = "noopener";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
}

function mostrarCargandoEn(ventana) {
  try {
    ventana.document.title = "Cargando documento…";
    ventana.document.body.style.fontFamily = "Arial, sans-serif";
    ventana.document.body.style.fontSize = "1.5rem";
    ventana.document.body.style.padding = "2rem";
    ventana.document.body.textContent = "Cargando el documento, espera un momento…";
  } catch {
    // Si el navegador no permite escribir en la pestaña, solo queda en blanco.
  }
}

export async function abrirDocumento(
  pedirArchivo,
  { nombreArchivo = "documento.pdf", tipo = "application/pdf" } = {}
) {
  // La pestaña se abre antes de la petición (dentro del clic del usuario) para
  // que el navegador no la trate como ventana emergente.
  const ventana = window.open("", "_blank");
  if (ventana) mostrarCargandoEn(ventana);

  anunciar(MENSAJE_ABRIENDO);
  const idAviso = toast.loading(MENSAJE_ABRIENDO, {
    description: "Puede tardar unos segundos.",
  });

  let datos;
  try {
    ({ data: datos } = await pedirArchivo());
  } catch {
    ventana?.close();
    toast.dismiss(idAviso);
    anunciar("No se pudo abrir el documento.");
    return false;
  }

  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  setTimeout(() => URL.revokeObjectURL(url), VIDA_URL_TEMPORAL_MS);

  if (ventana && !ventana.closed) {
    ventana.location.href = url;
    anunciar(`${MENSAJE_ABIERTO}. Búscala en la parte superior del navegador.`);
    toast.success(MENSAJE_ABIERTO, {
      id: idAviso,
      description:
        "Búscala en la parte superior del navegador. Si no la ves, puedes descargarlo.",
      duration: DURACION_AVISO_MS,
      action: {
        label: "Descargar",
        onClick: () => descargarDesdeUrl(url, nombreArchivo),
      },
    });
  } else {
    // Pestaña bloqueada: alternativa de descarga directa.
    descargarDesdeUrl(url, nombreArchivo);
    anunciar(`${MENSAJE_BLOQUEADO}. El documento se descargó en tu equipo.`);
    toast.warning(MENSAJE_BLOQUEADO, {
      id: idAviso,
      description:
        "Descargamos el documento: lo encontrarás en la carpeta Descargas de tu equipo.",
      duration: DURACION_AVISO_MS,
    });
  }
  return true;
}
