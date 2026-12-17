# Revisión integral del frontend (3 roles) y correos abiertos para la demo

> Plan guardado el 2026-11-27. Este archivo es la bitácora de la tarea.

## Contexto

La demo ya está desplegada en `https://savealife.dev` (Vercel, más Render, Supabase y Resend). Al usarla, el usuario
encontró varios fallos del frontend, uno tras otro: «Sedes» sin hospitales que elegir y con latitud y longitud a mano
(`4b20dee`), un desplegable que no funcionaba y un 409 al confirmar como donante (`ef28066`). Arreglarlos de uno en
uno no basta. Hace falta una pasada completa por los tres roles: superadministrador (`/superadmin/*`), administrador
de hospital (`/hospital/*`) y donante (`/donante/*`), además de las rutas públicas de acceso.

El segundo objetivo es que cualquier persona que pruebe la demo reciba los correos (invitación, verificación,
recuperación), no solo las bandejas del usuario. Hoy el worker aplica RF-EML-04: con Resend, todo destinatario que no
esté en `EMAIL_INBOX_ALLOWLIST` queda `fallido`/`permanente` sin llegar a llamar a Resend
(`backend/src/modules/email-delivery/application/process-outbox.ts:59`,
`backend/src/composition-worker.ts:56`, `backend/src/config/env.ts:409-418`).

**Decisión del usuario (2026-11-27):** se añade un comodín explícito `EMAIL_INBOX_ALLOWLIST='*'`. La variable vacía
sigue sin enviar nada (falla cerrada).

**Dominio confirmado (2026-11-27):** en el panel de Resend, `savealife.dev` aparece como **Verified**, con la región
São Paulo (sa-east-1) y el DNS en Cloudflare. Según el panel, el dominio se verificó el 26 nov a las 23:43 y se
validaron SPF (CNAME `send`) y DKIM (TXT). Por tanto, Resend puede entregar a cualquier dirección y el comodín
funciona. Solo queda comprobar en Render que `EMAIL_FROM` use ese dominio (`…@savealife.dev`), no
`onboarding@resend.dev`. Se hace en el paso 4 de la verificación final.

## Flujo de agentes

Son tres subagentes `general-purpose`, lanzados con `Agent`, en este orden: **Auditor → Reparador → Revisor**. Cada
uno recibe el contenido de su rol de `.opencode/agent/*.md`, las skills que debe cargar con `Skill`, el alcance y las
rutas. Un PASS solo vale como gate si lo da el Revisor, que no escribió el código. El agente principal (yo) coordina,
copia los informes a la bitácora y no se adjudica PASS.

### Fase 1: Auditor (solo lectura de código)

- **Roles:** `tester.md`, `qa-reliability-engineer.md` y `frontend-accessibility-engineer.md`.
- **Skills:** `webapp-testing`, `browser-testing-with-devtools` (si no hay DevTools MCP, usa Playwright MCP), `break-ui`,
  `frontend-ui-engineering`, `save-a-life-domain` y `save-a-life-security-privacy`. Antes lee
  `.opencode/references/project-requirements.md`.
- **Entorno:** stack local completo, porque el buzón dev deja leer los correos y no gasta la cuota de Resend:
  `supabase start --workdir backend`, `npm run dev:backend`, `npm run dev:worker` y `npm run dev:frontend` (:5174) con
  `EMAIL_PROVIDER=dev-mailbox`. Las cuentas se crean con la semilla local.
- **Recorrido de punta a punta, con Playwright MCP y una captura por pantalla:**
  1. **Superadmin:** login, TOTP, tareas, hospitales (alta y autorización), sedes (mapa), administradores (invitar y
     reinvitar), solicitudes y su detalle, configuración, auditoría y step-up.
  2. **Hospital:** aceptar la invitación del correo, MFA, resumen, necesidades (crear, publicar, transicionar),
     respuestas, lotes, mapa de cobertura y altas asistidas.
  3. **Donante:** registro, verificar el correo, contraseña, onboarding, perfil (con cambio de correo), invitaciones
     (primera respuesta por correo y cambio desde la cuenta), historial y solicitudes de privacidad.
  4. **Públicas:** recuperar y restablecer la contraseña, enlaces caducados o reutilizados, 404, recarga en cada ruta
     protegida y cierre de sesión.
