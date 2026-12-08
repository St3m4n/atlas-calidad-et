# Bienvenido/a

Este proyecto fue desarrollado para la asignatura ISY1102 - Calidad y seguridad en el desarrollo de software. En este repositorio se incluye un Frontend y Backend asociados al Caso A de la asignatura llamado "Sistema de Gestión Atlas".

Este software permitirá a usuarios registrados (por empresas) gestionar clientes, contratos y documentos asociados, administrar usuarios y roles internos de la empresa, auditar acciones, y garantizar cumplimiento de normativa de protección de datos y estándares de seguridad. Debe ser accesible desde desktop, tablets y móviles, con especial atención a la usabilidad para adultos mayores.

Este proyecto está pensando para ser utilizado de las siguientes maneras:
 - Podrás inicializar el backend y frontend por separado y según tu lo requieras
 - Podrás efectuar análisis de código estático para frontend y backend.
 - Podrás efectuar análisis de código dinámico al levantar ambos servicios.
 - Utilizar docker en lugar de levantar manualmente cada servicio ya que se incluye una imagen para el proyecto completo que inicializa y configura cada elemento del software construido.
 

## Estructura

Abre el proyecto mediante terminal o editor de código de preferencia Visual Studio Code. El software tiene la siguiente estructura de carpetas y archivos
 
```
root
	|/BACKEND
	|/FRONTEND
	|.env
	|.gitignore
	|docker-compose.yml
	|package.json
	|README.md
```
En el archivo `.env` se definen las variables de entorno que utilizará docker al momento de crear las imágenes, por lo que puedes modificarlas en el caso de tener otros servicios corriendo en tu equipo que utilicen los mismos puertos.

1. JWT_SECRET: llave utilizada para firmar los tokens de sesión. Su valor se define en el archivo .env (ver .env.example) y nunca se publica. Debe ser aleatoria y tener al menos 32 caracteres: sin ella la API no inicia.
2. PORT_POSTGRES: `15433` Puerto expuesto que utilizará tu equipo para permitir acceder a la conexión a la base de datos
3. PORT_FRONTEND: `3351` Puerto **HTTPS** del sitio y de la API (la API va en la ruta `/api`)
4. PORT_FRONTEND_HTTP: `3350` Puerto HTTP que solo redirige a HTTPS (308)
5. PORT_BACKEND: ya no se usa. La API no se publica en claro al equipo: solo se llega a ella por HTTPS a través de nginx (NFR-SEG-1)

## Inicialización con Docker
Abre la terminal y situate en la raíz del proyecto y ejecuta el comando:

1. Ejecuta `docker-compose up -d` para levantar todos los servicios
2. El frontend estará disponible en `https://localhost:3351` (o el puerto configurado en .env). `http://localhost:3350` redirige a HTTPS
3. La API estará disponible en `https://localhost:3351/api` (por ejemplo `https://localhost:3351/api/clientes`) y su documentación Swagger en `https://localhost:3351/api/docs/` (atajo: `https://localhost:3351/docs`)
4. La base de datos estará disponible para conectarse mediante:
	4.1 Host: `localhost`
	4.2 Port: `15433 `(o el configurado en .env)
	4.3 Database: `atlas`
	4.4 Nombre de usuario: `postgres`
	4.5 Contraseña: `postgres`
	4.6 SSL: obligatorio (`sslmode=require` en clientes como DBeaver o psql; en Node `?sslmode=no-verify`). PostgreSQL rechaza conexiones sin TLS

## Comunicaciones cifradas (TLS, NFR-SEG-1)

Todo lo que Atlas publica en el equipo va cifrado con TLS 1.2 o 1.3:

| Qué | Dirección | Notas |
|---|---|---|
| Sitio web | `https://localhost:3351` | nginx sin privilegios, HSTS y cabeceras de seguridad (CSP, Permissions-Policy, etc.) |
| API | `https://localhost:3351/api` | nginx hace de proxy inverso hacia `atlas-backend-et:4000` dentro de la red de Docker |
| Swagger UI | `https://localhost:3351/api/docs/` | |
| HTTP | `http://localhost:3350` | solo redirige a HTTPS (308) |
| API → PostgreSQL | red interna de Docker | TLS verificado (`sslmode=verify-full`); `BACKEND/sql/pg_hba.conf` rechaza conexiones TCP sin TLS |

**Certificados.** Al encender Atlas, el servicio `atlas-certificados` (`certificados/generar-certificados.sh`) crea certificados **autofirmados** en el volumen de Docker `certificados`: uno para nginx (`web/`) y otro para PostgreSQL (`db/`). Las claves privadas no se suben al repositorio ni quedan dentro de las imágenes, y si ya existen no se regeneran. Como son autofirmados, el navegador muestra un aviso la primera vez (en Chrome: "Configuración avanzada" → "Continuar a localhost"); las pruebas lo aceptan con `ignoreHTTPSErrors` (Playwright), `insecureSkipTLSVerify` (k6) y `curl -k`.

