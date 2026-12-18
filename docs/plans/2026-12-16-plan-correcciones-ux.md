# Plan de correcciones UX — Save a Life

Fecha: 2026-12-16
Fuente: evaluación UX con Playwright + revisión independiente (deepseek) + verificación directa.
Insumos: `docs/plans/2026-12-16-evaluacion-ux-usabilidad.md`, `.local/eval-ux-hallazgos.md`,
`.local/reporte-revision-ux-deepseek.md` y reporte técnico de arreglos (subagente run 60b10481, 72 KB).

Decisiones aprobadas por el usuario:
- D1: incluir la dirección de sede en el correo de invitación (supera formalmente la
  «matriz mínima» documentada en `20261022070000_invitation_claim_display.sql`).
- D2: reenvío del correo como autoservicio del donante (opción A); endpoint hospital opcional después.
- D3: borrador sin edición/parcial (solo copy); primera respuesta in-app (M1-B) queda P3 con ADR.
- No se quita la restricción SQL del 409 de primera respuesta (`review_fixes.sql:289`):
  la primera respuesta por correo verificado es decisión de seguridad/auditoría de canal.

Regla transversal: un escritor por slice; revisión independiente inmediata tras cada
slice; nadie aprueba su propio artefacto; al tocar contrato se regenera con el flujo del
proyecto (`npm run openapi:types`), nunca a mano.

---

## Slice 0 — Persistencia y baseline (este documento)

- Escribir este plan en `docs/plans/2026-12-16-plan-correcciones-ux.md`.
- Validar baseline: `npm test` en `frontend/` y `backend/` antes de empezar.

## Slice 1 — Copy y estados P0 (Bloque 6: m2 m3 m6 m9 m10 m11 m12 m13)

Escritor: `dev-frontier`. Gate: `reviewer-front`. Sin contrato ni SQL.

- Header hospital: `frontend/src/features/hospital/HospitalLayout.tsx:18`
  `accountRole={'Hospital'}` (hoy pasa `displayName` → nombre duplicado, M7).
- Plural 1/1: helper `plural(n, singular, plural)` en
  `frontend/src/features/hospital/pages/NeedDetailPage.tsx:31` y
  `frontend/src/features/hospital/pages/NeedBatchesPage.tsx:65` (m2).
- `frontend/src/components/states/EmptyState.tsx`: `title` obligatorio (quitar default
  «Sin resultados»). Mantener «Sin resultados» solo en vistas con filtros
  (`SitesPage.tsx:154`, `AuditPage.tsx:85`); títulos de primer uso en
  `SummaryPage.tsx:38`, `TasksPage.tsx:67`, `NeedResponsesPage.tsx:48`,
  `AdminsPage.tsx:132`, `RequestsPage.tsx:19,65`, `NeedsPage.tsx:20`,
  `NeedBatchesPage.tsx:82`, `HistoryPage.tsx:37`, `InvitationsPage.tsx:103`,
  `AssistedSignupsPage.tsx:126`. En `InvitationsPage.tsx:103` eliminar la contradicción
  título/mensaje (m3).
- Copy por flujo en `TokenStatusView` (`used`/`expired` con salida real por flujo):
  `VerifyEmailPage.tsx`, `ConfirmEmailChangePage.tsx`, `ResetPasswordPage.tsx`,
  `InvitationLinkPage.tsx` (m6). Defaults intactos para flujos genéricos.
- `NeedBatchesPage.tsx:58`: «No se envió ningún correo. Crea una necesidad nueva con un
  radio mayor o prueba más tarde.» (m9).
- Vocabulario canónico «Crear cuenta» / «Ingresar» / «Correo electrónico» (m11):
  `PublicLayout.tsx:25` (Registrarme→Crear cuenta), `HomePage.tsx:30`,
  `LoginPage.tsx:42` (h1 Iniciar sesión→Ingresar; ajustar suites que localizan por h1:
  `RequireRole.test.tsx`, `VerifyIdentityPage.test.tsx`, `ProfilePage.test.tsx`,
  `SuperadminReal.test.tsx`), `LoginForm.tsx:53`, `AssistedSignupsPage.tsx:93`,
  `ProfilePage.tsx:130`, `AdminsPage.tsx:179`.
- Superadmin legible (m12): `RequestDetailPage.tsx:196` (explicar step-up sin jerga),
  `AuditPage.tsx:37` («append-only» → lenguaje llano), `AdminsPage.tsx:139`
  («pista»→«referencia parcial»). `SitesPage.tsx`: sincronizar filtros con URL
  (`setSearchParams`) para que refrescar/enlazar conserve estado.