- **En cada pantalla revisa:** errores de consola y red (4xx/5xx inesperados), estados vacío, carga y error, textos
  confusos o en inglés, desplegables y formularios (como el caso de «Sedes»), accesibilidad (teclado, foco, etiquetas,
  contraste), responsive a 375 px, datos con el peor caso (`break-ui`) y fugas de PII en la interfaz o la consola.
  También revisa el código de cada página (`frontend/src/features/*/pages`), comentarios obsoletos incluidos (por
  ejemplo, `routes.tsx` «datos siguen demo hasta conectar F3») y `TasksPage.tsx:26-27`.
- **Salida:** tabla de hallazgos `H-01…` con rol, ruta, severidad (P0 bloquea, P1 roto, P2 confuso, P3 cosmético),
  pasos para reproducir, evidencia, causa probable (`archivo:línea`) y si toca el backend o el contrato. La copio a la
  bitácora.
- **Checkpoint:** si un hallazgo exige cambiar el contrato OpenAPI, una RPC o un ADR, se le pregunta al usuario antes
  de repararlo. Todo lo que sea solo frontend pasa directamente a la fase 2.

### Fase 2: Reparador

- **Rol:** `dev-frontier.md`. Para el comodín del correo usa además `dev-back.md`.
- **Skills:** `superpowers:systematic-debugging`, `superpowers:test-driven-development`, `incremental-implementation`,
  `frontend-ui-engineering`, `save-a-life-domain` y, para el correo, `save-a-life-security-privacy`.
- **Método:** por cada hallazgo, en orden de severidad, primero un test que falle (vitest junto a la página, con las
  ayudas de `frontend/src/test/renderRoute.tsx` y `*Api.ts`), luego el arreglo de la causa raíz en el código
  compartido y después el test en verde. Reutiliza lo que ya existe: `apiRequest`/`kindFor` en `lib/api/http.ts`, los
  componentes `components/states` y `components/ui`, y `LocationMap`.
- **Comodín de correo (unidad propia):**
  - `parseEmailList` en `env.ts` acepta `*` como única entrada y lo expone como, por ejemplo, `inboxAllowAll: true`.
    Si `*` va mezclado con correos, se rechaza.
  - `composition-worker.ts:56` pasa `inboxAllowlist = null` cuando `inboxAllowAll` es verdadero.
  - Tests: en `env.test` (`*`, vacía, mezcla inválida) y en `process-outbox` (vacía bloquea, `*` deja pasar).
  - Documentación: RF-EML-04 en `docs/1_Primeros_Alcances.md` (nota «modo demo `*`»), una enmienda de ADR-005 §7
    (decisión del usuario, con fecha), `docs/Deploy-Runbook.md` y el comentario de `render.yaml`.
- **Reglas:**
  - Un commit Conventional por cada unidad verificada, sin coautoría de Claude.
  - Se añaden solo los archivos propios; nunca `git add -A` (hay un `docs/patrones-por-implementar.md` ajeno sin
    seguimiento).
  - Nada de editar los archivos generados de OpenAPI.

### Fase 3: Revisor (solo lectura)

- **Roles:** `reviewer-front.md` y, para la unidad de correo, `security-privacy-auditor.md`.
- **Skills:** `code-review-and-quality`, `save-a-life-security-privacy` y `frontend-ui-engineering`.
- **Alcance:** `git diff 8576ebc..HEAD`. Comprueba cada hallazgo contra su arreglo y su test, y busca regresiones,
  accesibilidad, privacidad (nada de PII en logs ni en la interfaz) y la regla de que el comodín falle cerrado.
- **Salida:** PASS o FAIL con hallazgos. Si es FAIL, el Reparador corrige solo eso y se repite la revisión, con un
  máximo de 2 vueltas. Si sigue en FAIL, se informa al usuario.

## Verificación final (la ejecuto yo, con evidencia en la bitácora)

1. `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`, todos en verde.
2. `npm run test:e2e:real` (3 roles contra el stack local), en verde.
3. El Auditor vuelve a recorrer en local solo los hallazgos cerrados.
4. Con la aprobación del usuario: `git push` a `deploy/demo-bajo-costo` (Vercel redepliega). En Render se pone
   `EMAIL_INBOX_ALLOWLIST=*`, se comprueba que `EMAIL_FROM` sea `…@savealife.dev` y se hace **Manual Deploy**.
5. Prueba en `savealife.dev`: registrar un donante con una dirección que no estaba en la lista (por ejemplo, el
   correo de la universidad) y confirmar que llega. Mirar `app.email_outbox` / `app.email_attempts` (`enviado`).

El cierre del módulo lo aprueba el usuario.

## Riesgos

- **Cuota:** Resend Free permite 100 correos al día, y con `*` cualquiera los consume. Los límites de Auth ya existen
  (`AUTH_QUOTA`). Si hay abuso, se vuelve a la lista.
