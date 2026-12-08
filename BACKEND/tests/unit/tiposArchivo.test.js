// PRUEBAS UNITARIAS - RF-5.2 (utils/tiposArchivo.js)
// Lista blanca de extensiones, firma del contenido (magic bytes), tipo MIME de la
// descarga y nombre saneado en Content-Disposition (RFC 5987).
const {
  EXTENSIONES_PERMITIDAS,
  extensionPermitida,
  tipoMime,
  contenidoCoincide,
  filtroTiposArchivo,
  validarArchivosSubidos,
  nombreSeguro,
  contentDisposition,
  cabecerasDescarga,
} = require("../../src/utils/tiposArchivo");

const FIRMAS = {
  pdf: Buffer.from("%PDF-1.7\n"),
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
  jpg: Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0]),
  ole2: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]),
  zip: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]),
  exe: Buffer.from("MZ\x90\x00\x03", "latin1"),
};

function respuestaFalsa() {
  const res = { cabeceras: {} };
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  res.setHeader = jest.fn((nombre, valor) => {
    res.cabeceras[nombre] = valor;
  });
  return res;
}

describe("RF-5.2 Lista blanca de extensiones", () => {
  test("Se permiten pdf, doc, docx, ppt, pptx, jpg, jpeg y png", () => {
    expect(EXTENSIONES_PERMITIDAS.sort()).toEqual(["doc", "docx", "jpeg", "jpg", "pdf", "png", "ppt", "pptx"]);
  });

  test.each([
    ["contrato.pdf", true],
    ["FOTO.JPG", true],
    ["informe.final.docx", true],
    ["programa.exe", false],
    ["script.pdf.js", false],
    ["sin-extension", false],
    ["", false],
    [undefined, false],
    ["toString", false],
    ["a.constructor", false],
  ])("%s -> permitido: %s", (nombre, esperado) => {
    expect(extensionPermitida(nombre)).toBe(esperado);
  });
});

describe("RF-5.2 Tipo MIME según el archivo", () => {
  test.each([
    ["a.pdf", "application/pdf"],
    ["a.doc", "application/msword"],
    ["a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["a.ppt", "application/vnd.ms-powerpoint"],
    ["a.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    ["a.jpg", "image/jpeg"],
    ["a.jpeg", "image/jpeg"],
    ["a.png", "image/png"],
    ["a.exe", "application/octet-stream"],
  ])("tipoMime(%s) -> %s", (nombre, tipo) => {
    expect(tipoMime(nombre)).toBe(tipo);
  });
});

describe("RF-5.2 Firma del contenido (magic bytes)", () => {
  test.each([
    ["a.pdf", FIRMAS.pdf, true],
    ["a.png", FIRMAS.png, true],
    ["a.jpg", FIRMAS.jpg, true],
    ["a.jpeg", FIRMAS.jpg, true],
    ["a.doc", FIRMAS.ole2, true],
    ["a.ppt", FIRMAS.ole2, true],
    ["a.docx", FIRMAS.zip, true],
    ["a.pptx", FIRMAS.zip, true],
    ["a.pdf", FIRMAS.exe, false],
    ["a.png", FIRMAS.jpg, false],
    ["a.docx", FIRMAS.ole2, false],
    ["a.pdf", Buffer.from("%PD"), false],
    ["a.pdf", Buffer.alloc(0), false],
    ["a.exe", FIRMAS.exe, false],
    ["a.pdf", "%PDF-1.4", false],
  ])("%s con contenido %#: coincide %s", (nombre, contenido, esperado) => {
    expect(contenidoCoincide(nombre, contenido)).toBe(esperado);
  });
});

describe("RF-5.2 Filtro de multer y validación de lo subido", () => {
  test("El filtro acepta una extensión permitida", () => {
    const cb = jest.fn();
    filtroTiposArchivo({}, { originalname: "a.pdf" }, cb);
    expect(cb).toHaveBeenCalledWith(null, true);
  });

  test("El filtro descarta y anota las extensiones no permitidas", () => {
    const req = {};
    const cb = jest.fn();
    filtroTiposArchivo(req, { originalname: "a.exe" }, cb);
    filtroTiposArchivo(req, { originalname: "b.bat" }, cb);
    expect(cb).toHaveBeenCalledWith(null, false);
    expect(req.archivosRechazados).toEqual(["a.exe", "b.bat"]);
  });

  test("Sin archivos o con archivos válidos sigue a la ruta", () => {
    const next = jest.fn();
    validarArchivosSubidos({}, respuestaFalsa(), next);
    validarArchivosSubidos({ files: [{ originalname: "a.png", buffer: FIRMAS.png }] }, respuestaFalsa(), next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  test("Responde 400 con los nombres rechazados (saneados)", () => {
    const res = respuestaFalsa();
    const next = jest.fn();
    validarArchivosSubidos(
      { archivosRechazados: ["x.exe"], files: [{ originalname: 'falso"\n.pdf', buffer: FIRMAS.exe }] },
      res,
      next
    );
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    const cuerpo = res.json.mock.calls[0][0];
    expect(cuerpo.error).toBe("Tipo de archivo no permitido");
    expect(cuerpo.glosa).toMatch(/Rechazado: x\.exe, falso_\.pdf$/);
  });
});

describe("RF-5.2 Nombre saneado en Content-Disposition", () => {
  test.each([
    ['foto"\r\nX-Inyectada: si.png', "foto_X-Inyectada: si.png"],
    ["..\\..\\windows/system32.pdf", ".._.._windows_system32.pdf"],
    ["a;b.pdf", "a_b.pdf"],
    [`${String.fromCodePoint(0x202e)}gpj.exe`, "gpj.exe"], // carácter de control de dirección (RLO)
    ["", "documento"],
    [null, "documento"],
  ])("nombreSeguro(%j) -> %s", (nombre, esperado) => {
    expect(nombreSeguro(nombre)).toBe(esperado);
  });

  test("Acentos: ASCII en filename y UTF-8 en filename* (RFC 5987)", () => {
    expect(contentDisposition("Contrato Ñuñoa (final)'s*.pdf")).toBe(
      "inline; filename=\"Contrato _u_oa (final)'s*.pdf\"; filename*=UTF-8''Contrato%20%C3%91u%C3%B1oa%20%28final%29%27s%2A.pdf"
    );
  });

  test("Los documentos de Office y los tipos desconocidos se descargan (attachment)", () => {
    expect(contentDisposition("a.docx")).toMatch(/^attachment;/);
    expect(contentDisposition("a.exe")).toMatch(/^attachment;/);
    expect(contentDisposition("a.jpg")).toMatch(/^inline;/);
  });
});

describe("RF-5.2 Cabeceras de la descarga", () => {
  test("Tipo según el nombre, nosniff y Content-Disposition", () => {
    const res = respuestaFalsa();
    cabecerasDescarga(res, "plano.png", FIRMAS.png);
    expect(res.cabeceras).toEqual({
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline; filename=\"plano.png\"; filename*=UTF-8''plano.png",
    });
  });

  test("Sin contenido, se usa el tipo del nombre", () => {
    const res = respuestaFalsa();
    cabecerasDescarga(res, "a.pdf");
    expect(res.cabeceras["Content-Type"]).toBe("application/pdf");
  });

  test("Si el contenido no corresponde al nombre: octet-stream y attachment", () => {
    const res = respuestaFalsa();
    cabecerasDescarga(res, "a.pdf", FIRMAS.exe);
    expect(res.cabeceras["Content-Type"]).toBe("application/octet-stream");
    expect(res.cabeceras["Content-Disposition"]).toMatch(/^attachment; filename="a\.pdf"/);
  });
});
