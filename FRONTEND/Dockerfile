# Etapa 1: Construcción (Node 24 LTS; Node 20 quedó sin soporte el 30-04-2026)
FROM node:24 AS builder

WORKDIR /app

# NFR-SEG-1: el sitio llama a la API por la ruta relativa /api del mismo origen
# HTTPS; nginx la reenvía a atlas-backend-et (ver nginx/default.conf.template)
ARG VITE_API_URL=/api

COPY package*.json ./

# Instala exactamente las versiones del package-lock.json, ya revisadas (npm audit) y
# con al menos dos semanas de publicadas. Antes se borraba el lockfile y npm install
# tomaba en cada construcción la versión más reciente de cada paquete.
# El lockfile incluye los binarios de Linux de rollup y esbuild.
# --ignore-scripts: no ejecuta los scripts de instalación de las dependencias
RUN npm ci --ignore-scripts

# .dockerignore deja fuera node_modules, dist y .env de la carpeta local
COPY . .

ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# Etapa 2: Producción
# nginx sin privilegios (SonarQube docker:S6471): la imagen nginx-unprivileged
# corre como el usuario nginx (UID 101) y escucha en puertos mayores a 1024.
FROM nginxinc/nginx-unprivileged:1.31-alpine

# Puerto HTTPS publicado en el equipo anfitrión (para redirigir HTTP -> HTTPS)
# y dirección interna de la API; docker-compose.yml los entrega al encender
ENV PUERTO_HTTPS_PUBLICO=443 \
    API_UPSTREAM=atlas-backend-et:4000

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/cabeceras-seguridad.conf /etc/nginx/snippets/cabeceras-seguridad.conf

# El certificado y su clave NO van en la imagen: los genera el servicio
# atlas-certificados en un volumen que se monta en /etc/nginx/certs
# UID/GID numérico del usuario nginx (101) para que el host pueda resolverlo
# (Hadolint 2.15 DL3066)
USER 101:101

EXPOSE 8080 8443

CMD ["nginx", "-g", "daemon off;"]
