# Planificación de Ingeniería e Integración — Save a Life

> Estado: **Ejecutado y verificado** | Rama base: `main` (`4e6192a`) | Rama de entrega: `feat/cache-docker-security-docs`.

Este documento detalla la estrategia de planificación técnica adoptada para consolidar la rama pública `deploy/demo-bajo-costo` en `main` e incorporar caché, verificación de seguridad (Laboratorios Semana 13 + OWASP Top 10), contenedorización completa con Docker y documentación de ingeniería con evidencia reproducible.

---

## 1. Objetivos y métricas de aceptación del plan

| Objetivo | Entregables principales | Métrica cuantitativa de éxito | Estado |
| --- | --- | --- | --- |
| Consolidar `main` sin filtrar secretos | Auditoría de diff (91 archivos) y merge de `deploy/demo-bajo-costo` | `0` credenciales/PII en diff; `main` en commit `4e6192a` | Cumplido |
| Acelerar cargas mediante caché | `ttl-cache.ts`, `cached-institutions-service.ts`, `query-cache.ts`, `ADR-010`, `nginx.conf` | Speedup >= `5x` y reducción RPC >= `75%` en `npm run perf:cache` | Cumplido (`20.36x`, `95.33%`) |
| Dockerizar stack completo | `frontend/Dockerfile`, `frontend/nginx.conf`, `docker-compose.yml`, `.env.docker.example` | `docker compose up -d --wait` -> `healthy` en backend y frontend | Cumplido (`healthy` en ~13s) |
| Verificar Labs Pentesting Web 1–3 y OWASP Top 10 | `backend/src/security/security-verification.test.ts` + `check:headers` + `audit:production` | `12/12` módulos Labs PASS; `27/27` headers PASS; `0` vulnerabilidades | Cumplido |
| Documentar con evidencia reproducible | 13 documentos técnicos + 15 imágenes PNG en `docs/assets/evidencias/` + índice VitePress | `100%` tests verdes (`1,345`), `docs:build` sin errores ni enlaces rotos | Cumplido |

---

## 2. Estructura de Desglose de Trabajo (Fases y dependencias)

```mermaid
flowchart LR
  F0["Fase 0: Auditoria y Merge a main"] --> F1["Fase 1: Cache Backend, Frontend y Benchmark"]
  F1 --> F2["Fase 2: Dockerizacion y Proxy Nginx"]
  F1 --> F3["Fase 3: Seguridad Labs 1-3 y OWASP Top 10"]
  F2 --> F4["Fase 4: Captura UI Live y Documentacion"]
  F3 --> F4
  F4 --> F5["Fase 5: Verificacion Integral, Docs Build y Code Review"]
```

- **Fase bloqueante inicial (Fase 0):** Todo desarrollo parte desde `main` limpio tras verificar que los cambios de `deploy/demo-bajo-costo` no contienen claves reales ni historial confidencial.
- **Fases paralelizables tras caché (Fases 2 y 3):** La dockerización (`frontend/Dockerfile`, Nginx) y la suite de seguridad (`security-verification.test.ts`) comparten la base de código estabilizada en Fase 1 (`2d19339`), convergiendo antes de las capturas vivas y documentación.
- **Control estricto de alcance:** Se respetó el stack aprobado (`ADR-001`), evitando agregar Redis/Memcached u otros motores externos que rompieran la arquitectura autorizada.

---

## 3. Recursos, roles y compuertas de calidad

| Rol / Agente | Responsabilidad en la ejecución | Compuerta (`Gate`) aplicada |
| --- | --- | --- |
| Planificación (`Neon`) | Definición de fases bloqueantes/paralelas, métricas de éxito y contratos de evidencia. | Plan guardado en `.plans/` y aprobado antes de implementar. |
| Ejecución Backend & Caché | Implementación de `CacheStore`, `createCachedInstitutionsService`, benchmark y suite de seguridad sin comentarios en código nuevo. | `npm run lint --workspace backend`, `typecheck`, `887` pruebas backend aprobadas. |
| Ejecución Frontend & Docker | `queryCache`, `nginx.conf`, multi-stage `Dockerfile` no privilegiado y capturas Playwright. | `npm run lint --workspace @save-a-life/frontend`, `458` pruebas frontend aprobadas, contenedores `healthy`. |
| Revisión y Documentación | Generación de evidencias gráficas, redacción de 13 documentos con los 7 bloques exigidos y compilación VitePress. | `npm run docs:build`, `check:headers`, `audit:production`, inspección de `git diff main..HEAD`. |

---

## 4. Gestión de cambios y control de ramas

### Bloque de evidencia PL-E1: Integración segura de `deploy/demo-bajo-costo` hacia `main` y commits atómicos

1. **Descripción (para una persona no técnica):**
   Antes de construir mejoras nuevas, revisamos todos los archivos públicos de la rama de demostración para asegurar que no hubiera contraseñas ni datos sensibles ocultos, los unimos ordenadamente a la rama principal (`main`) y abrimos una nueva rama de trabajo limpia para guardar cada avance por separado.
2. **Artefacto y comando evaluado:**
   - Historial Git del repositorio en ramas `deploy/demo-bajo-costo`, `main` y `feat/cache-docker-security-docs`.
   - Comando ejecutado:
     ```bash
     git log --oneline --graph -n 8
     ```
3. **Captura de pantalla / Imagen:**
   ![Grafo de commits tras merge a main y desarrollo por fases](./assets/evidencias/ev-01-git-merge-main.png)
4. **Resultado:**
   - Merge commit en `main`: `4e6192a` (`merge: integrate public demo changes from deploy/demo-bajo-costo`).
   - Commits atómicos posteriores sobre `feat/cache-docker-security-docs`:
     - `2d19339` (`feat(cache): add bounded TTL cache for institutional reads and benchmark`).
     - `aacf290` (`build(docker): add frontend Dockerfile, nginx config and docker-compose stack`).
     - `d8e8b88` (`test(security): add defensive security verification suite for labs 1-3 and OWASP Top 10`).
5. **Explicación del resultado:**
   Cada capacidad nueva quedó aislada en un commit siguiendo *Conventional Commits*, facilitando revertir o auditar de forma independiente la caché, los contenedores o las pruebas de seguridad sin mezclar archivos no relacionados.
6. **Comentario:**
   El archivo preexistente sin seguimiento `docs/patrones-por-implementar.md` se mantuvo intacto y fuera de los commits para preservar estrictamente el límite del alcance aprobado.
7. **Conclusión:**
   La planificación y disciplina de control de versiones permitieron evolucionar el proyecto desde `main` con trazabilidad completa y cero regresiones.
