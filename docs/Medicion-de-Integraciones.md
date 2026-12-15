# Medición Cuantitativa de Nuevas Integraciones — Save a Life

> Estado: **Medido y verificado** | Fecha de corte: **14 de diciembre de 2026** | Rama: `feat/cache-docker-security-docs`.

Este documento registra todas las métricas objetivas recopiladas después de incorporar las nuevas capacidades solicitadas al proyecto: **caché backend/frontend (`ADR-010`)**, **caché HTTP y compresión en Nginx**, **contenedorización Docker** y **verificación de seguridad automatizada**.

---

## 1. Tabla comparativa global de impacto

| Integración / Capacidad | Métrica evaluada | Línea base (sin integración) | Con integración aplicada | Variación neta |
| --- | --- | --- | --- | --- |
| Caché Backend `LRU + TTL` (300 ops, 2% writes) | Duración total (ms) | `5,529.75 ms` | `271.62 ms` | **`-95.09%` (`20.36x` más rápido)** |
| Caché Backend `LRU + TTL` | Latencia promedio / `p50` / `p95` | `18.43 ms` / `18.43 ms` / `18.64 ms` | `0.90 ms` / `0.023 ms` / `0.211 ms` | **`-99.87%` en `p50`** |
| Caché Backend `LRU + TTL` | Throughput | `54.25 req/s` | `1,104.49 req/s` | **`+1,935.9%`** |
| Caché Backend `LRU + TTL` | Llamadas RPC a backend/Supabase | `300` llamadas | `14` llamadas | **`-95.33%` de carga RPC** |
| Caché Backend `LRU + TTL` | Tasa de aciertos (`hitRate`) | `0%` | `97.28%` (`286` hits / `8` misses) | **`97.28%` resuelto en RAM** |
| Compresión Nginx + Caché inmutable | Transferencia JS principal (`index`) | `574.52 kB` sin comprimir (`no-cache`) | `168.60 kB` gzip (`vite build`) + `max-age=31536000, immutable` | **`-70.65%` bytes en red** y cero re-descargas |
| Dockerización Frontend (`nginx-unprivileged`) | Tamaño imagen y consumo RAM | Dependiente de Vite dev server en host | `74.9 MB` en disco / `15.93 MiB` RAM (`0.05%`) | Contenedor ligero aislado |
| Dockerización Backend (`node:24.19.0-slim`) | Tamaño imagen y consumo RAM | Proceso directo en entorno local | `351 MB` en disco / `90.25 MiB` RAM (`0.28%`) | Arranque `healthy` reproducible |
| Suite Seguridad Labs 1–3 + Cabeceras | Cobertura automatizada de defensa | Solo auditoría manual previa | `12` módulos Labs + `27` checks HTTP + `0` CVE npm | **`100%` automatizado en `1.21s`** |

---

## 2. Mediciones detalladas por integración

### Bloque de evidencia MI-E1: Benchmark reproducible de la caché en servidor (`ADR-010`)

1. **Descripción (para una persona no técnica):**
   Para saber con números reales cuánto acelera la nueva caché al consultar hospitales y sedes sin sobrecargar la base de datos, medimos 300 consultas seguidas (incluyendo actualizaciones cada 50 pasos) primero sin caché y luego con nuestra caché inteligente activada.
2. **Artefacto y comando evaluado:**
   - Código medido: `backend/src/shared/cache/ttl-cache.ts`, `backend/src/modules/identity-institutions/application/cached-institutions-service.ts`, `backend/scripts/perf-cache-benchmark.ts`.
   - Comando ejecutado:
     ```bash
     npm run perf:cache
     ```
3. **Captura de pantalla / Imagen:**
   ![Medición comparativa de rendimiento con y sin caché](./assets/evidencias/ev-02-cache-benchmark.png)
4. **Resultado:**
   - **Sin caché**: `300` ops -> `5,529.75 ms`, promedio `18.4274 ms`, `p50: 18.4262 ms`, `p95: 18.6441 ms`, `p99: 18.8233 ms`, `54.25 req/s`, `300` llamadas RPC.
   - **Con caché**: `300` ops -> `271.62 ms`, promedio `0.9044 ms`, `p50: 0.0232 ms`, `p95: 0.2114 ms`, `p99: 18.9226 ms`, `1,104.49 req/s`, `14` llamadas RPC.
   - **Estadísticas internas**: `hits: 286`, `misses: 8`, `evictions: 0`, `size: 2`, `hitRate: 0.9728`.
   - **Resumen**: **`speedupX: 20.36`**, **`rpcReductionPct: 95.33`**.
5. **Explicación del resultado:**
   El percentil `p99` (`18.92 ms`) corresponde exactamente al `~2%` de operaciones donde hubo una escritura invalidante que forzó recargar datos frescos desde RPC. El restante `97.28%` se sirvió directamente desde memoria por debajo de `0.22 ms` (`p95`).
