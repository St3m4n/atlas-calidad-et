// Ayudas para mostrar los PDF de los contratos (DEF-04 y R-08).
// La API ya no entrega archivos por un enlace directo: hay que pedirlos con el
// token de la sesión (o con la contraseña del enlace compartido en el cuerpo).
// Por eso el PDF se descarga con axios y se muestra desde memoria con una URL
// temporal "blob:", que no lleva ni el token ni la contraseña.
import { abrirDocumento } from "./abrirDocumento";

export function urlTemporalDePdf(datos) {
  return URL.createObjectURL(new Blob([datos], { type: "application/pdf" }));
}

// Abre el PDF en una pestaña nueva. Desde U-05 delega en abrirDocumento(), que
// avisa al usuario (toast + aria-live), muestra "Cargando…" en la pestaña y
// descarga el archivo si el navegador bloquea la pestaña. Devuelve false si no
// se pudo obtener el archivo, para que la pantalla muestre el error.
export function abrirPdfEnPestana(pedirArchivo, opciones) {
  return abrirDocumento(pedirArchivo, opciones);
}
