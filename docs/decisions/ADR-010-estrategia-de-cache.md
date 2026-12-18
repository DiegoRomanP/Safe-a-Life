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

## Enmienda 2026-12-17: caché HTTP en los catálogos

Aprobada por la persona usuaria el 2026-12-17. Hasta ahora toda respuesta de la API salía con `Cache-Control: no-store`, incluso los catálogos sin datos personales. El principio REST *cacheable* pide que cada respuesta indique si se puede guardar, y estas sí se pueden guardar.

**Decisión.**

- `backend/src/shared/http/cache-headers.ts` define `cacheableCatalog`. Solo cinco lecturas lo usan, siempre después de sus guardias: `listHospitals`, `getHospital`, `listHospitalSites`, `getSuperadminConfiguration` y `listOwnHospitalSites`.
- Esas respuestas `200` llevan `Cache-Control: private, no-cache`, `Vary: Cookie` y un `ETag` débil calculado sobre el cuerpo. Si el navegador manda el mismo `ETag` en `If-None-Match`, el servidor responde `304` sin cuerpo. Las guardias y la consulta se ejecutan igual; lo que se ahorra es el envío del cuerpo.
- `private` impide que un proxy compartido guarde la respuesta. Con `no-cache`, el navegador revalida en cada uso, así que después de una escritura nunca muestra un dato viejo. Por eso no se usa `max-age`: una copia con tiempo de vida no se puede invalidar desde el servidor.
- Un error en esas rutas (`401`, `403`, `404`…) vuelve a `no-store`. El resto de la API, incluidos donantes, invitaciones, necesidades, auditoría, sesión y tokens, sigue con `no-store` global.
- `deleteCurrentSession` envía `Clear-Site-Data: "cache"`: al cerrar sesión, el navegador borra lo guardado y la siguiente persona que use el equipo no ve catálogos de la sesión anterior.
- `frontend/src/lib/api/http.ts` usa `cache: 'no-cache'` en los `GET`, para que el navegador revalide con el `ETag`, y `no-store` en las mutaciones. Para las respuestas `no-store` el navegador no guarda nada, así que el cambio no afecta a los datos sensibles.

**Consecuencias.** Ahora hay caché en tres niveles: el navegador (activos estáticos y catálogos revalidados), el frontend (`queryCache`) y el servidor (decorador). Las pruebas están en `cache-headers.test.ts`, y el contrato declara las cabeceras y la respuesta `304` (`NotModified`) en `docs/openapi.json`.
