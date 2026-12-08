// PRUEBAS UNITARIAS - NFR-SEG-3 (utils/cifrado.js)
// AES-256-GCM con IV aleatorio, formato versionado "v1:<iv>:<tag>:<datos>", clave
// obligatoria desde DATA_ENCRYPTION_KEY (como JWT_SECRET) y detección de cualquier
// alteración del texto cifrado.
const crypto = require("crypto");
const {
  CAMPOS_CIFRADOS,
  ErrorCifrado,
  leerClaveCifrado,
  esCifrado,
  cifrar,
  descifrar,
  cifrarCliente,
  descifrarCliente,
  cifrarPendientes,
  cifrarAlIniciar,
} = require("../../src/utils/cifrado");

const CLAVE_ORIGINAL = process.env.DATA_ENCRYPTION_KEY;
const claveHex = () => crypto.randomBytes(32).toString("hex");

// Carga la API desde cero con la clave indicada, sin leer el archivo .env.
function arrancarApiCon(clave) {
  if (clave === undefined) delete process.env.DATA_ENCRYPTION_KEY;
  else process.env.DATA_ENCRYPTION_KEY = clave;
  let error = null;
  jest.isolateModules(() => {
    jest.doMock("dotenv", () => ({ config: () => ({}) }));
    try {
      require("../../src/app");
    } catch (e) {
      error = e;
    }
  });
  return error;
}

afterEach(() => {
  process.env.DATA_ENCRYPTION_KEY = CLAVE_ORIGINAL;
  jest.dontMock("dotenv");
});

describe("NFR-SEG-3 La API no inicia sin una clave de cifrado válida", () => {
  test("Sin DATA_ENCRYPTION_KEY la aplicación no inicia", () => {
    expect(arrancarApiCon(undefined)?.message).toMatch(/DATA_ENCRYPTION_KEY/);
  });

  test.each([
    ["escribe-aqui-una-clave-aleatoria-de-32-bytes-en-hex", "el ejemplo de .env.example"],
    ["abcdef0123456789", "una clave corta"],
    ["z".repeat(64), "64 caracteres que no son hexadecimales"],
    [crypto.randomBytes(16).toString("hex"), "16 bytes en hexadecimal"],
    [crypto.randomBytes(24).toString("base64"), "24 bytes en base64"],
  ])("Con %s (%s) la aplicación no inicia", (clave) => {
    expect(arrancarApiCon(clave)?.message).toMatch(/DATA_ENCRYPTION_KEY/);
  });

  test("Con 32 bytes aleatorios en hexadecimal la aplicación inicia", () => {
    expect(arrancarApiCon(claveHex())).toBeNull();
  });

  test("Con 32 bytes aleatorios en base64 la clave se acepta", () => {
    const clave = crypto.randomBytes(32);
    expect(leerClaveCifrado(clave.toString("base64")).equals(clave)).toBe(true);
  });
});

describe("NFR-SEG-3 Cifrado y descifrado", () => {
  test("Formato versionado v1:<iv>:<tag>:<datos> y el texto original no aparece", () => {
    const cifrado = cifrar("000123456789", "numero_cuenta");
    expect(cifrado).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
    expect(cifrado).not.toContain("000123456789");
    const [, iv, tag] = cifrado.split(":");
    expect(Buffer.from(iv, "base64")).toHaveLength(12);
    expect(Buffer.from(tag, "base64")).toHaveLength(16);
    expect(esCifrado(cifrado)).toBe(true);
  });

  test("Se descifra el mismo valor, también con acentos y ñ", () => {
    for (const valor of ["12.345.678-5", "Íñigo Muñoz Peña"]) {
      expect(descifrar(cifrar(valor, "titular_cuenta"), "titular_cuenta")).toBe(valor);
    }
  });

  test("El mismo valor cifrado dos veces da textos distintos (IV aleatorio)", () => {
    expect(cifrar("123", "numero_cuenta")).not.toBe(cifrar("123", "numero_cuenta"));
  });

  test("null, undefined y vacío no se cifran", () => {
    expect(cifrar(null, "rut")).toBeNull();
    expect(cifrar(undefined, "rut")).toBeUndefined();
    expect(cifrar("", "rut")).toBe("");
    expect(descifrar(null, "rut")).toBeNull();
  });

  test("Un valor antiguo sin prefijo v1: se entrega tal cual (aún no migrado)", () => {
    expect(descifrar("9876543210", "numero_cuenta")).toBe("9876543210");
    expect(esCifrado("9876543210")).toBe(false);
  });
});

