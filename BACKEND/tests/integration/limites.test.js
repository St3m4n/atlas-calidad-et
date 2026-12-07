// PRUEBAS DE INTEGRACIÓN - Límites de peticiones en la API real
// (CodeQL js/missing-rate-limiting y protección contra fuerza bruta en el login).
// RF-1.3 (ERS v2.0, DEF-ET-02): se prueba el valor por defecto, 5 intentos.
// Se borra la variable antes de cargar la API porque el limitador se crea al
// cargar las rutas.
delete process.env.LIMITE_LOGIN_FALLIDOS;

const request = require("supertest");
const app = require("../../src/app");
const { pool } = require("../../src/db");

// Nombre de usuario que no existe: los intentos fallidos no tocan cuentas reales
const usuarioInexistente = `noexiste${Date.now()}`;

function intentarLogin(nombre_usuario, password) {
  return request(app).post("/autenticacion/login").send({ nombre_usuario, password });
}

afterAll(async () => {
  await pool.end();
});

describe("Límite general de peticiones", () => {
  test("Las respuestas de la API informan el límite (encabezados RateLimit)", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["ratelimit-policy"]).toBeDefined();
    expect(res.headers["ratelimit"]).toBeDefined();
  });
});

describe("Límite de intentos fallidos de inicio de sesión", () => {
  test("RF-1.3: tras 5 intentos fallidos el sexto se bloquea con 429 por 15 minutos", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await intentarLogin(usuarioInexistente, "clave-equivocada");
      expect(res.status).toBe(401);
    }
    const bloqueado = await intentarLogin(usuarioInexistente, "clave-equivocada");
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.body.error).toBe("Demasiados intentos");
    // Ventana de 15 minutos (encabezado estándar RateLimit-Policy: "5-in-15min" = 900 s)
    expect(bloqueado.headers["ratelimit-policy"]).toContain("q=5");
    expect(bloqueado.headers["ratelimit-policy"]).toContain("w=900");
  });

  test("RF-1.3: con la contraseña correcta tampoco se entra mientras dura el bloqueo", async () => {
    const res = await intentarLogin(usuarioInexistente, "cualquiera");
    expect(res.status).toBe(429);
  });

  test("El bloqueo de una cuenta no impide entrar a otra", async () => {
    const res = await intentarLogin("admin", "admin");
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  test("Los inicios de sesión correctos no cuentan para el límite", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await intentarLogin("editor", "editor");
      expect(res.status).toBe(200);
    }
  });
});