- **Datos de terceros reales:** probadores externos dejan su correo real en la demo. Hay que mantener el aviso
  académico (`ACADEMIC_DISCLAIMER`) y pedir datos personales sintéticos. Las cuentas de prueba se borran tras la demo
  (guía del runbook).

## Bitácora

### 2026-11-27 — Plan

- Plan creado. Decisión del usuario: comodín `EMAIL_INBOX_ALLOWLIST=*`. Dominio `savealife.dev` verificado en Resend (captura del panel). Fases 1–3 pendientes.

### 2026-11-27 — Fase 1: Auditor (subagente, solo lectura)

- Stack local (Supabase local, backend, worker y frontend :5174 con `dev-mailbox`). Línea base `test:e2e:real`: 16/16 PASS.
  Además, recorrido con Playwright de los 3 roles y las públicas, y axe-core WCAG 2 A/AA en 21 rutas, sin violaciones.
  Capturas en el scratchpad de la sesión (no van al repo).

| ID | Rol | Ruta | Sev. | Resumen | Causa probable | ¿Backend/contrato? |
|---|---|---|---|---|---|---|
| H-01 | Superadmin | /superadmin | P1 | «0 Solicitudes pendientes» aunque hay solicitudes pendientes | `TasksPage.tsx:23,55` cuenta `correction_request`, una tarea que la RPC nunca emite | no |
| H-02 | Superadmin | /superadmin → Revisar | P2 | El código opaco y «Revisar» abren Sedes sin filtrar; la tarjeta «Políticas por moderar» no tiene vista | `TasksPage.tsx:26-27,33,58` | no |
| H-03 | Superadmin | /superadmin/administradores | P2 | Los admins invitados no aparecen como «Invitado» y la reinvitación se hace a ciegas | `admin_invitations` no se expone en `listMemberships` | **sí** |
| H-04 | Superadmin | /superadmin/hospitales | P2 | «Sedes activas» cuenta también las sedes en revisión | `HospitalsPage.tsx:37,129` (falta `isApproved`) | no |
| H-05 | Superadmin | /superadmin/administradores | P3 | `a***@example.test` repetido: no se distingue a los administradores | el contrato solo entrega `emailHint` | **sí** / aceptar |
| H-06 | Superadmin | /superadmin/administradores | P2 | Jerga («AAL2 obligatorio») y un aviso que contradice el selector de hospital | `AdminsPage.tsx:91,216` | no |
| H-07 | Hospital/SA | /verificar-identidad | P2 | Al recargar antes del código pide «Configurar autenticador» y responde 409 | `VerifyIdentityPage.tsx:36,52-62` (el reto vive en memoria) | se mitiga en el frontend; el arreglo completo es de **contrato** |
| H-08 | Todos | /invitacion-administrador, /restablecer-contrasena | P2 | Un enlace ya usado muestra «Enlace vencido» | `auth/tokenStatus.ts:8` (todo 410 = vencido) | no |
| H-09 | Donante | /cambiar-correo, /activar-cuenta, /restablecer-contrasena | P3 | Un enlace ya usado dice «Enlace válido» | `ConfirmEmailChangePage.tsx:30` (no usa `getEmailChangePreview`), `ActivateAccountPage.tsx:16` | no, salvo reset (**contrato**) |
| H-10 | Hospital | /invitacion-administrador | P3 | El estado no se reinicia cuando cambia el token del `#` | `AdminInvitationPage.tsx:38-55` | no |
| H-11 | Donante | /donante/bienvenida | P2 | Aviso falso «Acción completada · Perfil completo» | `DonorLayout.tsx:39` + `InvitationsPage.tsx:20-24` | no |
| H-12 | Donante | /donante/invitaciones | P2 | Una invitación anulada se ve como activa; la fecha va sin etiqueta | `InvitationsPage.tsx:62-80` | no |
| H-13 | Donante | /donante/invitaciones/:id | P3 | El h1 pregunta por la asistencia aunque ya no se pueda responder | `InvitationDetailPage.tsx:83-85` | no |
| H-14 | Donante | /donante/solicitudes/nueva | P2 | El 409 por «una solicitud abierta por tipo» se muestra como un conflicto concurrente | `SaveErrorNotice.tsx:18`; la regla está en `privacy_requests.sql:159-162` | texto no; regla **sí** |
| H-15 | Superadmin | /superadmin/solicitudes/:id | P2 | Dice «completada» mientras la insignia marca «En ejecución» | `RequestDetailPage.tsx:134` | no |
| H-16 | Donante | /donante/perfil | P2 | Tras confirmar el cambio, el perfil sigue mostrando el correo anterior | `donor_records.sql:608` (claim del JWT); las sesiones no se revocan | **sí** (RPC) |
| H-17 | Hospital/Donante | cabecera | P3 | La identidad de la cabecera está fija en el código | `HospitalLayout.tsx:15-17`, `DonorLayout.tsx:49` | no |
| H-18 | Hospital | /hospital/necesidades/:id/lotes | P3 | Un lote de 0 personas se presenta como éxito | `NeedBatchesPage.tsx:50` | no |
| H-19 | Superadmin | /superadmin/auditoria | P3 | Orden ascendente y códigos crudos | `AuditPage.tsx:17,27-30` | no |
| H-20 | Hospital | `/hospital/necesidades/<no-UUID>/…` | P3 | Un 400 de lectura se muestra como «Error de conexión» | `components/states/ErrorState.tsx:19` | no |
| H-21 | Donante | /superadmin, /hospital | P3 | `denegado` lleva a /ingresar en vez de al área propia | `RequireRole.tsx:43` | no |
| H-22 | Donante | /ingresar | P3 | El destino tras ingresar es el perfil, no las invitaciones | `auth/session/destination.ts:3` | no |
| H-23 | Todos | varias | P3 | Textos incoherentes («No asistiré», «Corrección/Cambio de correo», «autorizadas», «RBC») | varias, véase el informe | no |
| H-24 | — | código | P3 | Comentarios obsoletos y código demo muerto | `routes.tsx:102`, `VerifyIdentityPage.tsx:31`, `lib/demoApi.ts`, `DevScenarioPicker.tsx` | no |
| H-25 | Todos | navegación a 375 px | P3 | «Cerrar sesión» tapa la última pestaña | `AppLayout.tsx:80-90` | no |
| H-26 | Donante | /donante/solicitudes | P3 | Las columnas muestran las fechas con formatos distintos | `donor/pages/RequestsPage.tsx` | no |

