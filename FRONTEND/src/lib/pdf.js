// Ayudas para mostrar los PDF de los contratos (DEF-04 y R-08).
// La API ya no entrega archivos por un enlace directo: hay que pedirlos con el
// token de la sesión (o, en una invitación, con el código y el correo en el cuerpo).
// Por eso el PDF se descarga con axios y se muestra desde memoria con una URL
// temporal "blob:", que no lleva ni el token ni la contraseña.

export function urlTemporalDePdf(datos) {
  return URL.createObjectURL(new Blob([datos], { type: "application/pdf" }));
}

// Abre el PDF en una pestaña nueva. La pestaña se abre antes de la petición
// para que el navegador no la bloquee como ventana emergente. Devuelve false
// si no se pudo obtener el archivo, para que la pantalla muestre el error.
export async function abrirPdfEnPestana(pedirArchivo) {
  const ventana = window.open("", "_blank");
  try {
    const { data } = await pedirArchivo();
    const url = urlTemporalDePdf(data);
    if (ventana) {
      ventana.location.href = url;
    } else {
      window.open(url, "_blank");
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch {
    ventana?.close();
    return false;
  }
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
