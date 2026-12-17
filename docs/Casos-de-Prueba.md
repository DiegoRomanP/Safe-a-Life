# Catálogo Exhaustivo de Casos de Prueba — Save a Life

> Estado: **Vigente** | Cobertura: **1,345 pruebas automatizadas en 135 archivos** (`78` backend + `57` frontend) + **27 comprobaciones de transporte HTTP** + **stack Docker en vivo**.

Este documento reúne el diseño completo de todos los casos de prueba funcionales, de caché, seguridad, infraestructura, compatibilidad y usabilidad definidos y verificados en **Save a Life**. Ningún caso utiliza PII real; todas las identidades son sintéticas bajo `@example.test`.

---

## 1. Matriz resumen por dominio evaluado

| Bloque | Dominio evaluado | Archivo principal de pruebas / fuente | Estado |
| --- | --- | --- | --- |
| `CP-AUT` | Autenticación, sesiones `HttpOnly`, MFA (`AAL2`), `step-up`, CSRF y recuperación | `backend/src/modules/identity-tokens/**`, `frontend/src/features/auth/**`, `security-verification.test.ts` | Aprobado |
| `CP-INS` | Hospitales autorizados, sedes, membresías, revocación y cola superadmin | `backend/src/modules/identity-institutions/**`, `frontend/src/features/superadmin/**` | Aprobado |
| `CP-CAC` | Caché `LRU+TTL` backend, invalidación en escrituras, exclusión PII y `queryCache` UI | `ttl-cache.test.ts`, `cached-institutions-service.test.ts`, `query-cache.test.ts` | Aprobado |
| `CP-DON` | Perfil donante, disponibilidad, ubicación aproximada y solicitudes ARCO | `backend/src/modules/donor-records/**`, `frontend/src/features/donor/**` | Aprobado |
| `CP-MAT` | Compatibilidad `RBC`, distancia Haversine, máquina de estados de necesidades y lotes | `backend/src/modules/need-records/**`, `invitation-coordination/**`, `frontend/src/features/hospital/**` | Aprobado |
| `CP-EML` | Outbox idempotente, backoff con jitter, `EMAIL_INBOX_ALLOWLIST` y renderizado HTML | `backend/src/modules/email-delivery/**`, `security-verification.test.ts` | Aprobado |
| `CP-SEG` | Labs Pentesting Web 1, 2 y 3 (12 módulos) + OWASP Top 10 2021 (`A01`–`A10`) | `backend/src/security/security-verification.test.ts`, `scripts/check-security-headers.mjs` | Aprobado |
| `CP-DOC` | Contenedores Docker, Nginx, gzip, caché inmutable, CSP y healthchecks | `docker-compose.yml`, `frontend/Dockerfile`, `backend/Dockerfile`, `frontend/nginx.conf` | Aprobado |
| `CP-UI` | Accesibilidad teclado, diseño responsivo móvil (`390x844`), rutas y estados de carga | `frontend/src/features/**/*.test.tsx`, capturas Playwright `ui-01`..`ui-08` | Aprobado |

---

## 2. Casos de prueba detallados por bloque

### Bloque 1: Autenticación, sesiones y MFA (`CP-AUT`)

| ID | Título del caso | Precondiciones | Pasos / Entrada | Resultado esperado | Estado |
| --- | --- | --- | --- | --- | --- |
| `CP-AUT-01` | Inicio de sesión válido con Bootstrap CSRF | Usuario sintético verificado | `POST /api/v1/auth/sessions` -> `GET /api/v1/auth/csrf-token` | Cookies `HttpOnly` emitidas (`Set-Cookie`) y token CSRF >= 32 chars en memoria. | PASS |
| `CP-AUT-02` | Rechazo uniforme ante credenciales inválidas (Anti-enumeración) | Correo existente o inexistente | `POST /api/v1/auth/sessions` con clave errónea | HTTP `401` con mensaje genérico sin revelar si la cuenta existe (`Lab 1.2`). | PASS |
| `CP-AUT-03` | Bloqueo de mutaciones sin `X-CSRF-Token` u `Origin` válido | Sesión activa | `POST/PATCH/DELETE` con `Origin: https://evil.example` o sin header CSRF | HTTP `403` (`CSRF_INVALID` / rechazo de origen cruzado). | PASS |
| `CP-AUT-04` | Exigencia de MFA (`aal = 2`) en áreas institucionales | Sesión con rol `admin_hospitalario` o `superadmin` en `aal = 1` | Navegar a `/hospital` o `/superadmin` o invocar endpoint protegido | Frontend redirige a verificación MFA y backend rechaza con `403`. | PASS |
| `CP-AUT-05` | Protección temporal `step-up` en mutaciones críticas superadmin | Superadmin en `aal = 2` sin `step-up` vigente | `PATCH /superadmin/hospitals/:id` o `PATCH /superadmin/configuration` | HTTP `403 STEP_UP_REQUIRED` hasta completar `POST /auth/step-up-verifications`. | PASS |
| `CP-AUT-06` | Reinicio de estado al cambiar token en `/activar-cuenta` y `/cambiar-correo` | Visita previa con token A | Navegar con nuevo `?token=B` en la misma sesión de pestaña | Estado anterior reiniciado sin arrastrar errores ni éxito del token A (`b1eb4a6`). | PASS |
| `CP-AUT-07` | Cierre de sesión y limpieza total de caché en cliente | Sesión iniciada + caché poblada | Ejecutar `logout()` / `DELETE /auth/sessions/current` | Sesión nula, bandera `signedOutLocally` activa y `queryCache.size === 0`. | PASS |