- Sin recorrer: acciones irreversibles (fecha final, desautorizar, revocar, eliminar), reintento de `delivery_failure`, reclamo del alta
  asistida y caducidad real por tiempo.
- Checkpoint con el usuario: H-03, H-05, H-07 (completo), H-09 (reset), H-14 (regla), H-16 y los tokens en la ruta del GET de vista previa.

### 2026-11-27 — Checkpoint con el usuario

- **H-16:** se arregla leyendo el correo de `auth.users` en lugar del claim del JWT (migración nueva; no se revocan sesiones).
- **H-03:** queda pendiente (mejora documentada; la reinvitación ya funciona).
- **H-07:** solo la mitigación del frontend, sin cambiar el contrato.
- **H-05, H-09 (reset), H-14 (regla) y tokens en la ruta del GET de vista previa:** se documentan como deuda, sin tocar el contrato.

### 2026-11-27 — Fase 2: Reparadores (subagentes)

- **Comodín de correo:** `7a5bb91 feat(email)` (`env.ts` `inboxAllowAll`; `composition-worker.ts` `resolveInboxAllowlist`) y
  `e64848b docs(email)` (RF-EML-04, enmienda de ADR-005 §7, runbook y `render.yaml`).
  - Tests en `env.test.ts` y `composition-worker.test.ts`, primero en rojo y luego en verde. Backend: 869 tests en verde.
  - Comportamiento: lista vacía = falla cerrada; `*` = sin filtro; `*` mezclado con correos = configuración rechazada.
- **Frontend:** 21 hallazgos arreglados con TDD, en commits atómicos de `1476757` a `9e41d9f`
  (H-01, 02, 04, 06, 07 mitigación, 08, 09 solo cambio de correo y activación, 10–15, 17–26).
  - Frontend: 450 tests en verde; typecheck y lint en verde.
  - A revisar: H-17 (`displayName`/`hospitalName` solo en memoria), H-21 (el guard se recalcula al cambiar de rol) y
    H-25 (no verificado a 375 px en un navegador real).
- **H-16 (parcial):** `0ea6fd7 fix(donor-records)` añade la migración `20261127000000_profile_email_from_auth_users.sql`.
  - `update_own_participation` (DEFINER) usa `app.user_email(app.jwt_sub())`. `EXPECTED_SCHEMA_VERSION=20261127000000`.
  - Quedan pendientes `get_own_donor_profile` y `complete_own_onboarding`: son INVOKER y no tienen acceso a `auth.users` sin
    ampliar privilegios. Lo marca como `todo` el pgTAP `21_profile_email_source.test.sql`.
  - Propuesta, sujeta a decisión del usuario: helper DEFINER `app.own_email()` (solo `auth.uid()`, grant a `authenticated`).
  - Verificación: pgTAP 1204 (2 todo), integración 227/227, backend 869/869.
  - **Al desplegar hay que aplicar la migración en el Supabase remoto**; si no, el readiness falla.
