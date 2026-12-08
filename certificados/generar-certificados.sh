#!/bin/sh
# NFR-SEG-1 (TLS obligatorio): genera los certificados autofirmados que usan
# nginx (HTTPS del sitio y de la API) y PostgreSQL (conexión cifrada de la API).
#
# Se ejecuta en el servicio "atlas-certificados" de docker-compose.yml cada vez
# que se enciende Atlas y los guarda en el volumen "certificados". Las claves
# privadas NUNCA se suben al repositorio ni quedan dentro de las imágenes: se
# crean en el equipo donde corre Atlas.
#
# Si los archivos ya existen no se tocan. Así, en producción basta con dejar en
# el volumen un certificado real (por ejemplo de Let's Encrypt) con los mismos
# nombres y este script no lo reemplaza:
#   web/atlas.crt y web/atlas.key      -> nginx (atlas-frontend-et)
#   db/server.crt y db/server.key      -> PostgreSQL (atlas-postgres-et)
set -eu

DESTINO="${DESTINO:-/certs}"
DIAS="${DIAS_CERTIFICADO:-365}"

# Usuarios dentro de los contenedores que leen cada clave privada
UID_NGINX=101      # nginxinc/nginx-unprivileged
UID_POSTGRES=70    # postgres:15-alpine

generar() {
  # $1 carpeta, $2 nombre base, $3 CN, $4 nombres alternativos (SAN)
  carpeta="$DESTINO/$1"
  mkdir -p "$carpeta"
  if [ -s "$carpeta/$2.crt" ] && [ -s "$carpeta/$2.key" ]; then
    echo "Certificado $1/$2 ya existe: se conserva"
    return 0
  fi
  echo "Generando certificado autofirmado $1/$2 ($4)"
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes \
    -days "$DIAS" \
    -subj "/O=Atlas/CN=$3" \
    -addext "subjectAltName=$4" \
    -keyout "$carpeta/$2.key" \
    -out "$carpeta/$2.crt"
}

generar web atlas localhost "DNS:localhost,DNS:atlas-web,IP:127.0.0.1"
generar db server atlas-postgres-et "DNS:atlas-postgres-et,DNS:localhost,IP:127.0.0.1"

# Clave privada legible solo por el usuario de cada servicio (PostgreSQL exige 0600)
chown "$UID_NGINX:$UID_NGINX" "$DESTINO/web/atlas.key"
chown "$UID_POSTGRES:$UID_POSTGRES" "$DESTINO/db/server.key"
chmod 600 "$DESTINO/web/atlas.key" "$DESTINO/db/server.key"
# Los certificados son públicos: la API lee db/server.crt para verificar a PostgreSQL
chmod 644 "$DESTINO/web/atlas.crt" "$DESTINO/db/server.crt"
chmod 755 "$DESTINO" "$DESTINO/web" "$DESTINO/db"

echo "Certificados listos en $DESTINO"
