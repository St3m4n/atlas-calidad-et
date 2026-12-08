// PRUEBAS DE INTEGRACIÓN - RF-1.2, interfaz 3.1.2 y NFR-SEG-9 (ERS v2.0)
// Cierre de sesión con revocación, token de acceso de corta vigencia, refresh token
// con rotación y detección de reutilización, y alertas de seguridad en la auditoría.
// Las cuentas que necesitan cambios (contraseña, bloqueo) son de una empresa creada
// para la prueba y se borran al final; admin y editor solo se usan para iniciar sesión.
delete process.env.LIMITE_LOGIN_FALLIDOS;

const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../../src/app");
const { pool } = require("../../src/db");
const { conToken, registrarOtraEmpresa, borrarOtraEmpresa } = require("../apoyo");

const SUFIJO = Date.now();
let otra;
const usuariosExtra = [];

const login = (nombre_usuario, password) =>
  request(app).post("/autenticacion/login").send({ nombre_usuario, password });
const refrescar = (refreshToken) => request(app).post("/autenticacion/refresh").send({ refreshToken });
const cerrarSesion = (token, cuerpo = {}) => {
  const solicitud = request(app).post("/autenticacion/logout");
  if (token) solicitud.set(conToken(token));
  return solicitud.send(cuerpo);
};
const consultar = (token) => request(app).get("/clientes").set(conToken(token));

// Filas de auditoría de un usuario cuya acción empieza con el prefijo indicado
async function auditoriaDe(usuario, prefijo) {
  const { rows } = await pool.query(
    "SELECT accion FROM auditoria WHERE usuario_id = $1 AND accion LIKE $2 ORDER BY id DESC",
    [usuario, `${prefijo}%`]
  );
  return rows.map((fila) => fila.accion);
}

// ACCESO_DENEGADO de las rutas que revisan el rol por su cuenta se guarda al
// terminar la respuesta: se espera un momento a que aparezca
async function esperarAuditoria(usuario, prefijo, cantidadMinima) {
  for (let intento = 0; intento < 20; intento++) {
    const filas = await auditoriaDe(usuario, prefijo);
    if (filas.length >= cantidadMinima) return filas;
    await new Promise((listo) => setTimeout(listo, 50));
  }
  return auditoriaDe(usuario, prefijo);
}

beforeAll(async () => {
  otra = await registrarOtraEmpresa("ses");
  otra.nombre = jwt.decode(otra.token).nombreUsuario;
});

afterAll(async () => {
  for (const id of usuariosExtra) {
    await pool.query("DELETE FROM empresa_usuarios WHERE usuario_id = $1", [id]);
    await pool.query("DELETE FROM usuarios WHERE id = $1", [id]);
  }
  await borrarOtraEmpresa(otra);
  await pool.end();
});

describe("Inicio de sesión: token de acceso corto + refresh token", () => {
  test("El login entrega token de acceso de 15 minutos con jti y sid, y un refresh token opaco", async () => {
    const res = await login("admin", "admin");
    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      expect.objectContaining({ tokenType: "Bearer", expiresIn: 900, token: expect.any(String) })
    );
    const datos = jwt.decode(res.body.token);
    expect(datos.exp - datos.iat).toBe(900);
    expect(datos.jti).toEqual(expect.any(String));
    expect(datos.sid).toBeDefined();
    // 32 bytes aleatorios en base64url, sin estructura JWT
    expect(res.body.refreshToken).toMatch(/^[\w-]{43}$/);
  });

  test("En la base de datos el refresh token solo queda como hash SHA-256", async () => {
    const res = await login("admin", "admin");
    const { sid } = jwt.decode(res.body.token);
    const { rows } = await pool.query("SELECT hash FROM tokens_refresco WHERE sesion_id = $1", [sid]);
    expect(rows).toHaveLength(1);
    expect(rows[0].hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].hash).not.toBe(res.body.refreshToken);
    const sesion = await pool.query("SELECT expira_en - creada_en AS duracion FROM sesiones WHERE id = $1", [sid]);
    expect(sesion.rows[0].duracion.hours).toBe(8);
  });

  test("Un token de acceso vencido -> 401", async () => {
    const res = await login("admin", "admin");
    const datos = jwt.decode(res.body.token);
    const vencido = jwt.sign(
      { ...datos, iat: Math.floor(Date.now() / 1000) - 3600, exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.JWT_SECRET
    );
    expect((await consultar(res.body.token)).status).toBe(200);
    expect((await consultar(vencido)).status).toBe(401);
  });
});

