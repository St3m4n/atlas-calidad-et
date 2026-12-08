// PRUEBAS DE INTEGRACIÓN - NFR-SEG-3 "Encriptación de datos sensibles en reposo"
// Antes el RUT, el número de cuenta y el titular de la cuenta se guardaban en
// claro: cualquiera con una copia de la base de datos los leía. Ahora la API los
// cifra con AES-256-GCM antes de guardarlos y los descifra al responder a un
// usuario con sesión de la empresa.
const request = require("supertest");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const { cifrarPendientes, esCifrado } = require("../../src/utils/cifrado");
const { conToken, iniciarSesion, clienteDePrueba } = require("../apoyo");

const SUFIJO = Date.now();
const FORMATO_V1 = /^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/;
const idsCreados = [];
let token;
let datos;
let creado;

const enLaTabla = async (id) =>
  (await pool.query("SELECT rut, numero_cuenta, titular_cuenta, nombre_banco FROM clientes WHERE id = $1", [id])).rows[0];

beforeAll(async () => {
  token = await iniciarSesion("admin", "admin");
  datos = { ...clienteDePrueba(`Cliente NFR-SEG-3 ${SUFIJO}`), numero_cuenta: "000123456789", titular_cuenta: "Ana Pérez Soto" };
  creado = await request(app).post("/clientes").set(conToken(token)).send(datos);
  idsCreados.push(creado.body.id);
});

afterAll(async () => {
  await pool.query("DELETE FROM clientes WHERE id = ANY($1::bigint[])", [idsCreados]);
  await pool.end();
});

describe("NFR-SEG-3 En la tabla quedan cifrados, la API los entrega descifrados", () => {
  test("La tabla guarda 'v1:...' y no el número de cuenta, el RUT ni el titular en claro", async () => {
    expect(creado.status).toBe(201);
    const fila = await enLaTabla(creado.body.id);
    for (const campo of ["rut", "numero_cuenta", "titular_cuenta"]) {
      expect(fila[campo]).toMatch(FORMATO_V1);
      expect(fila[campo]).not.toContain(datos[campo]);
    }
    // el nombre del banco no identifica a la persona y queda legible
    expect(fila.nombre_banco).toBe(datos.nombre_banco);
  });

  test("La respuesta del alta, el detalle, el listado y la búsqueda traen los valores descifrados", async () => {
    const esperado = { rut: datos.rut, numero_cuenta: datos.numero_cuenta, titular_cuenta: datos.titular_cuenta };
    expect(creado.body).toMatchObject(esperado);
    const detalle = await request(app).get(`/clientes/${creado.body.id}`).set(conToken(token));
    expect(detalle.body).toMatchObject(esperado);
    const lista = await request(app).get("/clientes").set(conToken(token));
    expect(lista.body.find((c) => c.id === creado.body.id)).toMatchObject(esperado);
    const busqueda = await request(app).get(`/clientes/search?name=NFR-SEG-3 ${SUFIJO}`).set(conToken(token));
    expect(busqueda.body[0]).toMatchObject(esperado);
  });

  test("El mismo número cifrado dos veces da textos distintos (IV aleatorio)", async () => {
    const otro = await request(app)
      .post("/clientes")
      .set(conToken(token))
      .send({ ...clienteDePrueba(`Cliente NFR-SEG-3 b ${SUFIJO}`), numero_cuenta: datos.numero_cuenta });
    idsCreados.push(otro.body.id);
    const [a, b] = [await enLaTabla(creado.body.id), await enLaTabla(otro.body.id)];
    expect(a.numero_cuenta).not.toBe(b.numero_cuenta);
  });

  test("Al editar, el nuevo número de cuenta también queda cifrado", async () => {
    const editado = { ...clienteDePrueba(`Cliente NFR-SEG-3 ${SUFIJO}`), numero_cuenta: "999888777" };
    const res = await request(app).put(`/clientes/${creado.body.id}`).set(conToken(token)).send(editado);
    expect(res.status).toBe(200);
    expect(res.body.numero_cuenta).toBe("999888777");
    const fila = await enLaTabla(creado.body.id);
    expect(fila.numero_cuenta).toMatch(FORMATO_V1);
    expect(fila.numero_cuenta).not.toContain("999888777");
  });
});

