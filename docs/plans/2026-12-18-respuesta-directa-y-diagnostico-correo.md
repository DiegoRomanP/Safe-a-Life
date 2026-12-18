# Plan y Bitácora: Respuesta directa en cuenta de donante y diagnóstico seguro de correo

**Fecha:** 2026-12-18  
**Rama:** `feat/direct-invitation-response` (desde `deploy/demo-bajo-costo` en `0102643`)

## Contexto y diagnóstico

1. **Respuesta directa bloqueada en cuenta:** `api.change_own_invitation_response` (`20261022110000_review_fixes.sql`) y `InvitationDetailPage.tsx` rechazaban responder invitaciones cuyo estado seguía en `sin_respuesta`, obligando a usar los botones del correo (`recordInitialInvitationResponse`). Si el correo no llegaba o caía en spam, el donante no podía aceptar la invitación desde `/donante/invitaciones/:invitationId`.
2. **Diagnóstico de entrega de correo:** El worker (`process-outbox.ts` / `worker-loop.ts`) registraba `worker.ciclo` con `code: 'OK'` aun cuando los mensajes fallaban por `EMAIL_INBOX_ALLOWLIST` (lista cerrada por defecto con `EMAIL_PROVIDER=resend`), payload inválido o error HTTP de Resend, sin emitir un código de causa seguro (sin PII).

## Fases ejecutadas

### Fase 1 — Migración SQL y observabilidad segura del worker
- `0fd93a2` — `feat(invitations): allow initial response from donor session`:
  - Nueva migración `backend/supabase/migrations/20261218010000_allow_direct_session_invitation_response.sql`.
  - `api.change_own_invitation_response` permite responder desde `sin_respuesta` (`confirmada` o `rechazada`) mientras la invitación siga `activa` y la necesidad no sea terminal.
  - Si es respuesta inicial (`v_is_initial`), marca `token_consumed_at = coalesce(token_consumed_at, v_recorded)` (dejando `gone` el enlace previo del correo), cancela la fila `pendiente` propia en `app.email_outbox` respetando el orden de locks D3 (`needs -> invitations -> email_outbox`), inserta historial con `channel = 'sesion'` y audita `invitacion.respondida` con `actor_kind = 'usuario'`.
  - Añade validación de ausencia de solicitud de `eliminacion` `en_ejecucion` al confirmar y preserva la cascada de `meta_alcanzada` y reapertura al retirar confirmación.
- `66a69a7` — `feat(email): log safe failure codes in outbox worker`:
  - `backend/src/shared/observability/logger.ts`: agrega `'worker.envio'` a `LogEvent`.
  - `backend/src/modules/email-delivery/application/process-outbox.ts`: agrega `onOutcome` con códigos seguros sin PII ni tokens (`ALLOWLIST_BLOCKED`, `PAYLOAD_INVALID`, `EXPIRED`, `PROVIDER_HTTP_<status>`, `PROVIDER_TRANSIENT`, `PROVIDER_UNCERTAIN`, `PROVIDER_PERMANENT`, `RECORD_FAILED`).
  - `backend/src/modules/email-delivery/application/worker-loop.ts`: registra `PARCIAL` o `CON_FALLOS` en `worker.ciclo` cuando hubo fallos, reintentos u omisiones.
  - `backend/src/composition-worker.ts`: conecta `onOutcome` a `logger.log('warn', { event: 'worker.envio', code })`.

### Fase 2 — Frontend, OpenAPI y pruebas
- `dc48e1e` — `chore(db): bump expected schema version to 20261218010000` (`backend/src/shared/persistence/schema-version.ts`).
- `5c9b2ce` — `feat(frontend): allow direct donor response on invitation detail`: elimina la restricción `firstResponsePending` en `InvitationDetailPage.tsx` para mostrar siempre los botones «Confirmar intención de asistir» y «No podré asistir» cuando la invitación está activa, actualiza `donorApi.ts` (`allowFirstResponse: true`) y `InvitationsPage.test.tsx`.
- `8f49a41` — `docs(openapi): clarify initial and changed donor invitation response`: actualiza `docs/openapi.json` y regenera artefactos con `npm run openapi:types`.
- `84f3664` — `test(invitations,email): verify direct response SQL and worker diagnostics`: amplía `14b_invitation_rpc_b.test.sql` (67 aserciones), `process-outbox.test.ts` y `worker-loop.test.ts`.
- Limpieza posterior de comentarios obsoletos en `InvitationDetailPage.tsx` y `donorApi.ts`.

### Fase 3 — Verificación, migración remota y revisión
- **Backend Vitest:** 80 archivos, 931/931 pruebas en verde (`npm run test --workspace backend`).
- **Frontend Vitest:** 63 archivos, 535/535 pruebas en verde (`npm run test --workspace @save-a-life/frontend`).
- **Typecheck, Lint y OpenAPI:** `npm run typecheck`, `npm run lint` y `npm run openapi:api:check` en 0.
- **pgTAP local (`npm run test:backend:db`):** 21/22 suites en verde incluyendo `14b_invitation_rpc_b.test.sql` (67 aserciones); `09_privacy_execution.test.sql` falló por usuarios sembrados previamente en `auth.users` (`worker@example.test`) en la instancia local.
- **Supabase remoto (`supabase db push --remote --workdir backend --yes`):** migración `20261218010000_allow_direct_session_invitation_response.sql` aplicada en el proyecto `Save-a-life (comszbhkcodnbnvtccli)`.
- **Playwright:** verificación en Chromium real contra Vite dev server interceptando `/api/v1/**` sobre `/donante/invitaciones/f52f19e3-e4de-4153-ae37-7989844768bb` (`sin_respuesta` -> clic en «Confirmar intención de asistir» -> `PATCH` `{ response: 'confirmada' }` -> estado «Intención confirmada» y `aria-disabled="true"` conservando el foco): `PLAYWRIGHT_CHECK_PASS`.
- **Revisión independiente de código:** subagente de solo lectura (`research`) dictaminó **PASS** en las 4 métricas (respuesta directa funcional, seguridad/privacidad/RLS/D3/cero PII, observabilidad del worker y calidad de código).

## Pendiente operativo fuera del repositorio
- Verificar en Render que `EMAIL_INBOX_ALLOWLIST` incluya las bandejas de prueba o `*` (modo demo) y revisar los nuevos eventos `worker.envio` / `CON_FALLOS` si falla el proveedor Resend.
- Realizar `git push` y desplegar la rama cuando el usuario lo indique.
