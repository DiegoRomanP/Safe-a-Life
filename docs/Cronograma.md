# Cronograma de Ejecución y Entregables — Save a Life

> Estado: **Completado** | Línea base temporal: **14 de diciembre de 2026** | Modalidad: Ejecución continua por hitos y compuertas verificables.

Este cronograma registra las fases planificadas, dependencias, entregables y momentos reales de verificación ejecutados sobre **Save a Life**.

---

## 1. Diagrama temporal de fases

```mermaid
flowchart TD
  H0["Hito 0: Auditoria diff y Merge deploy/demo-bajo-costo -> main (10%)"] --> H1["Hito 1: Cache Backend/Frontend + ADR-010 + perf:cache (25%)"]
  H1 --> H2["Hito 2: Dockerfile Frontend + Nginx + Docker Compose + Healthchecks (20%)"]
  H1 --> H3["Hito 3: Suite Seguridad Labs 1-3 + OWASP Top 10 + Audit (20%)"]
  H2 --> H4["Hito 4: Capturas UI Live + Evidencias PNG + 13 Documentos (20%)"]
  H3 --> H4
  H4 --> H5["Hito 5: Suite Completa, VitePress Build, Code Review y Engram (5%)"]
```

---

## 2. Cronograma detallado de hitos

| Hito / Fase | Actividades clave | Entregables producidos | Criterio de cierre | Estado |
| --- | --- | --- | --- | --- |
| **Fase 0 — Gobierno Git y Base** | Inspección de 91 archivos de `deploy/demo-bajo-costo`, validación de ausencia de secretos, merge a `main` y creación de rama `feat/cache-docker-security-docs`. | Commit `4e6192a`, `.plans/2026-12-14-cache-docker-seguridad-docs.md`, `.docs/README.md`. | Sin secretos en historial y árbol limpio. | Completado |
| **Fase 1 — Sistema de Caché** | Diseño e implementación de `CacheStore` (`LRU + TTL`), decorador `createCachedInstitutionsService`, `queryCache` en frontend, script `perf:cache` y `ADR-010`. | Commit `2d19339`, `ADR-010-estrategia-de-cache.md`, `perf-cache-benchmark.ts`. | Speedup > 5x, tests verdes en backend (`875`) y frontend (`458`). | Completado |
| **Fase 2 — Contenedorización Docker** | Creación de `frontend/nginx.conf`, `frontend/Dockerfile` multi-stage, actualización de `.dockerignore`, `docker-compose.yml` y `.env.docker.example`; levantamiento en vivo. | Commit `aacf290`, imágenes `save-a-life-backend:local` y `save-a-life-frontend:local`. | `docker compose up -d --wait` -> contenedores `healthy` y `HTTP 200` + `gzip`. | Completado |
| **Fase 3 — Seguridad Labs y OWASP** | Revisión de los 3 PDFs de Semana 13 (12 módulos), implementación de pruebas defensivas + validación de cabeceras y `npm audit --omit=dev`. | Commit `d8e8b88`, `backend/src/security/security-verification.test.ts`. | `12/12` Labs PASS, `27/27` headers PASS, `0` vulnerabilidades npm. | Completado |
| **Fase 4 — Evidencias y Documentación** | Captura de 8 pantallas UI reales sobre Docker con Playwright, generación de 7 tarjetas PNG de terminal/gráficas, redacción de 13 documentos y actualización de VitePress. | Carpeta `docs/assets/evidencias/` (15 PNGs) + 13 documentos en `docs/`. | Todos los documentos con 7 bloques explícitos y `docs:build` verde. | Completado |
| **Fase 5 — Validación Final y Cierre** | Ejecución integral de `typecheck`, `lint`, `test` (`1,345` casos), `build`, `check:headers`, `perf:cache`, `docs:build`, code review y registro en Engram. | Reporte final y observaciones persistentes en Engram. | `0` errores, `0` PII/secretos, `0` comentarios nuevos en TS/TSX. | Completado |

---

## 3. Evidencia de cumplimiento temporal y entrega integrada

### Bloque de evidencia CR-E1: Verificación de cierre simultáneo de todas las integraciones del cronograma

1. **Descripción (para una persona no técnica):**
   Para demostrar que todas las etapas del cronograma se cumplieron por completo y dejaron el proyecto funcionando como una sola pieza estable, ejecutamos en conjunto la revisión automática de errores de código, estilo, compilación y pruebas totales al finalizar la fase de desarrollo.
2. **Artefacto y comando evaluado:**
   - Monorepo completo (`backend/`, `frontend/`, `packages/mock-api/`, `apps/web/`, `docs/`).
   - Comandos ejecutados:
     ```bash
     npm run typecheck && npm run lint --workspace backend && npm run lint --workspace @save-a-life/frontend && npm run test --workspace backend && npm run test --workspace @save-a-life/frontend
     ```
3. **Captura de pantalla / Imagen:**
   ![Verificación final de tipos, linting y 1,345 pruebas unitarias](./assets/evidencias/ev-07-full-test-suite.png)
4. **Resultado:**
   - `typecheck`: `PASS` en todos los workspaces.
   - `lint` (`backend` y `@save-a-life/frontend`): `0` errores de ESLint y compilación limpia.
   - Pruebas automatizadas: `887` en backend + `458` en frontend = **`1,345` pruebas aprobadas en `135` archivos**.
   - Tiempo observado en la ejecución de pruebas: `14.28s` (backend) + `41.43s` (frontend).
5. **Explicación del resultado:**
   El cronograma respetó el orden de dependencias: primero se consolidó `main`, luego se implementó caché, encima se empaquetó en Docker y se validó seguridad, finalizando con la suite documental sin dejar hitos a medias.
6. **Comentario:**
   Trabajar con commits atómicos por hito permitió verificar cada etapa en vivo antes de pasar a la siguiente, evitando acumulación de defectos para el final.
7. **Conclusión:**
   El cronograma propuesto se cumplió al 100%, entregando software operativo, medido, asegurado, dockerizado y documentado.