### Bloque 2: Instituciones, sedes y gobierno (`CP-INS`)

| ID | Título del caso | Precondiciones | Pasos / Entrada | Resultado esperado | Estado |
| --- | --- | --- | --- | --- | --- |
| `CP-INS-01` | Creación de hospital en estado pendiente de autorización | Superadmin autenticado con `step-up` | `POST /superadmin/hospitals` | Hospital creado con `isAuthorized: false` y evento de auditoría generado. | PASS |
| `CP-INS-02` | Autorización/Desautorización auditada de hospital | Hospital existente | `PATCH /superadmin/hospitals/:id` | Cambia `isAuthorized`; si pasa a `false`, los admins hospitalarios pierden acceso operativo. | PASS |
| `CP-INS-03` | Validación estricta de filtro `?estado=` en Sedes | Admin o Superadmin en `/superadmin/sedes` | URL con `?estado=valor_invalido` | Ignora estados ajenos y normaliza a filtro permitido (`308f83c`). | PASS |
| `CP-INS-04` | Revocación de membresía obliga motivo textual | Membresía activa | `PATCH /superadmin/memberships/:id` con `{ status: 'revocada', reason: '' }` | Rechaza con HTTP `422 VALIDATION_ERROR`; acepta solo con `reason` no vacío. | PASS |
| `CP-INS-05` | Concesión contextual temporal (`X-Contextual-Grant`) para solicitudes | Solicitud de corrección `pendiente` | Leer `/donor-data` sin grant o con grant de otra solicitud/acción | HTTP `404`/`403`; solo responde cuando el grant corresponde al `requestId` y `review`. | PASS |

### Bloque 3: Caché backend, frontend y HTTP (`CP-CAC`)

| ID | Título del caso | Precondiciones | Pasos / Entrada | Resultado esperado | Estado |
| --- | --- | --- | --- | --- | --- |
| `CP-CAC-01` | Aciertos `HIT` dentro del TTL configurado | `createMemoryTtlCache({ maxEntries: 3, defaultTtlMs: 5000 })` | `set('k', v)` y `get('k')` antes de 5s | Devuelve valor cacheado e incrementa `stats().hits`. | PASS |
| `CP-CAC-02` | Expiración determinística por TTL | Reloj avanzado +`5001 ms` | `get('k')` tras vencer TTL | Devuelve `undefined`, elimina entrada expirada y suma `misses`. | PASS |
| `CP-CAC-03` | Expulsión LRU por límite máximo de entradas | Capacidad máxima `2` | Insertar `k1`, `k2`, leer `k1` (refresca), insertar `k3` | Expulsa `k2` (menos usado recientemente), conserva `k1` y `k3`, `evictions === 1`. | PASS |
| `CP-CAC-04` | Aislamiento por actor (`SHA-256`) en `createCachedInstitutionsService` | Actores A y B con permisos distintos | `listHospitals(actorA)` seguido de `listHospitals(actorB)` | Ejecuta repositorio 2 veces (claves aisladas por hash SHA-256 del actor, sin cruzar resultados). | PASS |
| `CP-CAC-05` | Invalidación automática en mutaciones institucionales | Caché poblada tras `listHospitals` | `authorizeHospital(...)` -> `listHospitals(...)` | Limpia todas las lecturas institucionales y fuerza recarga fresca desde repositorio. | PASS |
| `CP-CAC-06` | Prohibición estricta de cachear PII, donantes, auth o auditoría | Módulo `identity-institutions` + composición | Inspección de puertos envueltos en `cached-institutions-service.ts` | Solo cachea `listHospitals`, `getHospital`, `listHospitalSites`, `getConfiguration`, `listOwnSites`. | PASS |
| `CP-CAC-07` | Deduplicación de lecturas concurrentes en `queryCache` UI | Frontend `queryCache` vacío | Lanzar 3 llamadas paralelas con misma clave | Emite una sola petición de red y comparte la promesa resuelta entre los 3 consumidores. | PASS |
| `CP-CAC-08` | Caché HTTP inmutable y gzip en Nginx | Contenedor `frontend` activo | `GET /assets/index-*.js` con `Accept-Encoding: gzip` | `Cache-Control: public, max-age=31536000, immutable` + `Content-Encoding: gzip`, mientras `index.html` usa `no-cache`. | PASS |

