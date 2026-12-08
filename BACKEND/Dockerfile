# Imagen base con soporte vigente: Node 20 dejó de recibir actualizaciones
# (fin de soporte 30-04-2026). Node 24 es LTS con soporte hasta abril de 2028.
FROM node:24-alpine

WORKDIR /app

# 1) Primero solo los archivos de dependencias (aprovecha la caché de Docker)
COPY package*.json ./
# --ignore-scripts: no ejecuta los scripts de instalación de las dependencias.
# Ninguna dependencia de producción los necesita: bcryptjs es JavaScript puro
# (sin compilación nativa) y el único script, el de @scarf/scarf
# (swagger-ui-express), solo envía estadísticas de uso.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# 2) Luego el código de la aplicación
COPY src/ ./src/
COPY sql/ ./sql/

# 3) Carpeta de documentos con permisos para el usuario sin privilegios
RUN mkdir -p uploads/contracts && chown -R node:node /app/uploads

# 4) No ejecutar como administrador (root). Se usa el UID/GID numérico del
#    usuario "node" (1000) para que el host pueda resolverlo (Hadolint DL3066)
USER 1000:1000

# 5) El puerto real en que escucha la API
EXPOSE 4000

CMD ["node", "src/app.js"]