describe("NFR-SEG-3 Un texto cifrado alterado se detecta", () => {
  const alterar = (cifrado, parte) => {
    const partes = cifrado.split(":");
    const bytes = Buffer.from(partes[parte], "base64");
    bytes[0] ^= 0x01;
    partes[parte] = bytes.toString("base64");
    return partes.join(":");
  };

  test.each([
    [1, "el IV"],
    [2, "la etiqueta de autenticación"],
    [3, "los datos"],
  ])("Cambiar un bit en la parte %i (%s) lanza ErrorCifrado", (parte) => {
    const alterado = alterar(cifrar("000123456789", "numero_cuenta"), parte);
    expect(() => descifrar(alterado, "numero_cuenta")).toThrow(ErrorCifrado);
  });

  test("Un formato incompleto lanza ErrorCifrado con código ECIFRADO", () => {
    try {
      descifrar("v1:soloUnaParte", "numero_cuenta");
      throw new Error("no lanzó");
    } catch (err) {
      expect(err).toBeInstanceOf(ErrorCifrado);
      expect(err.code).toBe("ECIFRADO");
    }
  });

  test("Un valor cifrado para otra columna no se acepta (dato asociado)", () => {
    const rut = cifrar("12.345.678-5", "rut");
    expect(() => descifrar(rut, "numero_cuenta")).toThrow(ErrorCifrado);
  });

  test("Con otra clave no se puede descifrar", () => {
    const otraClave = crypto.randomBytes(32);
    expect(() => descifrar(cifrar("123", "rut"), "rut", otraClave)).toThrow(ErrorCifrado);
  });
});

describe("NFR-SEG-3 Datos de un cliente", () => {
  const cliente = { id: 1, nombre: "Ana", rut: "11.111.111-1", numero_cuenta: "123", titular_cuenta: "Ana", nombre_banco: "BCI" };

  test("cifrarCliente solo cifra el RUT, el número de cuenta y el titular", () => {
    const cifrado = cifrarCliente(cliente);
    expect(CAMPOS_CIFRADOS).toEqual(["rut", "numero_cuenta", "titular_cuenta"]);
    for (const campo of CAMPOS_CIFRADOS) expect(esCifrado(cifrado[campo])).toBe(true);
    expect(cifrado.nombre).toBe("Ana");
    expect(cifrado.nombre_banco).toBe("BCI");
    expect(cliente.rut).toBe("11.111.111-1"); // no modifica el original
  });

  test("descifrarCliente devuelve los datos originales", () => {
    expect(descifrarCliente(cifrarCliente(cliente))).toEqual(cliente);
    expect(descifrarCliente(undefined)).toBeUndefined();
  });
});

describe("NFR-SEG-3 Migración de valores en claro (cifrarPendientes)", () => {
  test("Cifra solo los campos en claro y deja igual los ya cifrados", async () => {
    const yaCifrado = cifrar("Ana", "titular_cuenta");
    const pool = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [{ id: 7, rut: "11.111.111-1", numero_cuenta: "123", titular_cuenta: yaCifrado }] })
        .mockResolvedValue({ rows: [] }),
    };
    expect(await cifrarPendientes(pool)).toBe(1);
    const [consulta, valores] = pool.query.mock.calls[1];
    expect(consulta).toMatch(/^UPDATE clientes SET rut = \$1, numero_cuenta = \$2, titular_cuenta = \$3 WHERE id = \$4$/);
    expect(descifrar(valores[0], "rut")).toBe("11.111.111-1");
    expect(descifrar(valores[1], "numero_cuenta")).toBe("123");
    expect(valores[2]).toBe(yaCifrado);
    expect(valores[3]).toBe(7);
  });

  test("cifrarAlIniciar informa cuántos clientes cifró", async () => {
    const pool = { query: jest.fn().mockResolvedValueOnce({ rows: [{ id: 1, rut: "1-9", numero_cuenta: null, titular_cuenta: null }] }).mockResolvedValue({ rows: [] }) };
    const registro = { log: jest.fn(), error: jest.fn() };
    expect(await cifrarAlIniciar(pool, registro)).toBe(1);
    expect(registro.log).toHaveBeenCalledWith(expect.stringMatching(/1 clientes/));
  });

  test("cifrarAlIniciar sin pendientes no escribe en el registro", async () => {
    const registro = { log: jest.fn(), error: jest.fn() };
    expect(await cifrarAlIniciar({ query: jest.fn().mockResolvedValue({ rows: [] }) }, registro)).toBe(0);
    expect(registro.log).not.toHaveBeenCalled();
  });

  test("Si la base de datos falla, cifrarAlIniciar lo registra y no detiene la API", async () => {
    const registro = { log: jest.fn(), error: jest.fn() };
    const pool = { query: jest.fn().mockRejectedValue(new Error("sin conexión")) };
    expect(await cifrarAlIniciar(pool, registro)).toBeNull();
    expect(registro.error).toHaveBeenCalled();
  });
});