### Bloque 4: Donante, perfil y privacidad (`CP-DON`)

| ID | Título del caso | Precondiciones | Pasos / Entrada | Resultado esperado | Estado |
| --- | --- | --- | --- | --- | --- |
| `CP-DON-01` | Aislamiento estricto: un donante no consulta datos de otros donantes | Donante A autenticado | Solicitar perfil/invitación de Donante B o ruta `/donante` | Backend solo resuelve identidad `me` desde sesión; cabecera muestra nombre cargado del perfil (`69ad1d7`). | PASS |
| `CP-DON-02` | Pausa de disponibilidad invalida invitaciones pendientes sin respuesta | Invitación `activa` con `sin_respuesta` | `PATCH /donors/me/profile` con `{ isAvailable: false }` | Invitación activa pendiente pasa a `invalidada`; confirmadas conservan historial. | PASS |
| `CP-DON-03` | Respuesta idempotente desde portal donante | Invitación `confirmada` o habilitada para cambio | `PUT /donors/me/invitations/:id/response` sin `Idempotency-Key` | HTTP `400 IDEMPOTENCY_KEY_REQUIRED`; con clave repetida retorna resultado idempotente sin duplicar historial. | PASS |
| `CP-DON-04` | Solicitud de corrección vs eliminación sin exposición excesiva | Donante autenticado | `POST /donors/me/correction-requests` (`eliminacion` vs `correccion`) | Crea registro `pendiente`; solicitud de eliminación registra únicamente `['deletion']`. | PASS |

### Bloque 5: Necesidades, compatibilidad sanguínea, distancia y matching (`CP-MAT`)

| ID | Título del caso | Precondiciones | Pasos / Entrada | Resultado esperado | Estado |
| --- | --- | --- | --- | --- | --- |
| `CP-MAT-01` | Reglas de compatibilidad `RBC` por grupo ABO/Rh | Matriz `O-`, `O+`, `A-`, `A+`, `B-`, `B+`, `AB-`, `AB+` | Evaluar función pura de compatibilidad | `O-` compatible con todos; `AB+` solo recibe todos y dona a `AB+`; cero falsos positivos. | PASS |
| `CP-MAT-02` | Distancia Haversine respecto a sede aprobada | Coordenadas en Lima (`-12.046, -77.042`) | Calcular distancia a candidato dentro vs fuera de `radiusKm` | Solo selecciona candidatos <= `radiusKm`; excluye donantes no disponibles. | PASS |
| `CP-MAT-03` | Máquina de estados de necesidad hospitalaria | Necesidades en distintos estados | Intentar reabrir necesidad `cerrada` o `cancelada` a `activa` | Dominio rechaza transición ilegal (`Lab 2.4`). | PASS |
| `CP-MAT-04` | Cobertura agregada anónima (anillos y celdas) | Donantes distribuidos en radio | Consultar cobertura previa a invitar | Retorna conteos agregados (`rings`, `cells`, `compatibleCount`), jamás nombres ni correos previos. | PASS |

### Bloque 6: Notificaciones Outbox y Resend (`CP-EML`)

