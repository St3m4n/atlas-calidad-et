// NFR-SEG-3 "Encriptación de datos sensibles en reposo" (Ley N.º 21.719).
// Los datos bancarios y el RUT del cliente se cifran en la API antes de guardarlos
// y se descifran al leerlos para los usuarios autorizados (sesión de la empresa).
// Quien obtenga una copia de la base de datos (respaldo, dump, acceso directo)
// solo ve texto cifrado.
//
// Algoritmo: AES-256-GCM (cifrado autenticado) con el módulo crypto de Node.
// - IV aleatorio de 12 bytes por cada valor: el mismo número de cuenta cifrado dos
//   veces da textos distintos.
// - La etiqueta de autenticación (16 bytes) detecta cualquier alteración.
// - El nombre de la columna va como dato asociado (AAD): un valor cifrado copiado
//   de una columna a otra (por ejemplo, el RUT en el número de cuenta) no se acepta.
// Formato guardado: "v1:<iv>:<tag>:<datos>" en base64. La versión permite cambiar
// de clave o de algoritmo más adelante sin perder los datos ya guardados.
const crypto = require("crypto");

const VERSION = "v1";
const PREFIJO = `${VERSION}:`;
const ALGORITMO = "aes-256-gcm";
const LARGO_IV = 12;
const LARGO_CLAVE = 32;

// Columnas de la tabla clientes que se guardan cifradas
const CAMPOS_CIFRADOS = ["rut", "numero_cuenta", "titular_cuenta"];

// Valores de ejemplo que nunca se aceptan como clave real
const CLAVES_CONOCIDAS = ["escribe-aqui-una-clave-aleatoria-de-32-bytes-en-hex"];

class ErrorCifrado extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorCifrado";
    this.code = "ECIFRADO";
  }
}

// Lee la clave de DATA_ENCRYPTION_KEY: 32 bytes en hexadecimal (64 caracteres) o
// en base64. Igual que JWT_SECRET, si falta o no es válida la API no inicia.
function leerClaveCifrado(valor = process.env.DATA_ENCRYPTION_KEY) {
  const texto = (valor || "").trim();
  let clave = null;
  if (/^[0-9a-fA-F]{64}$/.test(texto)) {
    clave = Buffer.from(texto, "hex");
  } else if (/^[A-Za-z0-9+/]{43}=?$/.test(texto)) {
    clave = Buffer.from(texto, "base64");
  }
  if (!clave || clave.length !== LARGO_CLAVE || CLAVES_CONOCIDAS.includes(texto)) {
    throw new Error(
      "Falta DATA_ENCRYPTION_KEY o no es válida: define en el archivo .env una clave aleatoria de 32 bytes " +
        "en hexadecimal (64 caracteres) o base64 (ver .env.example)"
    );
  }
  return clave;
}

const CLAVE = leerClaveCifrado();

function esCifrado(valor) {
  return typeof valor === "string" && valor.startsWith(PREFIJO);
}

// Cifra un texto. null, undefined y "" quedan igual (no hay dato que proteger).
function cifrar(texto, campo, clave = CLAVE) {
  if (texto === null || texto === undefined || texto === "") return texto;
  const iv = crypto.randomBytes(LARGO_IV);
  const cifrador = crypto.createCipheriv(ALGORITMO, clave, iv);
  cifrador.setAAD(Buffer.from(campo, "utf8"));
  const datos = Buffer.concat([cifrador.update(String(texto), "utf8"), cifrador.final()]);
  const tag = cifrador.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), datos.toString("base64")].join(":");
}

// Descifra un valor guardado. Un valor sin el prefijo "v1:" es un dato antiguo aún
// en claro (antes de ejecutar la migración) y se entrega tal cual. Si el texto
// cifrado fue alterado, o la clave no corresponde, lanza ErrorCifrado.
function descifrar(valor, campo, clave = CLAVE) {
  if (!esCifrado(valor)) return valor;
  const partes = valor.split(":");
  if (partes.length !== 4) throw new ErrorCifrado("El dato cifrado no tiene el formato esperado");
  try {
    const [, iv, tag, datos] = partes.map((p) => Buffer.from(p, "base64"));
    const descifrador = crypto.createDecipheriv(ALGORITMO, clave, iv);
    descifrador.setAAD(Buffer.from(campo, "utf8"));
    descifrador.setAuthTag(tag);
    return Buffer.concat([descifrador.update(datos), descifrador.final()]).toString("utf8");
  } catch {
    throw new ErrorCifrado("El dato cifrado fue alterado o la clave no corresponde");
  }
}

// Copia de los datos de un cliente con los campos protegidos cifrados (para guardar)
function cifrarCliente(datos) {
  const copia = { ...datos };
  for (const campo of CAMPOS_CIFRADOS) copia[campo] = cifrar(copia[campo], campo);
  return copia;
}

// Copia de una fila de clientes con los campos protegidos descifrados (para responder)
function descifrarCliente(fila) {
  if (!fila) return fila;
  const copia = { ...fila };
  for (const campo of CAMPOS_CIFRADOS) copia[campo] = descifrar(copia[campo], campo);
  return copia;
}

// Cifra los valores que aún están en claro en la tabla clientes (dump de ejemplo
// o una base anterior a este cambio). Es idempotente: un valor que ya empieza con
// "v1:" no se vuelve a cifrar. Devuelve cuántos clientes se actualizaron.
// Las consultas son fijas y nombran las columnas de CAMPOS_CIFRADOS en el mismo orden.
const CONSULTA_PENDIENTES = `SELECT id, rut, numero_cuenta, titular_cuenta FROM clientes
  WHERE (rut <> '' AND rut NOT LIKE 'v1:%')
     OR (numero_cuenta <> '' AND numero_cuenta NOT LIKE 'v1:%')
     OR (titular_cuenta <> '' AND titular_cuenta NOT LIKE 'v1:%')`;
const ACTUALIZAR_CIFRADOS = "UPDATE clientes SET rut = $1, numero_cuenta = $2, titular_cuenta = $3 WHERE id = $4";

async function cifrarPendientes(pool) {
  const pendientes = await pool.query(CONSULTA_PENDIENTES);
  for (const fila of pendientes.rows) {
    const valores = CAMPOS_CIFRADOS.map((campo) => (esCifrado(fila[campo]) ? fila[campo] : cifrar(fila[campo], campo)));
    await pool.query(ACTUALIZAR_CIFRADOS, [...valores, fila.id]);
  }
  return pendientes.rows.length;
}

// Se usa al iniciar la API: cifra lo pendiente y deja el resultado en el registro.
// Si falla (por ejemplo, la base aún no responde) la API inicia igual: los datos
// en claro se siguen leyendo y se cifran en el próximo inicio o con el script.
async function cifrarAlIniciar(pool, registro = console) {
  try {
    const cantidad = await cifrarPendientes(pool);
    if (cantidad > 0) registro.log(`NFR-SEG-3: se cifraron los datos de ${cantidad} clientes que estaban en claro`);
    return cantidad;
  } catch (err) {
    registro.error("NFR-SEG-3: no se pudieron cifrar los datos pendientes de los clientes", err);
    return null;
  }
}

module.exports = {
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
};