- Etiquetas unificadas de respuesta (m10): módulo compartido (p. ej.
  `frontend/src/features/invitation/labels.ts` o `shared/labels.ts`) con una sola
  frase para `rechazada` (recomendado «No podrá asistir» para hospital y «No podré
  asistir» como texto del donante; decidir una y documentar). Reemplazar duplicados en
  `NeedResponsesPage.tsx:14-15,72`, `hospital/labels.ts:21`, `donor/labels.ts:16`.
- `InvitationLinkCard.tsx`: verificar que ambas ramas de `text.note` muestran
  `INTENT_NOTICE` (límites clínicos); añadir si falta (m15, parte frontend).

Pruebas: `states.test.tsx`, `HospitalReal.test.tsx` (añadir caso 1/1:
«1 invitación creada y 1 correo en cola de envío.»), `NeedPages.test.tsx`,
`HomePage.test.tsx:16-22`, `InvitationsPage.test.tsx:120`,
`TokenStatusView.test.tsx:12-25`, `EmailLinkPages.test.tsx`.

## Slice 2 — TOTP y perfil (Bloque 8: m7 m14)

Escritor: `dev-frontier`. Gate: `reviewer-front`. Solo frontend.
NOTA: secuencial con Slice 1 (ambos tocan `RequireRole.test.tsx`).

- `CODE_SHAPE` a `/^[0-9]{6}$/` + `maxLength={6}` en
  `frontend/src/features/auth/pages/VerifyIdentityPage.tsx:16,154` y
  `frontend/src/features/superadmin/components/StepUpPanel.tsx:9,69`; mensajes
  «Ingresa el código de 6 dígitos de tu aplicación.» Backend/Supabase ya validan 6;
  sin cambio de contrato.
- `frontend/src/lib/rememberNull.ts`: deduplicar la promesa en vuelo (`pending`
  compartido, `.finally` limpia; error no cachea `missing`) para eliminar el doble
  404 de `/donors/me/profile` (DonorLayout + ProfilePage). `reloadProfile` sigue
  creando wrapper nuevo para invalidar tras crear/actualizar perfil.

Pruebas: `rememberNull.test.ts` (dos llamadas concurrentes → 1 `load`), ajustar
`RequireRole.test.tsx:41` y `ProfilePage.test.tsx:68` (2 GET → 1),
`VerifyIdentityPage.test.tsx` (rechaza 5/7/8 dígitos).

## Slice 3 — Correo accionable y plazo en Lima (Bloque 1: M2 M3 m15)

Escritor: `dev-back`. Gates: `reviewer-back` + `clinical-safety-reviewer`. Sin contrato.

- `backend/src/modules/email-delivery/templates/common.ts`: tipo `ComposeLink`
  `string | { url, label, button? }`; botón HTML estilizado con `escapeHtml`; en texto
  plano `label: url` si difieren. Mismas reglas para `extraLinks`. NO tocar
  `actionLink`, `TOKEN_PATTERN` ni generación de tokens.
- `backend/src/modules/email-delivery/templates/invitacion.ts`: botones
  «Sí, quiero asistir» / «No podré asistir» (párrafo introductorio corto en vez de
  etiqueta larga). Mantener `INTENT_NOTICE`.
- `backend/src/modules/email-delivery/application/email-payload.ts:58-60`:
  `formatDeadline` con `Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima',
  hourCycle: 'h23' })` + «· Lima, UTC−5» (idéntico al frontend). Helper en
  `format-date.ts` nuevo si conviene. Lima no tiene DST; `America/Lima` estable.

Pruebas: `templates.test.ts` (botones con token en fragmento, aserciones de
`<a>` actualizadas, escape de hospitalName/sitePublicName/labels, `INTENT_NOTICE`),
`email-payload.test.ts` (plazo Lima, payloads con `deadline` explícito),
`process-outbox.test.ts`.

## Slice 4 — Registro coherente (Bloque 7: m1)

Escritor: `dev-back`. Gates: `reviewer-back` + `security-privacy-auditor`. Sin migración.

- `email-payload.ts`: `intent?: 'recovery' | 'password_setup'` en payload sellado
  (clave `intent` en `KEYS`, validado en `openEmailPayload`; default `'recovery'`
  para payloads legados en cola).
- `templates/recuperacion.ts`: variante con `intent='password_setup'` → asunto
  «Crea tu contraseña para activar tu cuenta» y párrafos de registro, no de
  restablecimiento.
