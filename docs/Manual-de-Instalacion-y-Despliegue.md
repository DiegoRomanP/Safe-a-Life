# Manual de Instalación y Despliegue — Save a Life

> Estado: **Vigente** | Modalidades soportadas: **Docker Compose (producción local unificada)** y **Workspaces Node.js para desarrollo**.

Esta guía describe paso a paso cómo instalar, configurar, construir y desplegar **Save a Life** de forma reproducible sin almacenar secretos reales dentro del repositorio.

---

## 1. Requisitos previos

- **Docker Engine y Docker Compose v2** (para despliegue contenedorizado completo).
- **Node.js `24.19.0`** y **npm `12.0.2`** (para pruebas locales o compilación fuera de Docker).
- Variables de entorno configuradas fuera de Git (partiendo de `.env.docker.example` o `.env.example`).

---

## 2. Despliegue con Docker Compose (Recomendado)

### 2.1 Preparación de variables sintéticas o de entorno
1. Copia la plantilla de ejemplo sin subirla a control de versiones:
   ```bash
   cp .env.docker.example .env.docker
   ```
2. Completa los valores requeridos (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `EDGE_SHARED_SECRET`, `COOKIE_SECRET` / claves de entorno según `backend/src/config/env.ts`, `RESEND_API_KEY` si usas worker).
   > **Nota:** Para pruebas locales sin credenciales externas, usa los valores sintéticos de desarrollo/validación o perfiles de demostración documentados en `.env.docker.example`.

### 2.2 Construcción y arranque de servicios
1. Valida la sintaxis de orquestación:
   ```bash
   docker compose config --quiet
   ```
2. Construye las imágenes (`backend` basado en `node:24.19.0-slim` y `frontend` basado en `nginxinc/nginx-unprivileged:1.27-alpine`):
   ```bash
   docker compose build
   ```
3. Inicia los servicios esperando estado saludable (`healthy`):
   ```bash
   docker compose up -d --wait backend frontend
   ```
   *(Opcional: inicia también el worker de correos cuando dispongas de credenciales de cola y Resend)*:
   ```bash
   docker compose --profile worker up -d
   ```

### 2.3 Puertos y rutas expuestas
- **Portal Web y Proxy API:** `http://127.0.0.1:8080`
- **Healthcheck Backend (liveness):** `http://127.0.0.1:8080/health/live` (y `http://127.0.0.1:3000/health/live`)

---

## 3. Instalación en modo desarrollo local (sin Docker)

```bash
npm ci
npm run typecheck
npm run test
npm run build
```

Para servir localmente los manuales y arquitectura en VitePress:
```bash
npm run docs:dev
```

---

## 4. Evidencias de instalación y despliegue en vivo

### Bloque de evidencia MID-E1: Construcción e inicio saludable del stack Docker

1. **Descripción (para una persona no técnica):**
   Para comprobar que cualquier miembro del equipo o docente puede descargar el proyecto y encender tanto la web como el servidor en pocos segundos usando un solo comando, construimos los contenedores desde cero y medimos que encendieran correctamente y respondieran sanos.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `.dockerignore`.
   - Comandos ejecutados:
     ```bash
     docker compose config --quiet && docker compose build && docker compose up -d --wait backend frontend && docker compose ps
     ```
3. **Captura de pantalla / Imagen:**
   ![Contenedores Docker levantados y verificados con healthcheck](./assets/evidencias/ev-03-docker-build-ps.png)
4. **Resultado:**
   - Imágenes generadas: `save-a-life-frontend:local` (`74.9 MB`) y `save-a-life-backend:local` (`351 MB`).
   - Estado en vivo: `proyecto-backend-1` (`Up ... (healthy)`, puerto `3000`) y `proyecto-frontend-1` (`Up ... (healthy)`, puerto `8080`).
5. **Explicación del resultado:**
   La etapa de compilación TypeScript y Vite ocurre dentro de una imagen intermedia descartable (`multi-stage`), por lo que la imagen final del frontend solo incluye Nginx sin permisos de administrador (`nginx-unprivileged`) y los archivos optimizados en `dist/`.
6. **Comentario:**
   Se corrigió `.dockerignore` para incluir `frontend/` excluyendo `.env*`, `coverage` y `test-results`, asegurando compilación limpia y sin fugas de entorno local.
7. **Conclusión:**
   El despliegue mediante Docker Compose es 100% reproducible, seguro y listo para lanzamiento inmediato.

### Bloque de evidencia MID-E2: Verificación de rutas servidas y cabeceras HTTP post-despliegue

1. **Descripción (para una persona no técnica):**
   Después de encender los contenedores, consultamos directamente las direcciones internas del servidor web para comprobar que entrega la página inicial, el estado de salud del servidor y los archivos comprimidos con todas las cabeceras de seguridad activadas.
2. **Artefacto y comando evaluado:**
   - Endpoints evaluados sobre `http://127.0.0.1:8080`: `/`, `/health/live`, `/assets/index-Bl4MiaUj.js`.
   - Comandos ejecutados:
     ```bash
     curl -sI http://127.0.0.1:8080/
     curl -sS http://127.0.0.1:8080/health/live
     curl -sI -H "Accept-Encoding: gzip" http://127.0.0.1:8080/assets/index-Bl4MiaUj.js
     ```
3. **Captura de pantalla / Imagen:**
   ![Verificación en vivo de rutas y cabeceras HTTP desde contenedor Nginx](./assets/evidencias/ev-04-docker-http-headers.png)
4. **Resultado:**
   - `/` devolvió `HTTP/1.1 200 OK`, `Cache-Control: no-cache`, CSP completa y cabeceras anti-clickjacking/MIME sniffing.
   - `/health/live` devolvió `{"data":{"status":"ok"}}` enrutado desde Nginx hacia `backend:3000`.
   - `/assets/index-Bl4MiaUj.js` devolvió `Content-Encoding: gzip` y `Cache-Control: public, max-age=31536000, immutable`.
5. **Explicación del resultado:**
   El proxy interno de `nginx.conf` conecta el frontend con el backend dentro de la red Docker y protege los endpoints SPA y estáticos con directivas diferenciadas de caché.
6. **Comentario:**
   Para detener el entorno en cualquier momento sin perder datos de configuración local, basta ejecutar `docker compose down`.
7. **Conclusión:**
   La guía de instalación y despliegue está comprobada sobre ejecución real en contenedores saludables.
