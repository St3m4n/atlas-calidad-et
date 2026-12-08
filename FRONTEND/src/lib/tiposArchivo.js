// RF-5.2 (ERS v2.0): documentos del contrato en PDF, DOC, PPT, JPG y PNG (también
// DOCX y PPTX). La misma lista blanca que valida la API en
// BACKEND/src/utils/tiposArchivo.js (que además revisa la firma del contenido).
export const EXTENSIONES_DOCUMENTO = ["pdf", "doc", "docx", "ppt", "pptx", "jpg", "jpeg", "png"];

// Valor para el atributo accept de <input type="file">
export const ACCEPT_DOCUMENTOS = EXTENSIONES_DOCUMENTO.map((ext) => `.${ext}`).join(",");

export const MENSAJE_TIPOS_DOCUMENTO = "Solo se aceptan documentos PDF, DOC, DOCX, PPT, PPTX, JPG y PNG";

export function documentoPermitido(archivo) {
  const extension = /\.([^.]+)$/.exec(archivo?.name || "")?.[1]?.toLowerCase();
  return EXTENSIONES_DOCUMENTO.includes(extension);
}