- `donor-records-service.ts:174-193` sella `intent: 'password_setup'`;
  `action-tokens-service.ts:130-146` sella `intent: 'recovery'` explícito.
  SQL/RPC/TTL/rate-limits/idempotencia intactos.

Pruebas: `templates.test.ts` (2 variantes de asunto/cuerpo, sin token en asunto),
`email-payload.test.ts` (ida/vuelta `intent`, payload legado sin `intent`,
valores inválidos rechazados), `process-outbox.test.ts`, tests de servicios que
inspeccionan el payload sellado.

## Slice 5 — Home y activación (Bloque 4: M5 m4)

Escritor: `dev-frontier`. Gate: `reviewer-front`. Sin contrato. Depende de Slice 1 (copy canónico).

- `frontend/src/features/auth/pages/ActivateAccountPage.tsx`: sin token → tarjeta
  informativa (no `TokenStatusView invalid`): «Activa tu cuenta con el enlace del
  hospital», «El enlace vence en 24 horas y sirve una sola vez.», salidas
  «Ya activé mi cuenta: Ingresar» y «Volver a inicio». `TokenStatusView` solo con
  token fallido, con `copy` propio: used «Enlace ya utilizado… pide al hospital un
  enlace nuevo», expired «Enlace vencido… cada enlace vence en 24 horas», invalid
  «Revisa que hayas abierto el enlace completo del correo o pide uno nuevo al
  hospital.»
- `ValidInvitation` (~`:70-90`): añadir «Este enlace vence en 24 h y sirve una sola
  vez.»
- `HomePage.tsx:33`: CTA «Reclamar alta asistida» → «Activar cuenta con enlace del
  hospital».
- No revelar si un enlace existió; conservar `DevStatusPicker` en DEV y el flujo con
  token válido (preview GET + claim POST).

Pruebas: `ActivateAccountPage.test.tsx:12-15` (sin token ya NO muestra «Enlace no
disponible»; assert «24 h»/«un solo uso»), `HomePage.test.tsx`,
`EmailLinkPages.test.tsx`, mantener 410/404 y dev picker.

## Slice 6 — Borradores y confirmaciones (Bloque 5: M6 m8 m5)

6a Escritor: `backend-data-engineer` → Gate: `reviewer-back` (migración).
6b Escritor: `dev-frontier` → Gate: `reviewer-front` (UI).

- 6a — Nueva migración (posterior a `20261127010000_own_email_helper.sql`) con
  `create or replace function api.transition_own_need` copiando la vigente
  (`20261022050000_invitation_cascades.sql:91-150`) y permitiendo
  `borrador vencido → cancelada` (hoy `v_visible='vencida'` bloquea todo).
  `cerrada/cancelada` siguen terminales; `borrador vencido → activa` y
  `activa vencida → activa` siguen bloqueados. Actualizar
  `backend/src/modules/need-records/domain/need-state.ts` y sus tests a la misma
  semántica.
- 6b — UI: extraer patrón reutilizable `useInlineConfirm`/`InlineConfirm` desde
  `NeedDetailPage.tsx:40-70` (refs `confirmRef`/`cancelRef`/`returnFocusRef`, foco);
  confirmación previa a «Publicar e invitar» (`:123`) y a «Solicitar lote»
  (`NeedBatchesPage.tsx:44`) explicando que se enviarán correos; botón «Cancelar
  necesidad» visible para `borrador` y `vencida`; copy en `CreateNeedPage`:
  «Guardar borrador guarda una necesidad completa sin publicarla; no se puede editar
  después.» (m5/N5 resuelto con copy; NO relajar `NOT NULL`/checks de `app.needs`).
- Accesibilidad: confirmaciones operables por teclado, foco gestionado, deshabilitar
  mientras `pending` (evita doble disparo; idempotencia backend ya cubre).

Pruebas: `need-state.test.ts`, `security-verification.test.ts:223`, integración SQL
de `api.transition_own_need` con expiración (borrador vencido → cancelada; no
activa; cerrada/cancelada terminal), `HospitalReal.test.tsx` (cancelar borrador
activo/vencido; no publica sin confirmar), `NeedPages.test.tsx` (confirmación de
«Solicitar lote», copy m9 si queda pendiente del Slice 1).

## Slice 7 — Dirección de sede en la invitación (Bloque 2: M4) [contrato]

Gate previo: `solution-architect` (contrato aditivo + supersedes de la decisión de
matriz mínima de `20261022070000` — aprobado por D1).
7a Escritor: `backend-data-engineer` → Gates: `reviewer-back` + `security-privacy-auditor`.
7b Escritor: `dev-frontier` → Gate: `reviewer-front`.