| ID | Título del caso | Precondiciones | Pasos / Entrada | Resultado esperado | Estado |
| --- | --- | --- | --- | --- | --- |
| `CP-EML-01` | Idempotencia de encolado outbox en lotes de invitación | Lote creado con clave única | Reintentar envío con misma clave de lote/destinatario | No duplica correos en Resend; respeta estado previo en outbox. | PASS |
| `CP-EML-02` | Política de destinatarios (`EMAIL_INBOX_ALLOWLIST`) | Destinatario permitido vs bloqueado | Encolar envío fuera de allowlist | Bloqueo seguro en entorno restringido sin filtrar destinatario en logs. | PASS |
| `CP-EML-03` | Renderizado HTML seguro sin plantillas dinámicas (`SSTI` / `XSS`) | Nombre o texto con `{{7*7}}` o `<script>` | Renderizar correo de invitación/activación | Escapa `<>&"'` literalmente y no evalúa expresiones (`Lab 3.1`, `Lab 3.4`). | PASS |

### Bloque 7: Seguridad Laboratorios Semana 13 (1–3) y OWASP Top 10 (`CP-SEG`)

| ID | Módulo de laboratorio / OWASP | Vector de ataque simulado | Resultado verificado | Estado |
| --- | --- | --- | --- | --- |
| `CP-SEG-01` | Lab 1.1 / `A03` | Inyección SQL y manipulación de filtros PostgREST (`eq.`, `or=`, comillas `' OR 1=1--`) | Escapado/validación de esquemas estrictos y queries parametrizadas bloquean inyección. | PASS |
| `CP-SEG-02` | Lab 1.2 / `A07` | Enumeración de usuarios, bypass de MFA/2FA y reutilización de códigos | Mensajes uniformes y compuerta estricta `aal = 2` / `step-up`. | PASS |
| `CP-SEG-03` | Lab 1.3 / `A01` | Path traversal (`../../etc/passwd`, `%2e%2e%2f`) en rutas y parámetros | Rechazo en validación de esquemas UUID y Nginx sin listado ni escapes de root. | PASS |
| `CP-SEG-04` | Lab 1.4 / `A01` | IDOR en invitaciones/necesidades, escalada por cookie falsa o mass assignment | Autorización en servidor por rol + institución; rechazo de campos extras (`hasOnlyKeys`). | PASS |
| `CP-SEG-05` | Lab 2.1 / `A10` | SSRF hacia `http://169.254.169.254/latest/meta-data` o hosts internos | Allowlist estricta de destinos salientes (Supabase, Resend); nunca acepta URL arbitraria del usuario. | PASS |
| `CP-SEG-06` | Lab 2.2 / `A04/A05` | Subida de archivos ejecutables / payloads gigantes (> límite JSON) | No hay endpoint de carga binaria arbitraria; Express limita tamaño de cuerpo JSON. | PASS |
| `CP-SEG-07` | Lab 2.3 / `A03` | Inyección de comandos OS (`; cat /etc/passwd`, `$(whoami)`) | Cero uso de `child_process`/`exec`/`spawn` en `backend/src/**`. | PASS |
| `CP-SEG-08` | Lab 2.4 / `A04` | Abuso de lógica de negocio (metas <= 0, radios negativos, reabrir cerrada) | Invariantes de dominio puras rechazan valores fuera de rango e transiciones prohibidas. | PASS |
| `CP-SEG-09` | Lab 3.1 / `A03/A05` | XSS almacenado/reflejado (`<img onerror=...>`, `javascript:`) | `escapeHtml`, `CSP` sin `'unsafe-inline'` en `script-src`, `HttpOnly` y `X-Content-Type-Options: nosniff`. | PASS |
| `CP-SEG-10` | Lab 3.2 / `A01/A05` | CSRF mediante formulario externo sin `X-CSRF-Token` o con `Origin` ajeno | Guardias `origin` y `csrf-guard` devuelven `403`. | PASS |
| `CP-SEG-11` | Lab 3.3 / `A05` | XXE (`<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>`) | Servidor acepta exclusivamente `application/json`; cuerpos XML rechazados. | PASS |
| `CP-SEG-12` | Lab 3.4 / `A03` | SSTI (`${7*7}`, `#{7*7}`, `<%= 7*7 %>`) en entradas reflejadas en emails/Vistas | Plantillas de correo puramente funcionales en TS con escape literal. | PASS |

### Bloque 8: Infraestructura Docker, Transporte y UI (`CP-DOC` & `CP-UI`)

