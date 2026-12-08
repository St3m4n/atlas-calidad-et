// Ayudas para mostrar los PDF de los contratos (DEF-04 y R-08).
// La API ya no entrega archivos por un enlace directo: hay que pedirlos con el
// token de la sesión (o, en una invitación, con el código y el correo en el cuerpo).
// Por eso el PDF se descarga con axios y se muestra desde memoria con una URL
// temporal "blob:", que no lleva ni el token ni la contraseña.
import { abrirDocumento } from "./abrirDocumento";

// RF-5.2: los documentos también pueden ser imágenes u Office. Si la respuesta ya
// trae su tipo (axios con responseType "blob" usa el Content-Type de la API), se
// conserva; si no, se asume PDF como antes.
export function urlTemporalDePdf(datos) {
  return URL.createObjectURL(new Blob([datos], { type: datos?.type || "application/pdf" }));
}

// Abre el PDF en una pestaña nueva. Desde U-05 delega en abrirDocumento(), que
// avisa al usuario (toast + aria-live), muestra "Cargando…" en la pestaña y
// descarga el archivo si el navegador bloquea la pestaña. Devuelve false si no
// se pudo obtener el archivo, para que la pantalla muestre el error.
export function abrirPdfEnPestana(pedirArchivo, opciones) {
  return abrirDocumento(pedirArchivo, opciones);
}

// Descarga un archivo recibido como datos (por ejemplo, desde una invitación con
// permiso de descarga) con su nombre original
export function descargarArchivo(datos, nombre) {
  const url = urlTemporalDePdf(datos);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre || "documento.pdf";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
