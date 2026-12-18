# Caché HTTP en los catálogos sin datos personales

> Fecha: 2026-12-17 · Rama: `frontend` · Decisión: [ADR-010, enmienda 2026-12-17](../decisions/ADR-010-estrategia-de-cache.md)

## Contexto

En la expo, el profesor observó que la API no aprovechaba el principio REST *cacheable*. Toda respuesta salía con `Cache-Control: no-store`, incluidos los catálogos de hospitales, sedes y configuración, que no tienen datos personales. La persona usuaria aprobó cambiarlo el 2026-12-17 («Sí, impleméntalo»), incluido el cambio en las cinco operaciones ratificadas del contrato.

## Alcance

| Operación | Ruta | Cambio |
|---|---|---|
| `listHospitals` | `GET /api/v1/superadmin/hospitals` | `private, no-cache` + `ETag` + `304` |
| `getHospital` | `GET /api/v1/superadmin/hospitals/{hospitalId}` | igual |
| `listHospitalSites` | `GET /api/v1/superadmin/hospitals/{hospitalId}/sites` | igual |
| `getSuperadminConfiguration` | `GET /api/v1/superadmin/configuration` | igual |
| `listOwnHospitalSites` | `GET /api/v1/hospitals/me/sites` | igual |
| `deleteCurrentSession` | `DELETE /api/v1/auth/sessions/current` | `Clear-Site-Data: "cache"` |

Fuera de alcance, y sin cambios (siguen con `no-store`): donantes, invitaciones, necesidades, respuestas, auditoría, membresías, tareas, sesión, tokens y altas asistidas.

## Cambios

- `backend/src/shared/http/cache-headers.ts`: middlewares `cacheableCatalog` (cabeceras, `ETag` débil, `304` y vuelta a `no-store` si hay error) y `clearBrowserCache`.
- `backend/src/shared/http/cache-headers.test.ts`: 6 pruebas. Cubren cabeceras, `304`, `ETag` nuevo cuando cambia el dato, error sin caché, ruta sensible con `no-store` y `Clear-Site-Data`.
- `institutions.router.ts` y `auth.router.ts`: aplican los middlewares después de las guardias.
- `frontend/src/lib/api/http.ts`: los `GET` usan `cache: 'no-cache'` y las mutaciones `no-store`. Se ajustaron dos pruebas.
- `docs/openapi.json`: cabeceras en línea y respuesta `NotModified` (`304`); los artefactos se regeneraron con `npm run openapi:types`.
- `docs/decisions/ADR-010-estrategia-de-cache.md`: enmienda.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run test --workspace backend -- src/shared/http/cache-headers.test.ts` | 6/6 pasan. La primera versión usaba `req.fresh` de Express y el `304` fallaba; se reemplazó por una comparación débil propia del `If-None-Match` |
| `npm run openapi:lint` | válido, con 5 advertencias que ya existían antes del cambio |
| `npm run openapi:types` y `npm run openapi:api:check` | artefactos regenerados y al día. La primera versión puso la `304` en `components.responses`, y `errors.test.ts` la rechazó porque esa sección es solo para errores; se movió en línea a cada operación |
| `npm run lint` | `EXIT 0`, con 0 errores. Las 14 advertencias son de `apps/web` y ya existían |
| `npm test` | mock-api 52/52, web 15/15, frontend 535/535 y backend 932/935. Los 3 fallos son los mismos del 17 de diciembre antes de este cambio: 2 por permisos de Windows y `deleteAccount`, desactualizada por el SDK (ver Documento de Pruebas §2.1) |
| Integración contra Supabase local: `supabase db reset`, `seed-auth-local.ts` y `vitest -c backend/vitest.integration.config.ts test/integration/identity.integration.ts` | 30/30 pasan, incluidas 4 pruebas nuevas: catálogo con `private, no-cache` y `304`, sedes y configuración cacheables, `no-store` en rechazos, auditoría y perfil de donante, y `Clear-Site-Data` al cerrar sesión. La comprobación de contrato acepta el `304` como estado declarado |

**Bruno:** se añadieron aserciones en `bruno/backend/identity-institutions/superadmin` (`05_hospitals`, `10_configuration`, `11_audit`, `18_configuration_not_modified` nuevo y `19_logout`, antes `18`), pero no se pudieron ejecutar aquí. Bruno CLI no está instalado en este equipo, y `scripts/test-bruno-backend.mjs` y `scripts/test-backend-integration.mjs` llaman a `node_modules/.bin/tsx` sin shell, algo que falla en Windows. Por eso la integración se ejecutó paso a paso, a mano. Falta correr `npm run test:bruno:backend` en Linux o en CI antes del despliegue.
