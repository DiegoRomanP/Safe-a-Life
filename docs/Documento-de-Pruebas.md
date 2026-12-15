# Documento de Pruebas y Reporte de Verificación — Save a Life

> Estado: **Aprobado para entrega** | Última ejecución completa: **14 de diciembre de 2026** | Rama: `feat/cache-docker-security-docs` (`d8e8b88`).

Este documento establece la estrategia, entornos, alcance, herramientas, resultados reales y veredicto global del proceso de aseguramiento de calidad (`QA`) realizado sobre **Save a Life**.

---

## 1. Estrategia y niveles de prueba ejecutados

| Nivel de prueba | Propósito | Herramientas / Frameworks | Entorno de ejecución |
| --- | --- | --- | --- |
| Análisis estático y tipado | Detectar errores de tipos, imports rotos y antipatrones | `tsc --noEmit`, `eslint` | Workspace Node.js 24 (`npm run typecheck`, `npm run lint`) |
| Pruebas unitarias e integración | Verificar dominio puro (`RBC`, Haversine, caché, estado), controladores HTTP, middlewares y componentes React | `Vitest v5.0.5`, `@testing-library/react`, Supertest/stubs en memoria | Workspaces `backend` y `@save-a-life/frontend` |
| Pruebas de seguridad defensiva y borde | Simular vectores de Labs 1–3 y OWASP Top 10; comprobar `X-Edge-Secret`, `HTTPS`, `CSP` y `npm audit` | `Vitest`, `scripts/check-security-headers.mjs`, `npm audit` | Backend Express en modo producción sintético |
| Pruebas de rendimiento (Caché) | Medir aceleración, latencia (`avg`, `p50`, `p95`, `p99`), throughput y ahorro RPC | `backend/scripts/perf-cache-benchmark.ts` (`tsx`) | Proceso Node aislado reproducible |
| Pruebas de contenedor e interfaz E2E | Construir imágenes Docker, comprobar salud, gzip/headers HTTP y renderizar 8 rutas en Chromium | `Docker Compose`, `curl`, `Playwright Chromium` | Stack real local en `127.0.0.1:8080` y `127.0.0.1:3000` |
| Verificación documental | Validar sintaxis Markdown/Mermaid y ausencia de enlaces rotos | `VitePress` (`npm run docs:build`) | Build estático en `docs/.vitepress/dist` |

---

## 2. Resumen ejecutivo de resultados observados

| Comando ejecutado | Alcance | Resultado exacto observado | Duración / Nota |
| --- | --- | --- | --- |
| `npm run typecheck` | `@save-a-life/mock-api`, `@save-a-life/web`, `backend`, `@save-a-life/frontend` | `EXIT 0` — sin errores de tipos | Completo |
| `npm run lint --workspace backend` | Todo `backend/` (`eslint . && tsc --noEmit`) | `EXIT 0` — `0` errores, `0` warnings | Completo |
| `npm run lint --workspace @save-a-life/frontend` | Todo `frontend/` (`eslint . && npm run typecheck`) | `EXIT 0` — `0` errores | Completo |
| `npm run test --workspace backend` | Pruebas backend (dominio, API, caché, seguridad) | `78 passed (78)` / **`887 passed (887)`** | `14.28s` |
| `npm run test --workspace @save-a-life/frontend` | Pruebas UI, roles, formularios, `queryCache`, `a11y` | `57 passed (57)` / **`458 passed (458)`** | `41.43s` |
| `npm test --workspace backend -- src/security/security-verification.test.ts` | 12 módulos Semana 13 Labs 1–3 + OWASP Top 10 | `1 passed (1)` / **`12 passed (12)`** | `1.21s` |
| `npm run check:headers` | Transporte seguro, CSP, CORS, borde Vercel/Express | **`27/27 PASS`** (`Todas las comprobaciones pasan`) | Entorno sintético prod |
| `npm run audit:production` | Vulnerabilidades en dependencias de producción (`--omit=dev`) | **`found 0 vulnerabilities`** (`EXIT 0`) | Registro npm OK |
| `npm run perf:cache` | 300 operaciones con 2% escrituras invalidantes | **`20.36x` speedup**, `95.33%` reducción RPC, `97.28%` hit rate | Determinístico |
| `npm run build` | Compilación de producción en todos los workspaces | `EXIT 0` (`index.js 574.52 kB`, `gzip: 168.60 kB`) | `31s` |
| `docker compose up -d --wait backend frontend` | Orquestación backend + frontend Nginx | Ambos contenedores **`healthy`**, HTTP `200`, `gzip` activo | `~13s` arranque |