6. **Comentario:**
   Las claves de caché incorporan el prefijo `SHA-256` del actor para impedir cualquier fuga entre usuarios y excluyen por diseño todo dato personal de donantes, autenticación o auditoría.
7. **Conclusión:**
   La caché cumple con creces su propósito de aceleración (`20.36x`) y alivio de carga de base de datos (`-95.33%` llamadas), manteniendo coherencia ante escrituras.

### Bloque de evidencia MI-E2: Caché HTTP, compresión gzip y huella de recursos en Docker

1. **Descripción (para una persona no técnica):**
   También medimos cuánto pesan los contenedores creados con Docker, cuánta memoria consumen encendidos y si el servidor Nginx logra comprimir los archivos de la página web y guardarlos en la caché del navegador sin perder actualizaciones.
2. **Artefacto y comando evaluado:**
   - Archivos medidos: `docker-compose.yml`, `frontend/Dockerfile`, `frontend/nginx.conf`, `backend/Dockerfile`.
   - Comandos ejecutados:
     ```bash
     docker images --format "table {{.Repository}}\t{{.Tag}}\t{{.Size}}"
     docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"
     curl -sI -H "Accept-Encoding: gzip" http://127.0.0.1:8080/assets/index-Bl4MiaUj.js
     ```
3. **Captura de pantalla / Imagen:**
   ![Métricas de tamaño y consumo RAM de Docker](./assets/evidencias/ev-03-docker-build-ps.png)
   ![Verificación HTTP gzip y Cache-Control immutable en Nginx](./assets/evidencias/ev-04-docker-http-headers.png)
4. **Resultado:**
   - Imagen frontend: `74.9 MB` en disco; en ejecución **`15.93 MiB`** RAM (`0.05%`), `0.00%` CPU en reposo.
   - Imagen backend: `351 MB` en disco; en ejecución **`90.25 MiB`** RAM (`0.28%`), `0.00%` CPU en reposo.
   - Compresión y caché Nginx: `Cache-Control: public, max-age=31536000, immutable` y `Content-Encoding: gzip` en `/assets/*`; `Cache-Control: no-cache` en `/` para garantizar refresco inmediato del HTML raíz en despliegues nuevos.
5. **Explicación del resultado:**
   Combinar compilación multi-etapa con Nginx no privilegiado logra imágenes livianas y una transferencia de red `70.65%` menor en el paquete JavaScript principal (`574.52 kB` -> `168.60 kB` gzip).
6. **Comentario:**
   El cliente frontend adicionalmente incorpora `queryCache` (`20s` TTL y deduplicación en vuelo) que se vacía automáticamente en `logout()` y expiración de sesión.
7. **Conclusión:**
   Las tres capas de caché (navegador en memoria, Nginx HTTP inmutable y backend `LRU+TTL`) operan coordinadas con métricas reproducibles y consumo mínimo de recursos.

### Bloque de evidencia MI-E3: Medición del costo temporal de la verificación de seguridad y suite completa

1. **Descripción (para una persona no técnica):**
   Medimos cuánto tarda el sistema en comprobar automáticamente tanto sus defensas de seguridad como sus 1,345 pruebas funcionales completas, asegurando que revisar la calidad antes de cada cambio sea rápido para el equipo.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `backend/src/security/security-verification.test.ts` y suites completas de `backend/` y `frontend/`.
   - Comandos ejecutados:
     ```bash
     npm test --workspace backend -- src/security/security-verification.test.ts
     npm run test --workspace backend && npm run test --workspace @save-a-life/frontend
     ```
3. **Captura de pantalla / Imagen:**
   ![Tiempos de ejecución de seguridad y regresión completa](./assets/evidencias/ev-05-security-labs-1-2-3.png)
   ![Resumen de tiempos y conteos de la suite completa](./assets/evidencias/ev-07-full-test-suite.png)
4. **Resultado:**
   - Suite de seguridad (12 módulos Labs 1–3): **`1.21s`** (`12/12 PASS`).
   - Suite completa backend (`78` archivos / `887` pruebas): **`14.28s`**.
   - Suite completa frontend (`57` archivos / `458` pruebas): **`41.43s`**.
   - Build completo Vite + TypeScript de todos los workspaces: **`31s`**.
5. **Explicación del resultado:**
   El conjunto completo de seguridad y regresión toma menos de un minuto por workspace, habilitando integración continua ágil sin sacrificar cobertura.
6. **Comentario:**
   Las pruebas de frontend ejecutan 57 workers aislados en JSDOM; el resumen de Vitest indica potencial de optimización si en el futuro se agruparan workers sin perder aislamiento por prueba.
7. **Conclusión:**
   Todas las nuevas integraciones quedan cuantificadas con líneas base claras y tiempos de ejecución competitivos.
