// PRUEBAS UNITARIAS - Funciones de las invitaciones (ERS v2.0, sección 2.2)
const crypto = require("node:crypto");
const {
  generarToken,
  hashToken,
  tokenConFormatoValido,
  normalizarCorreo,
  fechaDeVencimiento,
  estadoInvitacion,
  enlaceInvitacion,
  tokenAbreviado,
  DIAS_VIGENCIA_POR_DEFECTO,
} = require("../../src/utils/invitaciones");
const { crearInvitacionSchema, documentoInvitacionSchema } = require("../../src/validations/invitaciones");

const AHORA = new Date("2026-06-01T12:00:00Z");
const MANANA = "2026-06-02T12:00:00Z";
const AYER = "2026-05-31T12:00:00Z";

describe("Token de la invitación", () => {
  test("Se genera al azar, con 256 bits en base64url, y cada uno es distinto", () => {
    const a = generarToken();
    const b = generarToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(a).not.toBe(b);
    expect(tokenConFormatoValido(a)).toBe(true);
  });

  test("Se guarda como hash SHA-256 (64 caracteres hexadecimales)", () => {
    expect(hashToken("abc")).toBe(crypto.createHash("sha256").update("abc").digest("hex"));
    expect(hashToken("abc")).toMatch(/^[0-9a-f]{64}$/);
  });

  test.each([undefined, null, 123, "", "corto", "x".repeat(44), "con espacios ".repeat(4).slice(0, 43)])(
    "Formato no válido: %p",
    (token) => expect(tokenConFormatoValido(token)).toBe(false)
  );

  test("En los registros se muestra solo el inicio del token", () => {
    expect(tokenAbreviado("abcdefghijk")).toBe("abcdef…");
  });
});

describe("Correo, vencimiento, estado y enlace", () => {
  test("El correo se compara sin mayúsculas ni espacios", () => {
    expect(normalizarCorreo("  Ana@Prueba.CL ")).toBe("ana@prueba.cl");
    expect(normalizarCorreo(undefined)).toBe("");
  });

  test("Por defecto vence en 7 días", () => {
    expect(DIAS_VIGENCIA_POR_DEFECTO).toBe(7);
    expect(fechaDeVencimiento(undefined, AHORA).toISOString()).toBe("2026-06-08T12:00:00.000Z");
    expect(fechaDeVencimiento(1, AHORA).toISOString()).toBe(MANANA.replace("Z", ".000Z"));
    expect(fechaDeVencimiento().getTime()).toBeGreaterThan(Date.now());
  });

  test.each([
    [{ vence_en: MANANA }, "pendiente"],
    [{ vence_en: MANANA, aceptada_en: AYER }, "aceptada"],
    [{ vence_en: AYER, aceptada_en: AYER }, "vencida"],
    [{ vence_en: MANANA, aceptada_en: AYER, revocada_en: AYER }, "revocada"],
    [{ vence_en: AYER, revocada_en: AYER }, "revocada"],
  ])("Estado de %j -> %s", (invitacion, estado) => {
    expect(estadoInvitacion(invitacion, AHORA)).toBe(estado);
  });

  test("Sin fecha de referencia usa la hora actual", () => {
    expect(estadoInvitacion({ vence_en: new Date(Date.now() + 60000) })).toBe("pendiente");
  });

  test("El enlace apunta a la página /invitacion/<token> del sitio (FRONTEND_URL)", () => {
    const original = process.env.FRONTEND_URL;
    try {
      process.env.FRONTEND_URL = "https://atlas.prueba.cl///";
      expect(enlaceInvitacion("tok")).toBe("https://atlas.prueba.cl/invitacion/tok");
      delete process.env.FRONTEND_URL;
      expect(enlaceInvitacion("tok")).toBe("https://localhost:3351/invitacion/tok");
    } finally {
      if (original === undefined) delete process.env.FRONTEND_URL;
      else process.env.FRONTEND_URL = original;
    }
  });
});

describe("Validaciones (yup)", () => {
  test("Valores por defecto: permiso 'ver' y 7 días", () => {
    expect(crearInvitacionSchema.cast({ correo: " ana@prueba.cl " })).toEqual({
      correo: "ana@prueba.cl",
      permiso: "ver",
      dias_vigencia: 7,
    });
    expect(documentoInvitacionSchema.cast({ token: "t", correo: "a@b.cl" }).modo).toBe("ver");
  });

  test("Acepta permiso de descarga y hasta 30 días; rechaza 31", async () => {
    await expect(
      crearInvitacionSchema.validate({ correo: "a@b.cl", permiso: "descargar", dias_vigencia: "30" })
    ).resolves.toMatchObject({ dias_vigencia: 30 });
    await expect(crearInvitacionSchema.validate({ correo: "a@b.cl", dias_vigencia: 31 })).rejects.toThrow(
      "como máximo 30 días"
    );
  });
});