**En producción** se reemplazan por certificados emitidos por una autoridad reconocida (por ejemplo Let's Encrypt con certbot): basta con copiar al volumen `certificados` los archivos `web/atlas.crt` (cadena completa) y `web/atlas.key`, y el script los conserva. Para empezar de cero con certificados nuevos: `docker compose down` y `docker volume rm <proyecto>_certificados`.

**Base de datos existente.** Si ya tenías Atlas encendido, la base no cambia; solo hay que reconstruir y volver a encender: `docker compose up -d --build`. Las pruebas de Jest se conectan con `?sslmode=no-verify` (ver `BACKEND/tests/setup-env.js`).

## Análisis de código con SonarQube

SonarQube analiza el código fuente (análisis estático) del BACKEND y del FRONTEND y entrega un informe con **bugs, vulnerabilidades, puntos críticos de seguridad (Security Hotspots) y problemas de mantenibilidad (Code Smells)**. Se ejecuta con Docker en un archivo **independiente** (`docker-compose.sonar.yml`), por lo que no modifica ni afecta el arranque de Atlas.

Requisitos: Docker Desktop abierto, unos 3 GB de RAM libres y el puerto `9000` disponible. El análisis no necesita que Atlas esté encendido.

### Archivos agregados

- `docker-compose.sonar.yml`: define el servidor SonarQube, su propia base de datos PostgreSQL y los dos scanners (backend y frontend).
- `.env.sonar`: configuración de SonarQube (puerto, clave de su base de datos y el token de análisis).
- `BACKEND/sonar-project.properties` y `FRONTEND/sonar-project.properties`: indican qué carpetas analizar y con qué nombre de proyecto.
- `sonar.cmd`: atajo para no escribir los comandos largos de Docker.

### Paso a paso

Abre PowerShell en la carpeta principal del proyecto (donde está `docker-compose.yml`) y sigue en orden:

1. Enciende SonarQube: `.\sonar.cmd up`. La primera vez descarga las imágenes y puede tardar varios minutos. Termina cuando muestra "SonarQube esta listo".
2. Abre `http://localhost:9000` en el navegador. Usuario `admin` y contraseña `admin`; SonarQube te pedirá cambiar la contraseña.
3. Genera un token de análisis: clic en el ícono de tu usuario (arriba a la derecha) → **My Account** → pestaña **Security** → en "Generate Tokens" escribe el nombre `atlas`, tipo **User Token**, elige una expiración y presiona **Generate**. Copia el token (solo se muestra una vez).
4. Abre `.env.sonar` con el Bloc de notas y pega el token en la línea `SONAR_TOKEN=` (sin espacios ni comillas). Guarda el archivo.
5. Ejecuta el análisis: `.\sonar.cmd scan`. Analiza BACKEND y FRONTEND, uno después del otro.
6. Revisa los resultados en `http://localhost:9000/projects`: aparecerán los proyectos **Atlas - Backend (API)** y **Atlas - Frontend (React)**. Entra a cada uno para ver *Issues*, *Security Hotspots* y el estado del *Quality Gate*.

Cada vez que cambies el código y quieras un nuevo informe, basta con repetir `.\sonar.cmd scan`.

### Comandos del atajo

| Comando | Qué hace |
|---|---|
| `.\sonar.cmd up` | Enciende SonarQube y espera a que esté listo |
| `.\sonar.cmd scan` | Analiza BACKEND y FRONTEND |
| `.\sonar.cmd scan-backend` / `scan-frontend` | Analiza solo una de las partes |
| `.\sonar.cmd status` | Muestra si SonarQube está encendido y listo |
| `.\sonar.cmd logs` | Muestra los registros (salir con `Ctrl + C`) |
| `.\sonar.cmd stop` | Apaga SonarQube conservando sus datos |
| `.\sonar.cmd down` | Elimina los contenedores conservando sus datos |
| `.\sonar.cmd reset` | Borra todo: proyectos, resultados y contraseña |

### Sin el atajo (comandos completos)

```
docker compose --env-file .env.sonar -f docker-compose.sonar.yml up -d
docker compose --env-file .env.sonar -f docker-compose.sonar.yml run --rm scanner-backend
docker compose --env-file .env.sonar -f docker-compose.sonar.yml run --rm scanner-frontend
docker compose --env-file .env.sonar -f docker-compose.sonar.yml stop
```

Importante: usa siempre `--env-file .env.sonar`. Si se omite, Docker Compose toma el `.env` de Atlas y mezcla ambos proyectos.

### Notas

- **Puerto ocupado:** cambia `PORT_SONARQUBE` en `.env.sonar` (por ejemplo, a `9001`) y ejecuta `.\sonar.cmd down` y luego `.\sonar.cmd up`.
- **Si SonarQube no inicia o va muy lento:** revisa `.\sonar.cmd logs`. Suele faltar memoria; en Docker Desktop, en *Settings → Resources*, asígnale al menos 4 GB.
- **Seguridad:** el token equivale a una contraseña. No subas `.env.sonar` a Git con un token real dentro. La variable `SONAR_ES_BOOTSTRAP_CHECKS_DISABLE` del compose es solo para uso local; no la uses en un servidor real.
