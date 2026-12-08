// RF-5.2 (ERS v2.0): los documentos del contrato pueden ser PDF, DOC, PPT, JPG o PNG
// (también DOCX y PPTX, las versiones actuales de Word y PowerPoint).
// Antes se aceptaba cualquier archivo y la descarga respondía siempre
// "application/pdf", con el nombre del archivo copiado tal cual en la cabecera.
//
// - Al subir: la extensión debe estar en la lista blanca Y el contenido debe
//   empezar con la firma (magic bytes) de ese tipo. Un ejecutable renombrado a
//   .pdf se rechaza con 400.
// - Al descargar: Content-Type según el archivo, X-Content-Type-Options: nosniff y
//   Content-Disposition con el nombre saneado (sin comillas ni saltos de línea,
//   que permitían inyectar cabeceras) y en filename* (RFC 5987) para los acentos.
//
// Se usa en routes/contracts.js y en routes/public-contracts.js (enlace compartido).

// Firmas de cada familia de archivos (primeros bytes del contenido)
const FIRMAS = {
  pdf: [Buffer.from("%PDF-", "latin1")],
  png: [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  jpeg: [Buffer.from([0xff, 0xd8, 0xff])],
  // Word 97-2003 y PowerPoint 97-2003: contenedor OLE2 (Compound File)
  ole2: [Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
  // DOCX y PPTX: paquete ZIP (Office Open XML)
  zip: [Buffer.from([0x50, 0x4b, 0x03, 0x04])],
};

// Extensiones permitidas: tipo MIME, firma esperada y si el navegador puede
// mostrarlo directamente (inline) o se descarga (attachment)
const TIPOS = {
  pdf: { mime: "application/pdf", firma: "pdf", inline: true },
  doc: { mime: "application/msword", firma: "ole2", inline: false },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    firma: "zip",
    inline: false,
  },
  ppt: { mime: "application/vnd.ms-powerpoint", firma: "ole2", inline: false },
  pptx: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    firma: "zip",
    inline: false,
  },
  jpg: { mime: "image/jpeg", firma: "jpeg", inline: true },
  jpeg: { mime: "image/jpeg", firma: "jpeg", inline: true },
  png: { mime: "image/png", firma: "png", inline: true },
};

const EXTENSIONES_PERMITIDAS = Object.keys(TIPOS);
const TIPO_DESCONOCIDO = "application/octet-stream";
const MENSAJE_TIPOS = "Solo se aceptan documentos PDF, DOC, DOCX, PPT, PPTX, JPG y PNG";

function extension(nombre) {
  const coincidencia = /\.([^.\\/]+)$/.exec(String(nombre || ""));
  return coincidencia ? coincidencia[1].toLowerCase() : "";
}

function extensionPermitida(nombre) {
  return Object.hasOwn(TIPOS, extension(nombre));
}

// Tipo MIME según el nombre del archivo. Un archivo antiguo de otro tipo se
// entrega como application/octet-stream (el navegador lo descarga, no lo ejecuta).
function tipoMime(nombre) {
  return extensionPermitida(nombre) ? TIPOS[extension(nombre)].mime : TIPO_DESCONOCIDO;
}

// true si el contenido empieza con la firma que corresponde a su extensión
function contenidoCoincide(nombre, buffer) {
  if (!extensionPermitida(nombre) || !Buffer.isBuffer(buffer)) return false;
  const firmas = FIRMAS[TIPOS[extension(nombre)].firma];
  return firmas.some((firma) => buffer.length >= firma.length && buffer.subarray(0, firma.length).equals(firma));
}

// fileFilter de multer: deja pasar solo las extensiones permitidas. Los archivos
// rechazados se anotan en la solicitud para responder un mensaje claro después
// (validarArchivosSubidos), en vez del error genérico de multer.
function filtroTiposArchivo(req, file, cb) {
  if (extensionPermitida(file.originalname)) return cb(null, true);
  req.archivosRechazados = [...(req.archivosRechazados || []), file.originalname];
  return cb(null, false);
}

// Middleware que va después de upload.array(): responde 400 si algún archivo
// tiene una extensión no permitida o su contenido no corresponde a su extensión.
function validarArchivosSubidos(req, res, next) {
  const rechazados = [...(req.archivosRechazados || [])];
  for (const archivo of req.files || []) {
    if (!contenidoCoincide(archivo.originalname, archivo.buffer)) rechazados.push(archivo.originalname);
  }
  if (rechazados.length === 0) return next();
  return res.status(400).json({
    error: "Tipo de archivo no permitido",
    glosa: `${MENSAJE_TIPOS}. El contenido debe corresponder a la extensión del archivo. Rechazado: ${rechazados
      .map(nombreSeguro)
      .join(", ")}`,
  });
}

// Nombre sin caracteres de control (CR, LF, tabulador...), sin comillas, barras
// ni punto y coma, que en una cabecera permiten cortar o inyectar valores.
function nombreSeguro(nombre) {
  const limpio = String(nombre || "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/["\\/;]/g, "_")
    .trim();
  return limpio || "documento";
}

// Content-Disposition con el nombre saneado: filename="..." solo con ASCII
// imprimible (para navegadores antiguos) y filename*=UTF-8''... (RFC 5987)
function contentDisposition(nombre) {
  const seguro = nombreSeguro(nombre);
  const ascii = seguro.replace(/[^\x20-\x7e]/g, "_");
  const codificado = encodeURIComponent(seguro).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const modo = extensionPermitida(seguro) && TIPOS[extension(seguro)].inline ? "inline" : "attachment";
  return `${modo}; filename="${ascii}"; filename*=UTF-8''${codificado}`;
}

// Deja en la respuesta las cabeceras de descarga de un documento. Si se entrega
// el contenido, se usa el tipo del nombre solo cuando la firma coincide: un archivo
// antiguo (subido antes de esta validación) que no es lo que dice su nombre se
// entrega como application/octet-stream y como descarga.
function cabecerasDescarga(res, nombre, contenido) {
  const confiable = contenido === undefined || contenidoCoincide(nombre, contenido);
  res.setHeader("Content-Type", confiable ? tipoMime(nombre) : TIPO_DESCONOCIDO);
  res.setHeader("X-Content-Type-Options", "nosniff");
  const disposicion = contentDisposition(nombre);
  res.setHeader("Content-Disposition", confiable ? disposicion : disposicion.replace(/^inline/, "attachment"));
}

module.exports = {
  EXTENSIONES_PERMITIDAS,
  MENSAJE_TIPOS,
  extensionPermitida,
  tipoMime,
  contenidoCoincide,
  filtroTiposArchivo,
  validarArchivosSubidos,
  nombreSeguro,
  contentDisposition,
  cabecerasDescarga,
};