| ID | Título del caso | Artefacto evaluado | Resultado esperado | Estado |
| --- | --- | --- | --- | --- |
| `CP-DOC-01` | Validación sintáctica de `docker-compose.yml` | `docker-compose.yml` | `docker compose config --quiet` sale con código `0`. | PASS |
| `CP-DOC-02` | Construcción reproducible backend y frontend multi-stage | `backend/Dockerfile`, `frontend/Dockerfile` | Imágenes `351MB` (backend) y `74.9MB` (frontend) construidas sin root activo. | PASS |
| `CP-DOC-03` | Healthchecks en vivo y consumo acotado de memoria | Contenedores `proyecto-backend-1` y `proyecto-frontend-1` | Estado `healthy` en ambos y consumo RAM `~90.25 MiB` + `~15.93 MiB`. | PASS |
| `CP-DOC-04` | Borde seguro y cabeceras HTTP completas | `scripts/check-security-headers.mjs` | `27/27` comprobaciones PASS (`HSTS`, `CSP`, `X-Edge-Secret`, `403` sin secreto). | PASS |
| `CP-UI-01` | Navegación accesible por teclado y títulos dinámicos | `frontend/src/features/**` | Foco visible, etiquetas ARIA y `<title>` actualizado por ruta (`a11y` tests PASS). | PASS |

---

## 3. Evidencias integradas de ejecución de casos de prueba

### Bloque de evidencia CP-E1: Ejecución consolidada de los 1,345 casos funcionales y unitarios

1. **Descripción (para una persona no técnica):**
   Corrimos todos los robots de prueba internos del sistema (tanto los de la lógica del servidor como los de las pantallas web) para confirmar que los 1,345 escenarios descritos en este catálogo pasan sin un solo error después de nuestras últimas modificaciones.
2. **Artefacto y comando evaluado:**
   - Conjuntos completos de pruebas en `backend/src/**/*.test.ts` y `frontend/src/**/*.test.tsx`.
   - Comandos ejecutados:
     ```bash
     npm run test --workspace backend
     npm run test --workspace @save-a-life/frontend
     ```
3. **Captura de pantalla / Imagen:**
   ![Ejecución total de 1,345 pruebas aprobadas en backend y frontend](./assets/evidencias/ev-07-full-test-suite.png)
4. **Resultado:**
   - `backend`: **78 archivos / 887 pruebas aprobadas** (`Duration 14.28s`).
   - `frontend`: **57 archivos / 458 pruebas aprobadas** (`Duration 41.43s`).
   - **Total: 1,345 pruebas aprobadas, 0 fallidas, 0 omitidas**.
5. **Explicación del resultado:**
   La tasa del 100% de aprobación demuestra estabilidad estructural en reglas de dominio, contratos HTTP, manejo de sesiones, accesibilidad y caché en ambos extremos de la aplicación.
6. **Comentario:**
   Las pruebas se ejecutaron sin saltar aserciones y con datos completamente sintéticos.
7. **Conclusión:**
   El catálogo de casos de prueba (`CP-AUT` a `CP-UI`) queda validado con evidencia objetiva y reproducible.

### Bloque de evidencia CP-E2: Validación de seguridad defensiva sobre Laboratorios 1, 2 y 3

1. **Descripción (para una persona no técnica):**
   Para comprobar específicamente que el sistema resiste los 12 ataques típicos enseñados en los laboratorios de seguridad web (como robar base de datos, falsificar sesiones o inyectar código malicioso), ejecutamos una suite dedicada exclusivamente a simular esos ataques y verificar su bloqueo.
2. **Artefacto y comando evaluado:**
   - Archivo evaluado: `backend/src/security/security-verification.test.ts`.
   - Comando ejecutado:
     ```bash
     npm test --workspace backend -- src/security/security-verification.test.ts
     ```
3. **Captura de pantalla / Imagen:**
   ![Suite defensiva de 12 módulos para Labs Semana 13 y OWASP Top 10](./assets/evidencias/ev-05-security-labs-1-2-3.png)
4. **Resultado:**
   - `Test Files 1 passed (1)` | `Tests 12 passed (12)` | `Duration 1.21s`.
5. **Explicación del resultado:**
   Todos los módulos (`SQLi`, `Auth/MFA`, `Path Traversal`, `Access Control/IDOR`, `SSRF`, `File Upload`, `OS Command Injection`, `Business Logic`, `XSS`, `CSRF`, `XXE` y `SSTI`) pasaron las verificaciones defensivas en código fuente y ejecución real de middleware.
6. **Comentario:**
   Para detalle técnico por vector y mapeo OWASP Top 10 2021, consúltese el [Documento de Seguridad](./Documento-de-Seguridad.md).
7. **Conclusión:**
   Las defensas contra las 12 categorías de pentesting web quedan automatizadas como prueba de regresión permanente.