describe("NFR-SEG-3 Manipular el texto cifrado produce un error controlado", () => {
  let id;
  beforeAll(async () => {
    const res = await request(app)
      .post("/clientes")
      .set(conToken(token))
      .send(clienteDePrueba(`Cliente NFR-SEG-3 alterado ${SUFIJO}`));
    id = res.body.id;
    idsCreados.push(id);
    const { numero_cuenta: cifrado } = await enLaTabla(id);
    const partes = cifrado.split(":");
    const datosAlterados = Buffer.from(partes[3], "base64");
    datosAlterados[0] ^= 0xff;
    partes[3] = datosAlterados.toString("base64");
    await pool.query("UPDATE clientes SET numero_cuenta = $1 WHERE id = $2", [partes.join(":"), id]);
  });

  test("GET /clientes/:id -> 500 con un mensaje claro y sin el dato ni detalles internos", async () => {
    const res = await request(app).get(`/clientes/${id}`).set(conToken(token));
    expect(res.status).toBe(500);
    expect(res.body.error).toBe("Error al obtener cliente");
    expect(res.body.glosa).toMatch(/verificación de integridad/);
    expect(JSON.stringify(res.body)).not.toMatch(/v1:|numero_cuenta|at \S+\.js/);
  });

  test("Un texto cifrado copiado de otra columna tampoco se acepta (dato asociado)", async () => {
    const { rut } = await enLaTabla(id);
    await pool.query("UPDATE clientes SET numero_cuenta = $1 WHERE id = $2", [rut, id]);
    const res = await request(app).get(`/clientes/${id}`).set(conToken(token));
    expect(res.status).toBe(500);
    // deja el cliente legible otra vez para no afectar el listado de otras pruebas
    await pool.query("DELETE FROM clientes WHERE id = $1", [id]);
  });
});

describe("NFR-SEG-3 Migración de los datos que estaban en claro", () => {
  // cifrarPendientes recorre toda la tabla: los clientes del dump que siguen en
  // claro se guardan antes y se restauran al final, porque la clave de las pruebas
  // es aleatoria y no se podrían leer en la próxima ejecución.
  let enClaroAntes = [];
  beforeAll(async () => {
    enClaroAntes = (
      await pool.query("SELECT id, rut, numero_cuenta, titular_cuenta FROM clientes WHERE numero_cuenta NOT LIKE 'v1:%' OR rut NOT LIKE 'v1:%' OR titular_cuenta NOT LIKE 'v1:%'")
    ).rows;
  });
  afterAll(async () => {
    for (const f of enClaroAntes) {
      await pool.query("UPDATE clientes SET rut = $1, numero_cuenta = $2, titular_cuenta = $3 WHERE id = $4", [
        f.rut,
        f.numero_cuenta,
        f.titular_cuenta,
        f.id,
      ]);
    }
  });

  test("cifrarPendientes cifra los valores en claro y es idempotente", async () => {
    const res = await request(app)
      .post("/clientes")
      .set(conToken(token))
      .send(clienteDePrueba(`Cliente NFR-SEG-3 antiguo ${SUFIJO}`));
    const id = res.body.id;
    idsCreados.push(id);
    // simula un cliente guardado antes del cifrado
    await pool.query("UPDATE clientes SET rut = '11111111-1', numero_cuenta = '123456', titular_cuenta = '' WHERE id = $1", [id]);
    const legible = await request(app).get(`/clientes/${id}`).set(conToken(token));
    expect(legible.body.numero_cuenta).toBe("123456");

    expect(await cifrarPendientes(pool)).toBeGreaterThanOrEqual(1);
    const fila = await enLaTabla(id);
    expect(esCifrado(fila.rut)).toBe(true);
    expect(esCifrado(fila.numero_cuenta)).toBe(true);
    expect(fila.titular_cuenta).toBe("");

    expect(await cifrarPendientes(pool)).toBe(0);
    expect(await enLaTabla(id)).toEqual(fila);
    const despues = await request(app).get(`/clientes/${id}`).set(conToken(token));
    expect(despues.body).toMatchObject({ rut: "11111111-1", numero_cuenta: "123456" });
  });
});
