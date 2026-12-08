-- NFR-SEG-3 "Encriptación de datos sensibles en reposo" (Ley N.º 21.719).
-- El RUT, el número de cuenta y el titular de la cuenta del cliente se cifran en
-- la API con AES-256-GCM (BACKEND/src/utils/cifrado.js) antes de guardarlos.
-- La base de datos solo guarda el texto "v1:<iv>:<tag>:<datos>" (base64).
--
-- Este archivo NO cifra: la clave (DATA_ENCRYPTION_KEY) solo la conoce la API y
-- no debe pasar por SQL ni quedar en los registros de PostgreSQL. Los valores que
-- aún están en claro (los del dump de ejemplo o una base anterior) los cifra la
-- API al iniciar, o el script BACKEND/scripts/cifrar-datos-existentes.js.
--
-- Las columnas ya son "text", así que el texto cifrado (más largo) cabe sin
-- cambiar el tipo. Solo se documentan las columnas protegidas.
COMMENT ON COLUMN clientes.rut IS 'Cifrado en la aplicación (AES-256-GCM, formato v1:iv:tag:datos)';
COMMENT ON COLUMN clientes.numero_cuenta IS 'Cifrado en la aplicación (AES-256-GCM, formato v1:iv:tag:datos)';
COMMENT ON COLUMN clientes.titular_cuenta IS 'Cifrado en la aplicación (AES-256-GCM, formato v1:iv:tag:datos)';

INSERT INTO esquema_version (version) VALUES ('031-cifrado-datos-bancarios') ON CONFLICT DO NOTHING;