describe("Refresh token: rotación y detección de reutilización", () => {
  test("El refresh entrega un token nuevo de la misma sesión y rota el refresh token", async () => {
    const inicio = await login("admin", "admin");
    const renovado = await refrescar(inicio.body.refreshToken);
    expect(renovado.status).toBe(200);
    expect(renovado.body.refreshToken).not.toBe(inicio.body.refreshToken);
    expect(jwt.decode(renovado.body.token).sid).toBe(jwt.decode(inicio.body.token).sid);
    expect(jwt.decode(renovado.body.token).jti).not.toBe(jwt.decode(inicio.body.token).jti);
    expect((await consultar(renovado.body.token)).status).toBe(200);
    // El nuevo refresh token sigue sirviendo una vez más
    expect((await refrescar(renovado.body.refreshToken)).status).toBe(200);
  });

  test("Reutilizar un refresh token ya rotado -> 401, revoca toda la sesión y queda la alerta", async () => {
    const inicio = await login("editor", "editor");
    const renovado = await refrescar(inicio.body.refreshToken);
    expect(renovado.status).toBe(200);

    const reuso = await refrescar(inicio.body.refreshToken);
    expect(reuso.status).toBe(401);

    // La sesión entera queda cerrada: el refresh vigente y el token de acceso ya no sirven
    expect((await refrescar(renovado.body.refreshToken)).status).toBe(401);
    expect((await consultar(renovado.body.token)).status).toBe(401);
    const { sid } = jwt.decode(inicio.body.token);
    const { rows } = await pool.query("SELECT motivo_revocacion FROM sesiones WHERE id = $1", [sid]);
    expect(rows[0].motivo_revocacion).toBe("REUTILIZACION_REFRESH");
    expect((await auditoriaDe("editor", "REUTILIZACION_REFRESH"))[0]).toMatch(`sesión ${sid} revocada`);
  });

  test("Refresh token inventado -> 401; sin refresh token -> 400", async () => {
    expect((await refrescar("no-es-un-refresh-token-valido")).status).toBe(401);
    expect((await request(app).post("/autenticacion/refresh").send({})).status).toBe(400);
  });
});

describe("RF-1.2 Cierre de sesión con revocación", () => {
  test("Tras el logout, el mismo token de acceso y el refresh token -> 401", async () => {
    const inicio = await login("admin", "admin");
    expect((await consultar(inicio.body.token)).status).toBe(200);

    const salida = await cerrarSesion(inicio.body.token);
    expect(salida.status).toBe(204);

    const despues = await consultar(inicio.body.token);
    expect(despues.status).toBe(401);
    expect(despues.body.glosa).toMatch(/sesión fue cerrada/);
    expect((await refrescar(inicio.body.refreshToken)).status).toBe(401);
    const { sid } = jwt.decode(inicio.body.token);
    expect((await auditoriaDe("admin", "LOGOUT"))[0]).toMatch(`sesión ${sid}`);
  });

  test("Cerrar sesión dos veces no falla ni repite la alerta", async () => {
    const inicio = await login("admin", "admin");
    const { sid } = jwt.decode(inicio.body.token);
    expect((await cerrarSesion(inicio.body.token)).status).toBe(204);
    expect((await cerrarSesion(inicio.body.token)).status).toBe(204);
    const filas = await auditoriaDe("admin", "LOGOUT");
    expect(filas.filter((accion) => accion.includes(`sesión ${sid},`))).toHaveLength(1);
  });

  test("Con el token de acceso vencido se puede cerrar sesión enviando el refresh token", async () => {
    const inicio = await login("admin", "admin");
    const salida = await cerrarSesion(null, { refreshToken: inicio.body.refreshToken });
    expect(salida.status).toBe(204);
    expect((await consultar(inicio.body.token)).status).toBe(401);
  });

  test("Logout sin token ni refresh token válido -> 401", async () => {
    expect((await cerrarSesion(null)).status).toBe(401);
    expect((await cerrarSesion("token-falso", { refreshToken: "otro-falso" })).status).toBe(401);
  });

  test("Cambiar la contraseña cierra las otras sesiones del usuario, pero no la de quien la cambia", async () => {
    const clave = "ClaveEmpresaB1!";
    const sesionA = await login(otra.nombre, clave);
    const sesionB = await login(otra.nombre, clave);
    const { usuarioId } = jwt.decode(sesionA.body.token);

    const cambio = await request(app)
      .put(`/usuarios/${usuarioId}`)
      .set(conToken(sesionA.body.token))
      .send({ contrasena_hash: "ClaveNuevaB2#" });
    expect(cambio.status).toBe(200);

    expect((await consultar(sesionA.body.token)).status).toBe(200);
    expect((await consultar(sesionB.body.token)).status).toBe(401);
    expect((await refrescar(sesionB.body.refreshToken)).status).toBe(401);
    expect((await auditoriaDe(otra.nombre, "SESION_REVOCADA"))[0]).toMatch("CAMBIO_CONTRASENA");
    otra.token = sesionA.body.token;
  });

  test("Quitar a un usuario de la empresa cierra sus sesiones; eliminarlo también", async () => {
    const nombre = `sesext${SUFIJO}`;
    const creado = await request(app)
      .post("/empresa-usuarios")
      .set(conToken(otra.token))
      .send({ nombre_usuario: nombre, contrasena_hash: "ClaveExtra123!", correo: `${nombre}@prueba.cl`, rol_id: 2 });
    expect(creado.status).toBe(201);
    usuariosExtra.push(creado.body.usuario_id);

    const sesion = await login(nombre, "ClaveExtra123!");
    expect((await consultar(sesion.body.token)).status).toBe(200);
    const quitar = await request(app).delete(`/empresa-usuarios/${creado.body.id}`).set(conToken(otra.token));
    expect(quitar.status).toBe(200);
    expect((await consultar(sesion.body.token)).status).toBe(401);
    expect((await auditoriaDe(otra.nombre, "SESION_REVOCADA"))[0]).toMatch("SALIDA_DE_LA_EMPRESA");

    // Eliminar la cuenta borra sus sesiones (ON DELETE CASCADE)
    await pool.query("DELETE FROM usuarios WHERE id = $1", [creado.body.usuario_id]);
    const { rows } = await pool.query("SELECT 1 FROM sesiones WHERE usuario_id = $1", [creado.body.usuario_id]);
    expect(rows).toHaveLength(0);
  });
});

