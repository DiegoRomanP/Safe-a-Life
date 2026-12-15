# ADR-010: Estrategia de caché acotada en memoria y HTTP

## Estado

Aceptado

## Fecha

2026-12-14

## Contexto

Save a Life ejecuta cada lectura institucional y de configuración mediante RPC contra PostgreSQL/Supabase (`docs/decisions/ADR-003-persistencia-rpc-supabase.md`), lo que introduce latencia de red y consultas repetidas cuando superadministradores o administradores de hospital navegan entre pestañas o recargan catálogos de hospitales, sedes y configuración global.

Al mismo tiempo, las reglas de privacidad y seguridad del proyecto prohíben almacenar o cachear PII (datos personales de donantes, correos, ubicaciones, tokens o eventos de auditoría) y requieren respetar la separación de módulos y adaptadores de `ADR-001`.

## Decisión

1. **Puerto y adaptador en backend (`CacheStore` + `createMemoryTtlCache`)**:
   - Se introduce `backend/src/shared/cache/ttl-cache.ts` con política LRU acotada (`maxEntries = 256`), expiración por TTL (`defaultTtlMs = 30_000`) y métricas observables (`hits`, `misses`, `evictions`, `size`, `hitRate`).
   - El adaptador es intercambiable detrás de la interfaz `CacheStore`, manteniendo la arquitectura de puertos/adaptadores sin añadir un servicio externo fuera de `ADR-001`.
2. **Decorador exclusivo para catálogos institucionales sin PII**:
   - `createCachedInstitutionsService` envuelve `InstitutionsService` en `backend/src/composition.ts` y cachea únicamente: `listHospitals`, `getHospital`, `listHospitalSites`, `getConfiguration` y `listOwnSites`.
   - Toda clave incluye un hash SHA-256 truncado del token de acceso del actor (`actorKey`) para mantener aislamiento por sesión/rol incluso en la capa de aplicación, sin almacenar JWTs en claro.
   - Las mutaciones (`createHospital`, `updateHospital`, `createHospitalSite`, `updateHospitalSite`, `setFinalDemoAt`) invalidan de inmediato los prefijos correspondientes.
   - Quedan explícitamente fuera de caché: `listMemberships`, `listAuditEvents`, `listTasks`, perfiles de donantes, solicitudes de privacidad, invitaciones, outbox y autenticación.
3. **Caché de lecturas y activos en frontend y Nginx**:
   - `frontend/src/lib/cache/query-cache.ts` provee caché TTL en memoria (20 s) con deduplicación in-flight para lecturas de catálogo del superadministrador (`fetchHospitals`, `fetchSites`, `fetchConfiguration`), invalidación automática en mutaciones y limpieza completa (`queryCache.clear()`) al cerrar o expirar sesión.
   - `frontend/nginx.conf` sirve los recursos estáticos compilados bajo `/assets/` con compresión `gzip` y `Cache-Control: public, max-age=31536000, immutable`, manteniendo `no-cache` en `index.html` y `no-store` en respuestas de API.

## Consecuencias

- Las lecturas institucionales repetidas evitan viajes redundantes a PostgreSQL y reducen el tiempo total de carga en más de 5x según el benchmark reproducible `npm run perf:cache`.
- No existe riesgo de exponer PII entre usuarios ni de servir datos obsoletos tras una escritura dentro de la misma instancia.
- En despliegues horizontales con múltiples réplicas del backend, la caché en memoria es local por proceso (TTL máximo de 30 s) y puede reemplazarse en el futuro implementando `CacheStore` sobre Redis si un nuevo ADR lo justifica.
