// PRUEBAS UNITARIAS - API detrás de nginx (NFR-SEG-1, TLS con proxy inverso)
// Con "trust proxy" los límites por IP deben contar por cliente real (X-Forwarded-For)
// y sin proxy configurado un cliente no puede cambiar su IP con esa cabecera.
const express = require("express");
const request = require("supertest");
const rateLimit = require("express-rate-limit");
const { proxiesDeConfianza } = require("../../src/middleware/limites");

const original = process.env.PROXIES_DE_CONFIANZA;

afterEach(() => {
  if (original === undefined) delete process.env.PROXIES_DE_CONFIANZA;
  else process.env.PROXIES_DE_CONFIANZA = original;
});

function servidor(proxies) {
  const app = express();
  app.set("trust proxy", proxies);
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 1,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      // Sin proxy la cabecera es justamente el intento de falsificación que se prueba
      validate: { xForwardedForHeader: proxies > 0 },
    })
  );
  app.get("/", (req, res) => res.json({ ip: req.ip }));
  return app;
}

test("Por defecto no se confía en ningún proxy; docker-compose fija 1 (nginx)", () => {
  delete process.env.PROXIES_DE_CONFIANZA;
  expect(proxiesDeConfianza()).toBe(0);
  process.env.PROXIES_DE_CONFIANZA = "1";
  expect(proxiesDeConfianza()).toBe(1);
  process.env.PROXIES_DE_CONFIANZA = "no-es-numero";
  expect(proxiesDeConfianza()).toBe(0);
  process.env.PROXIES_DE_CONFIANZA = "-2";
  expect(proxiesDeConfianza()).toBe(0);
});

test("Detrás de nginx el límite por IP cuenta por cliente real (X-Forwarded-For)", async () => {
  const app = servidor(1);
  const primero = await request(app).get("/").set("X-Forwarded-For", "203.0.113.10");
  expect(primero.status).toBe(200);
  expect(primero.body.ip).toBe("203.0.113.10");
  // El mismo cliente supera el límite...
  const repetido = await request(app).get("/").set("X-Forwarded-For", "203.0.113.10");
  expect(repetido.status).toBe(429);
  // ...pero otro cliente detrás del mismo proxy no queda bloqueado
  const otro = await request(app).get("/").set("X-Forwarded-For", "203.0.113.20");
  expect(otro.status).toBe(200);
});

test("Sin proxy configurado, X-Forwarded-For no permite saltarse el límite", async () => {
  const app = servidor(0);
  await request(app).get("/").set("X-Forwarded-For", "203.0.113.10").expect(200);
  const falsificado = await request(app).get("/").set("X-Forwarded-For", "203.0.113.99");
  expect(falsificado.status).toBe(429);
});