---

## 3. Evidencias de ejecución del plan de pruebas

### Bloque de evidencia DP-E1: Verificación de transporte seguro, CSP y dependencias de producción

1. **Descripción (para una persona no técnica):**
   Para comprobar que el servidor rechaza peticiones falsas que intentan saltarse el punto de entrada seguro, que envía todas las protecciones de navegador activas y que ninguna librería externa instalada tiene fallos críticos de seguridad conocidos, ejecutamos dos chequeos automáticos de seguridad de extremo a extremo.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `scripts/check-security-headers.mjs`, `frontend/vercel.json`, `backend/src/app.ts` y árbol de dependencias `package-lock.json`.
   - Comandos ejecutados:
     ```bash
     npm run check:headers
     npm run audit:production
     ```
3. **Captura de pantalla / Imagen:**
   ![Comprobaciones de cabeceras de seguridad y auditoría npm sin vulnerabilidades](./assets/evidencias/ev-06-security-headers-audit.png)
4. **Resultado:**
   - `check:headers`: `27` validaciones aprobadas (`vercel.json` + Express producción: rechazo `403` sin `X-Edge-Secret` o sin `X-Forwarded-Proto: https`, `200` en `/health/live`, CSP estricta, sin `X-Powered-By`, rechazo CSRF/Origin cruzado).
   - `audit:production`: `found 0 vulnerabilities` (código de salida `0`).
5. **Explicación del resultado:**
   Ninguna cabecera defensiva se omite ni siquiera en respuestas de error (`403`/`404`), evitando filtración de tecnologías (`X-Powered-By`) y restringiendo scripts externos desde el navegador.
6. **Comentario:**
   Las pruebas contra PostgreSQL/Supabase real en staging requieren credenciales de proyecto remoto y no se ejecutan contra datos productivos en este entorno académico.
7. **Conclusión:**
   La superficie de transporte HTTP y dependencias de producción cumplen los estándares esperados sin vulnerabilidades conocidas.

### Bloque de evidencia DP-E2: Prueba de operación en vivo dentro de Docker y cabeceras Nginx

1. **Descripción (para una persona no técnica):**
   Levantamos la versión final empaquetada de la aplicación usando Docker (como se desplegaría en un servidor real) y consultamos las direcciones internas para confirmar que responde rápido, comprime los archivos para ahorrar datos y aplica caché en el navegador.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `docker-compose.yml`, `frontend/Dockerfile`, `frontend/nginx.conf`, `backend/Dockerfile`.
   - Comandos ejecutados:
     ```bash
     docker compose config --quiet && docker compose up -d --wait backend frontend
     curl -sI http://127.0.0.1:8080/
     curl -sS http://127.0.0.1:8080/health/live
     curl -sI -H "Accept-Encoding: gzip" http://127.0.0.1:8080/assets/index-Bl4MiaUj.js
     ```
3. **Captura de pantalla / Imagen:**
   ![Estado saludable de contenedores Docker](./assets/evidencias/ev-03-docker-build-ps.png)
   ![Respuestas HTTP, gzip y caché inmutable en Nginx Docker](./assets/evidencias/ev-04-docker-http-headers.png)
4. **Resultado:**
   - Contenedores en ejecución saludable (`healthy`): `proyecto-backend-1` (`90.25 MiB` RAM) y `proyecto-frontend-1` (`15.93 MiB` RAM).
   - `/health/live` respondió `{"data":{"status":"ok"}}`.
   - `/` devolvió `HTTP/1.1 200 OK`, `Cache-Control: no-cache` y CSP completa.
   - `/assets/index-Bl4MiaUj.js` devolvió `Content-Encoding: gzip` y `Cache-Control: public, max-age=31536000, immutable`.
5. **Explicación del resultado:**
   Docker garantiza que el sistema se comporte exactamente igual en cualquier máquina con Nginx comprimiendo paquetes JS/CSS y protegiendo la sesión con cabeceras seguras.
6. **Comentario:**
   Tras capturar todas las evidencias en vivo y las 8 pantallas del navegador, el stack fue apagado limpiamente con `docker compose down`.
7. **Conclusión:**
   Las pruebas de integración de infraestructura y empaquetado resultaron satisfactorias en todos los puntos verificados.
