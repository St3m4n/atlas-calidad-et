-- NFR-USAB-4: el RUT del cliente ahora se valida con su dígito verificador (en el
-- formulario y en la API). Los dos clientes de ejemplo del dump tenían un dígito
-- verificador inventado y no se podían editar sin corregirlo. Solo cambia esos
-- dos valores exactos (aún en claro: este archivo se aplica antes de que la API
-- cifre los datos pendientes); en una base con datos reales no afecta a nadie.
UPDATE clientes SET rut = '17654321-3' WHERE id = 1 AND rut = '17654321-9';
UPDATE clientes SET rut = '18933456-7' WHERE id = 2 AND rut = '18933456-2';

INSERT INTO esquema_version (version) VALUES ('032-rut-ejemplo-valido') ON CONFLICT DO NOTHING;
