// PRUEBAS UNITARIAS - Envío de invitaciones por correo (ERS v2.0, sección 2.5)
// nodemailer se reemplaza por un simulador: no se envía ningún correo real.
jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));

const nodemailer = require("nodemailer");
const { enviarInvitacion, textoInvitacion } = require("../../src/utils/correo");

const TOKEN = "TokenDePrueba_1234567890abcdefghijklmnopqrs";
const DATOS = {
  para: "ana@prueba.cl",
  token: TOKEN,
  enlace: `https://localhost:3351/invitacion/${TOKEN}`,
  tituloContrato: "Arriendo oficina",
  permiso: "descargar",
  venceEn: new Date("2026-06-08T15:00:00Z"),
  invitadoPor: "admin",
};
const VARIABLES = ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"];

let sendMail;

beforeEach(() => {
  for (const v of VARIABLES) delete process.env[v];
  sendMail = jest.fn().mockResolvedValue({});
  nodemailer.createTransport.mockReset().mockReturnValue({ sendMail });
  jest.spyOn(console, "info").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  for (const v of VARIABLES) delete process.env[v];
});

test("Sin SMTP configurado no envía nada y el registro no incluye el token completo", async () => {
  const resultado = await enviarInvitacion(DATOS);
  expect(resultado).toEqual({ enviado: false, motivo: "sin_smtp" });
  expect(nodemailer.createTransport).not.toHaveBeenCalled();
  const registro = console.info.mock.calls[0][0];
  expect(registro).toContain("ana@prueba.cl");
  expect(registro).toContain("TokenD…");
  expect(registro).not.toContain(TOKEN);
});

test("Con SMTP envía el correo con el enlace, usando las variables SMTP_*", async () => {
  Object.assign(process.env, {
    SMTP_HOST: "smtp.prueba.cl",
    SMTP_PORT: "465",
    SMTP_SECURE: "true",
    SMTP_USER: "atlas@prueba.cl",
    SMTP_PASS: "clave-smtp",
  });
  const resultado = await enviarInvitacion(DATOS);
  expect(resultado).toEqual({ enviado: true });
  expect(nodemailer.createTransport).toHaveBeenCalledWith({
    host: "smtp.prueba.cl",
    port: 465,
    secure: true,
    auth: { user: "atlas@prueba.cl", pass: "clave-smtp" },
  });
  const mensaje = sendMail.mock.calls[0][0];
  expect(mensaje).toMatchObject({ from: "atlas@prueba.cl", to: "ana@prueba.cl" });
  expect(mensaje.subject).toContain("Arriendo oficina");
  expect(mensaje.text).toContain(DATOS.enlace);
});

test("Sin usuario SMTP usa el puerto 587, sin autenticación y con el remitente SMTP_FROM", async () => {
  Object.assign(process.env, { SMTP_HOST: "smtp.prueba.cl", SMTP_FROM: "Atlas <no-responder@prueba.cl>" });
  await enviarInvitacion(DATOS);
  expect(nodemailer.createTransport).toHaveBeenCalledWith({
    host: "smtp.prueba.cl",
    port: 587,
    secure: false,
    auth: undefined,
  });
  expect(sendMail.mock.calls[0][0].from).toBe("Atlas <no-responder@prueba.cl>");
});

test("Si el servidor de correo falla, no lanza error y lo informa", async () => {
  process.env.SMTP_HOST = "smtp.prueba.cl";
  sendMail.mockRejectedValue(new Error("conexión rechazada"));
  const resultado = await enviarInvitacion(DATOS);
  expect(resultado).toEqual({ enviado: false, motivo: "error_envio" });
  expect(console.error).toHaveBeenCalled();
});

test("El texto explica el permiso, el enlace y la fecha de vencimiento en palabras simples", () => {
  const texto = textoInvitacion(DATOS);
  expect(texto).toContain("admin te invitó a ver y descargar los documentos");
  expect(texto).toContain(DATOS.enlace);
  expect(texto).toMatch(/vence el 0?8.0?6.2026/);
  expect(textoInvitacion({ ...DATOS, permiso: "otro" })).toContain("te invitó a ver los documentos del");
});
