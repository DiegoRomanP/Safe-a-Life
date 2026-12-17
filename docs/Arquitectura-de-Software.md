# Arquitectura de Software — Save a Life

> Estado: **Vigente** | Decisión estructural: **Monolito Modular + Adaptadores + Caché acotada (`ADR-001` .. `ADR-010`)**.

Este documento describe la arquitectura lógica, de despliegue y de datos de **Save a Life**, garantizando separación estricta entre dominio puro, aplicación, adaptadores externos e interfaz de usuario.

---

## 1. Vista general de componentes y capas

```mermaid
flowchart TB
  subgraph Cliente["Frontend Web (React 18 + Vite / Nginx Unprivileged :8080)"]
    UI["Paginas por Rol (Publico, Donante, Hospital, Superadmin)"]
    QC["queryCache (TTL 20s + Deduplicacion + Clear on Logout)"]
    UI --> QC
  end

  subgraph Borde["Borde y Proxy Inverso (Vercel / Nginx Docker)"]
    NG["Compresion Gzip + Cache Inmutable /assets + CSP + X-Edge-Secret"]
  end

  subgraph Backend["Backend Modular (Node.js 24 + Express :3000)"]
    MW["Guardias HTTP: Origin, CSRF, EdgeSecret, Auth/AAL2, Step-Up"]
    SVC["Servicios de Aplicacion y Caché Catalogo (CacheStore LRU+TTL)"]
    DOM["Dominio Puro: Compatibilidad RBC, Haversine, Maquina de Estados"]
    ADP["Adaptadores: Supabase RPC, Resend Outbox, Logger sin PII"]
    MW --> SVC
    SVC --> DOM
    SVC --> ADP
  end

  subgraph Persistencia["Infraestructura Externa / Contenedor"]
    DB[("PostgreSQL / Supabase Auth + RLS + RPC")]
    WRK["Worker Outbox (node dist/worker.js)"]
    MAIL["Resend Email API"]
  end

  QC --> NG
  NG --> MW
  ADP --> DB
  ADP --> WRK
  WRK --> MAIL
```

---

## 2. Principios arquitectónicos aplicados

1. **Dominio puro aislado:** El cálculo de compatibilidad sanguínea `RBC`, la distancia geográfica aproximada (Haversine) y las transiciones válidas de necesidades (`need-state.ts`) son funciones puras libres de red o base de datos.
2. **Persistencia mediante RPC con allowlist (`ADR-003` y `ADR-006`):** El backend no expone entidades crudas de base de datos ni construye SQL dinámico; invoca funciones RPC autorizadas respaldadas por RLS en PostgreSQL.
3. **Separación de autenticación y autorización (`ADR-004`):** Sesiones en cookies `HttpOnly`, validación `Origin` + `X-CSRF-Token`, verificación `AAL2` para roles institucionales y `step-up` de 5 minutos para mutaciones críticas del superadministrador.
4. **Caché estratificada sin PII (`ADR-010`):**
   - **Capa 1 (Navegador):** `queryCache` deduplica lecturas repetidas del panel administrativo durante `20s` y se limpia ante cierre de sesión.
   - **Capa 2 (Nginx / CDN):** Caché inmutable (`31536000s`) para paquetes con hash y `no-cache` en `index.html`.
   - **Capa 3 (Servidor API):** `createCachedInstitutionsService` envuelve `InstitutionsService` usando `CacheStore` (`maxEntries: 256`, `defaultTtlMs: 30_000`) aislado por prefijo `SHA-256` del actor y con invalidación inmediata ante escrituras.
5. **Mensajería outbox idempotente (`ADR-005`):** Las invitaciones y notificaciones se registran en cola transaccional outbox procesada por `worker` con reintentos y jitter (`±20%`).

---

## 3. Registro de Decisiones de Arquitectura (`ADR-001` a `ADR-010`)

| ADR | Título resumido | Estado |
| --- | --- | --- |
| `ADR-001` | Stack del prototipo (Node.js/Express, TypeScript, React, Supabase, Resend) | Aprobado |
| `ADR-002` | Tooling Design-First (`OpenAPI 3.1`, mocks locales sintéticos) | Aprobado |
| `ADR-003` | Persistencia vía RPC de Supabase | Aprobado |
| `ADR-004` | Sesión, CSRF, CORS mismo origen y topología | Aprobado |
| `ADR-005` | Email outbox y worker desacoplado | Aprobado |
| `ADR-006` | Allowlist de operaciones `service_role` | Aprobado |
| `ADR-007` | Barrera de sesión tras reset de contraseña | Aprobado |
| `ADR-008` | Publicar e invitar y cobertura agregada anónima | Aprobado |
| `ADR-009` | Decisión histórica complementaria | Vigente |
| [`ADR-010`](./decisions/ADR-010-estrategia-de-cache.md) | Estrategia de caché acotada sin PII y aceleración HTTP | Aprobado |

---

## 4. Evidencia de verificación arquitectónica y aislamiento de capas

### Bloque de evidencia ARQ-E1: Composición modular en contenedores independientes y cumplimiento de contratos de borde

1. **Descripción (para una persona no técnica):**
   Para confirmar que la arquitectura funciona realmente dividida en piezas independientes (servidor web visual por un lado y servidor de reglas por otro) y que el puente seguro entre ambos respeta todas las reglas de diseño, revisamos los contenedores corriendo en conjunto y ejecutamos la prueba automática de transporte y cabeceras.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `backend/src/composition.ts`, `docker-compose.yml`, `frontend/nginx.conf`, `scripts/check-security-headers.mjs`.
   - Comandos ejecutados:
     ```bash
     docker compose config --quiet && npm run check:headers
     ```
3. **Captura de pantalla / Imagen:**
   ![Topología de contenedores backend y frontend saludable](./assets/evidencias/ev-03-docker-build-ps.png)
   ![Validación de reglas de borde y transporte seguro](./assets/evidencias/ev-06-security-headers-audit.png)
4. **Resultado:**
   - `docker compose config --quiet`: salida `0`, tres servicios declarados (`backend`, `worker`, `frontend`) en red interna aislada `save-a-life-net`.
   - `npm run check:headers`: `27 / 27 PASS` (`CORS: ninguna respuesta lleva Access-Control-*`, `X-Edge-Secret` validado).
5. **Explicación del resultado:**
   La arquitectura separa claramente la entrega de archivos estáticos (`frontend`, `15.93 MiB`) de la lógica de negocio (`backend`, `90.25 MiB`), reenviando `/api/*` y `/health/*` por red privada interna sin exponer puertos de administración innecesarios.
6. **Comentario:**
   Mantener la caché dentro del proceso Node (`CacheStore`) permitió cumplir `ADR-001` sin agregar servicios externos no autorizados como Redis.
7. **Conclusión:**
   La arquitectura documentada coincide fielmente con el código implementado y los contenedores verificados.