- 7a — Migración nueva redefiniendo:
  `api.get_invitation_action_preview` (añadir `'publicAddress', s.public_address`,
  manteniendo guards/validaciones actuales) y `app.invitation_item` (lista cerrada 10
  → 11 campos). Sin grants/policies nuevas: lectura dentro de RPC `SECURITY DEFINER`
  con guards existentes. Solo `public_address`; NUNCA `coordinates`.
  `api.worker_claim_due_outbox` (`20261022070000`): `display` de `kind='invitacion'`
  añade `publicAddress` (nueva migración que documente la superación de la decisión
  de matriz mínima, D1).
- Contrato: `docs/openapi.json` añade `publicAddress` (string, 1..240, requerido) a
  `InvitationActionPreviewEnvelope.data` y `InvitationListItem`; regenerar
  `backend/src/contract/openapi.ts` y `ratified-schemas.generated.json` con el flujo
  del proyecto. NO ampliar `OwnHospitalSite`.
- Backend TS: `invitations.ports.ts` (`ActionPreview`, `InvitationItem` +
  `publicAddress: string`), `invitations-rpc-gateway.ts` (`parseItem` 11 campos,
  `previewAction`), `email-payload.ts` (`EmailContext.display.publicAddress`),
  `templates/invitacion.ts` («Sede: {sitePublicName} — {publicAddress}», con
  `escapeHtml`).
- 7b — Frontend: `frontend/src/features/invitation/api.ts:10` (`str(..., 240)`),
  `InvitationLinkCard.tsx` (fila «Dirección»), `donor/types.ts` + `donor/api.ts:73-79`
  (`DonorInvitation.publicAddress`), `InvitationDetailPage.tsx:90-95` (fila
  «Dirección»), fixtures demo y tests.

Pruebas: `invitations-rpc-gateway.test.ts` (parseo 11 campos, preview),
`invitations-service.test.ts`, `templates.test.ts` (dirección visible y escapada),
`email-payload.test.ts`/`process-outbox.test.ts` (display con `publicAddress`),
integración/RLS (donante solo sus invitaciones), `InvitationLinkPage.test.tsx`,
`InvitationsPage.test.tsx`, `DonorStates.test.tsx`.

## Slice 8 — Reenvío del correo de invitación (Bloque 3: M1, opción A) [contrato]

Gates previos: `solution-architect` (endpoint nuevo) + `security-privacy-auditor`
(rotación de tokens, IDOR, rate limit) + `qa-reliability-engineer` (dueño único de
pruebas de idempotencia/concurrencia). Depende de Slice 3.
Escritor backend: `backend-data-engineer`; frontend: `dev-frontier`.
Gates: `reviewer-back` + `reviewer-front`.

- `POST /api/v1/donors/me/invitations/:invitationId/resend` (202 neutro, mensaje
  «Si la invitación puede reenviarse, recibirás un correo nuevo.»):
  `donorWrite`, `noQuery`, `canonicalId`, `requireIdempotencyKey`, `no-store`,
  `Referrer-Policy: no-referrer`; `compileOperation('resendOwnInvitationDelivery')`
  en OpenAPI + regeneración de contrato.
- Servicio `resendOwn`: limiter por donante (1/5 min, 3/24 h), fingerprint
  `[invitationId]`, genera par nuevo de tokens + `sealedPayload` (mismo esquema de
  `prepare()`), RPC técnica.
- RPC nueva migración `api.resend_own_invitation_delivery(p_key, p_hash,
  p_invitation_id, p_slot)`: `d_require('{donante}')`, busca por
  `invitation_id + donor_id = app.jwt_sub()` (anti-IDOR; not_found si no existe),
  locks need→invitation (orden D3), `peek_idempotency` (replay → accepted sin nuevo
  outbox), valida `need_status='activa'`, `validity='activa'`, `response='sin_respuesta'`,
  `token_consumed_at is null`, donante activo; cancela outbox `pendiente` previo de
  esa invitación; rota `confirm_token_hash`/`reject_token_hash` (invalida enlaces
  anteriores) y `token_consumed_at=null`; `delivery='pendiente'`;
  `app.enqueue_email(...)`; auditoría `invitacion.reenviada` sin PII;
  `claim_idempotency`; reply `accepted`. Cooldown consultando `app.email_outbox`
  (`kind='invitacion'`, `invitation_id`); índice opcional
  `(invitation_id, kind, created_at)` si el revisor lo pide.