describe("Alertas de seguridad en la auditoría", () => {
  test("LOGIN_FALLIDO de un usuario existente: queda con su IP, sin la contraseña, y lo ve su empresa", async () => {
    const res = await login(otra.nombre, "clave-equivocada-123");
    expect(res.status).toBe(401);
    const [alerta] = await auditoriaDe(otra.nombre, "LOGIN_FALLIDO");
    expect(alerta).toMatch(/^LOGIN_FALLIDO: contraseña incorrecta \(IP .+\)$/);
    expect(alerta).not.toMatch("clave-equivocada-123");

    const pantalla = await request(app).get("/auditoria").set(conToken(otra.token));
    expect(pantalla.body.map((fila) => fila.accion)).toContain(alerta);
  });

  test("LOGIN_FALLIDO de un usuario inexistente: se registra, pero ninguna empresa lo ve", async () => {
    const fantasma = `fantasma${SUFIJO}`;
    expect((await login(fantasma, "lo-que-sea")).status).toBe(401);
    expect((await auditoriaDe(fantasma, "LOGIN_FALLIDO"))[0]).toMatch("usuario inexistente");
    const pantalla = await request(app).get("/auditoria").set(conToken(otra.token));
    expect(pantalla.body.some((fila) => fila.usuario_id === fantasma)).toBe(false);
  });

  test("BLOQUEO_LOGIN al llegar al límite de RF-1.3, una sola vez por bloqueo", async () => {
    for (let i = 0; i < 4; i++) expect((await login(otra.nombre, "otra-clave-mala")).status).toBe(401);
    // (ya hubo 1 intento fallido de esta cuenta en la prueba anterior de LOGIN_FALLIDO)
    expect((await login(otra.nombre, "otra-clave-mala")).status).toBe(429);
    expect((await login(otra.nombre, "otra-clave-mala")).status).toBe(429);
    const bloqueos = await auditoriaDe(otra.nombre, "BLOQUEO_LOGIN");
    expect(bloqueos).toHaveLength(1);
    expect(bloqueos[0]).toMatch(/^BLOQUEO_LOGIN: 5 intentos fallidos; inicio de sesión bloqueado 15 minutos \(IP .+\)$/);
  });

  test("ACCESO_DENEGADO cuando un editor intenta una acción de administrador (requireAdmin)", async () => {
    const editor = (await login("editor", "editor")).body.token;
    const antes = (await auditoriaDe("editor", "ACCESO_DENEGADO")).length;
    const res = await request(app).delete("/usuarios/999999").set(conToken(editor));
    expect(res.status).toBe(403);
    const filas = await auditoriaDe("editor", "ACCESO_DENEGADO");
    expect(filas).toHaveLength(antes + 1);
    expect(filas[0]).toMatch(/^ACCESO_DENEGADO: DELETE \/usuarios\/999999 \(rol editor, IP .+\) requiere rol administrador$/);
  });

  test("ACCESO_DENEGADO cuando una ruta rechaza por rol con 403 (editor editando a otro usuario)", async () => {
    const editor = (await login("editor", "editor")).body.token;
    const antes = (await auditoriaDe("editor", "ACCESO_DENEGADO: PUT")).length;
    const res = await request(app).put("/usuarios/1").set(conToken(editor)).send({ correo: "x@prueba.cl" });
    expect(res.status).toBe(403);
    const filas = await esperarAuditoria("editor", "ACCESO_DENEGADO: PUT", antes + 1);
    expect(filas[0]).toMatch(/^ACCESO_DENEGADO: PUT \/usuarios\/1 \(rol editor, IP .+\) respondió 403$/);
  });
});