- **H-16 (completo):** el usuario aprobó el helper `app.own_email()`. Commit `cf3d6a2`, migración `20261127010000_own_email_helper.sql`
  (DEFINER de `postgres`, sin argumentos, `EXECUTE` solo para `authenticated`). Las tres RPC de perfil leen ya el correo de
  `auth.users`. `EXPECTED_SCHEMA_VERSION=20261127010000`. pgTAP 1211/1211, integración 227/227, backend 869/869.
  Enmienda en ADR-003 regla 6 (ocho DEFINER de `postgres`); ADR-006 no cambia.
  **Al desplegar: aplicar en el remoto `20261127000000` y `20261127010000`.**

### 2026-11-27 — Fase 3: Revisor (subagente, solo lectura) — **PASS**, vuelta 1

- **Ejecutado:**
  - `npm test`: 52, 15, 869 y 450 tests.
  - `npm run lint`, typecheck incluido.
  - `test:backend:db`: 1211 tests.
  - Comprobación con `psql` local: hay 8 DEFINER de `postgres`. `own_email` solo la ejecuta `authenticated`. Las RPC de
    perfil siguen siendo INVOKER y el trigger `donor_profiles_guard` sigue activo. Los cuerpos recreados no cambian salvo
    el correo.
  - El comodín falla cerrado.
- **Menores, no bloqueantes:**
  - R-1: una ejecución `fallida` se anuncia «en ejecución» (`RequestDetailPage.tsx:135`).
  - R-2: `ActivateAccountPage` y `ConfirmEmailChangePage` no reinician el estado al cambiar el token.
  - R-3: la cabecera del donante conserva el nombre de la sesión tras el onboarding.
  - R-4: `?estado=constructor` en Sedes (`Object.hasOwn`).
  - R-5: el comentario de `20261127000000` dice «pendiente», pero ya lo resolvió `20261127010000`. Solo se anota aquí,
    porque una migración aplicada no se edita.
- **Sin verificar:** e2e, integración, Bruno backend y la vista real a 375 px.
- **Correcciones de los menores** (Reparador de frontend): `7982168` (R-1), `b1eb4a6` (R-2), `69ad1d7` (R-3) y `308f83c` (R-4).
  Frontend: 455 tests en verde; lint en verde. Revisión, vuelta 2, en curso.

### 2026-11-27 — Verificación final (agente principal)

- `npm run build`: exit 0. Solo aparece el aviso de que un chunk pasa de 500 kB.
- `npm run test:e2e:real`: 16/16 PASS contra el stack local. El `code 143` del final es el SIGTERM del cierre.
- `npm test`, typecheck y lint: en verde según la vuelta 1 del Revisor. Lint y frontend se repitieron después de R-1 a R-4.
- **Revisión, vuelta 2 (R-1 a R-4): PASS.** Frontend: 455 tests en verde; lint en verde.
  - Queda un menor abierto (R-6): `TokenConfirmCard` conserva «hecho» si se abre otro enlace válido en la misma pestaña
    (`/cambiar-correo`, `/verificar-correo`).
  - El arreglo propuesto es `key={token}` en la tarjeta. No se aplicó porque ya se llegó al máximo de 2 vueltas de
    revisión; queda a decisión del usuario.

### Pendientes (deuda documentada, decisión del usuario 2026-11-27)

- H-03: los administradores invitados no se ven como «Invitado». Requiere cambiar el contrato y la RPC.
- H-05: `emailHint` no basta para distinguir administradores.
- H-07: falta el arreglo completo, que exige que la sesión indique si hay factor o reemita el reto.
- H-09: no hay GET de vista previa para el restablecimiento de contraseña.
- H-14: nombre y correo comparten el tipo `correccion`, así que una corrección pendiente bloquea la otra.
- Tokens de un solo uso en la ruta del GET de vista previa (registros de acceso).
- R-6, descrito arriba.
- Despliegue (paso 4):
  - aplicar las migraciones `20261127000000` y `20261127010000` en el Supabase remoto antes del redeploy de Render, porque
    el readiness exige la versión `20261127010000`;
  - `EMAIL_INBOX_ALLOWLIST=*`;
  - comprobar `EMAIL_FROM`;
  - Manual Deploy y push.