- Frontend `InvitationDetailPage.tsx`: botón «Reenviar correo de invitación» solo en
  `firstResponsePending` (líneas ~122), estado de carga, mensaje neutro y
  SuccessNotice «…El enlace anterior dejará de servir.». Nueva función
  `resendInvitation(invitationId)` en `frontend/src/features/donor/api.ts` con
  cabecera de idempotencia.
- No quitar la restricción del 409 (`review_fixes.sql:289`); el detalle mantiene el
  texto que explica que la primera respuesta se hace desde el correo.

Pruebas (qa-reliability-engineer): doble clic/dos claves/concurrencia → un solo
correo en outbox; replay idempotente (misma clave → accepted sin segundo envío);
IDOR con otro donante; bloqueado si respondida/consumida/necesidad cerrada; cooldown
429/202 neutro; router/service tests de fingerprint y limiter;
`DonorStates.test.tsx`/`InvitationDetailPage` (botón visible solo
`firstResponsePending`, llamada con idempotency key, estados de error).

## Slice 9 — Verificación E2E y sincronización

- Re-ejecutar los flujos Playwright de la evaluación (donante, hospital, activación,
  borradores, correo de invitación con botones/hora Lima/dirección) sobre el sistema
  corregido; registrar PASS/pendientes en la bitácora de este documento.
- Sincronizar documentación afectada (contrato regenerado, referencias de copy).
- Actualizar memoria Engram del proyecto con el resultado final.

## Orden y dependencias

1 → 2 (secuenciales, test compartido); 3 → 4 → 7a (misma área de plantillas, nunca
dos escritores a la vez en `common.ts`/`email-payload.ts`); 5 tras 1; 6a/6b
independientes (6b puede avanzar en paralelo con 7a si no comparten rutas — no las
comparten); 8 tras 3 y con aprobaciones de contrato; 9 al final.

---

## Bitácora de ejecución

Estado general: **En progreso** (rama `fix/ux-corrections`).

| Slice | Estado | Escritor | Revisión / Gates | Verificación |
|-------|--------|----------|------------------|--------------|
| Slice 0 — Baseline | Completada | Senior | — | `npm test --workspace @save-a-life/frontend` (57/464 PASS), `npm test --workspace backend` (78/887 PASS) |
| Slice 1 — Copy y estados P0 | Completada | `dev-frontier` | `reviewer-front`: **PASS** | `frontend` `test` (57/464), `typecheck`, `lint`, `build` PASS |
| Slice 2 — TOTP y perfil | Completada | `dev-frontier` | `reviewer-front`: **PASS** (tras corrección de `maxLength={6}`/`paste`) | `frontend` `test` (59/488), `typecheck`, `lint` PASS |
| Slice 3 — Correo accionable y plazo en Lima | Completada | `dev-back` | `reviewer-back`: **PASS**, `clinical-safety-reviewer`: **PASS** | `backend` `test` (78/895), `typecheck`, `lint` PASS (commit `b91372d`) |
| Slice 4 — Registro coherente | Completada | `dev-back` | `reviewer-back`: **PASS**, `security-privacy-auditor`: **PASS** | `backend` `test` (78/912), `typecheck`, `lint` PASS |
| Slice 5 — Home y activación | Completada | `dev-frontier` | `reviewer-front`: **PASS** | `frontend` `test` (59/491), `typecheck`, `lint` PASS |
| Slice 6 — Borradores y confirmaciones | Completada (6a y 6b; pgTAP/integración diferido a Slice 9) | `backend-data-engineer` / `dev-frontier` | `reviewer-back`: **PASS**, `reviewer-front`: **PASS** | `backend` `test` (78/914), `lint` PASS; `frontend` `test` (60/499), `lint` PASS |
| Slice 7 — Dirección de sede en invitación | Completada (7a y 7b; pgTAP/integración diferido a Slice 9) | `backend-data-engineer` / `dev-frontier` | 7a: `solution-architect`, `reviewer-back`, `security-privacy-auditor` **PASS**; 7b: `reviewer-front` **PASS** | `backend` (78/919), `frontend` (60/512), `mock-api` (52), `web` (15), `openapi:api:check`, `typecheck --workspaces` PASS |
| Slice 8 — Reenvío del correo de invitación | En progreso (8 backend) | `backend-data-engineer` / `dev-frontier` / `qa-reliability-engineer` | `solution-architect`: Aprobado con patrón H1 + ADR-003 (autorizado por usuario) | — |
| Slice 9 — Verificación E2E y sincronización | Pendiente | Senior | — | — |
