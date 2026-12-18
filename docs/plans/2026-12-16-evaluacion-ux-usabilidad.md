# Plan de mejora de usabilidad — Evaluación UX a nivel de usuario (2026-12-16)

## Contexto y método

Evaluación de funcionalidad a nivel de usuario del prototipo Save a Life con la app real corriendo (frontend :5174, API :3000, worker, dev-mailbox :4025, Supabase local).

- **Evaluación Playwright (Senior, sesión completa)**: páginas públicas, flujo donante completo (registro → verificación → onboarding → invitación → confirmación por correo → historial), flujo hospital completo (MFA → resumen → crear necesidad → respuestas; círculo E2E cerrado en tiempo real), muestreo superadmin (Tareas, Sedes, Auditoría) y pasada transversal (móvil 390×844, teclado, 404, login erróneo, consola).
- **Revisión independiente (agente `reviewer` con `opencode-go/deepseek-v4.1-flash`, thinking high)**: lectura de código de `frontend/src/**`, `backend/src/modules/email-delivery/**`, migraciones y HTML real del buzón; contraste con los hallazgos de Playwright y ampliación. Reporte en `.local/reporte-revision-ux-deepseek.md` (persistido por Senior; el subagente no tenía herramientas de escritura).
- **Cruce y verificación**: cada hallazgo 🟠/🟡 de Playwright fue confirmado, matizado o refutado por el revisor; los 2 hallazgos nuevos más severos (N1, N6) fueron verificados en vivo por Senior con Playwright antes de priorizarlos.

Evidencias: `.local/eval-ux-hallazgos.md` (hallazgos Playwright), `.local/reporte-revision-ux-deepseek.md` (reporte del revisor), screenshots `eval-01..06*.png` en la raíz.

**Veredicto global**: no hay bloqueantes 🔴. El sistema es sólido, honesto y accesible (flujos correctos, validación inline ejemplar, foco gestionado, círculo E2E real, auditoría minimizada, responsive correcto). Los problemas se concentran en **fricción del donante en el punto de decisión** (correo de invitación, primera respuesta, plazo en UTC, sede sin dirección) y en **consistencia de copy/estados**.

## Hallazgos consolidados

### 🟠 Mayores (hacen fallar o actuar mal al usuario)

| ID | Hallazgo | Evidencia / ruta |
|----|----------|------------------|
| M1 | Primera respuesta del donante solo por correo, sin botones in-app y **sin acción «Reenviar correo»**: perder el correo = callejón sin salida | `frontend/src/features/donor/pages/InvitationDetailPage.tsx:122` (`firstResponsePending`); backend responde 409 a primera respuesta in-app |
| M2 | Correo de invitación con dos URLs crudas visualmente idénticas (sin botones «Confirmar»/«No podré asistir», aunque la UI los promete) | `backend/src/modules/email-delivery/templates/common.ts` (`compose()` pone la URL como texto del enlace), `templates/invitacion.ts`; outbox real `outbox-7d75c838*.html` |
| M3 | Plazo del correo en UTC («18 dic 00:16 UTC») vs app en hora Lima (17 dic 19:16): donante puede presentarse ~29 h tarde — **subido de 🟡 a 🟠** | `backend/src/modules/email-delivery/application/email-payload.ts:59` (`timeZone: 'UTC'`); app usa `frontend/src/lib/format.ts` |
| M4 | La invitación nunca dice **dónde** es la sede («acude a la sede indicada» pero «Sede Central Uno» no es una dirección); `publicAddress` existe y es público | `backend/supabase/migrations/20261022080000_invitation_neutral_text.sql`; `frontend/src/features/invitation/api.ts` (`InvitationActionPreview` sin dirección); `templates/invitacion.ts` |
| M5 | CTA público «Reclamar alta asistida» lleva SIEMPRE a error «Enlace no disponible» con única salida «Volver a inicio» → bucle (verificado en vivo) | `frontend/src/features/public/pages/HomePage.tsx:32` → `frontend/src/features/auth/pages/ActivateAccountPage.tsx` (estado `invalid` sin token) |
| M6 | Borrador de necesidad sin salida: no se edita, no se cancela (UI solo ofrece cancelar para `activa` aunque el backend permite `borrador → cancelada`) y si vence queda huérfano permanente | `frontend/src/features/hospital/pages/NeedDetailPage.tsx` (botón «Cancelar» solo con `status==='activa'`), `CreateNeedPage.tsx`; sin ruta de edición en `frontend/src/app/routes.tsx`; backend sí lo permite (`20261013030000_need_records.sql:267`) |
| M7 | Header hospital duplicado («Hospital Demo Uno» dos veces; donante y superadmin lo hacen bien) | `frontend/src/features/hospital/HospitalLayout.tsx:18` (`accountRole={session?.displayName ?? 'Hospital'}`) |

### 🟡 Menores (confusión, confianza, consistencia)

| ID | Hallazgo | Evidencia / ruta |
|----|----------|------------------|
| m1 | Registro: el segundo correo (fijar contraseña) llega con asunto «Restablece tu contraseña» y «si no fuiste tú, ignora este mensaje» | `backend/src/modules/email-delivery/templates/recuperacion.ts`; outbox `outbox-81c1367d*.html` |
| m2 | «1 invitación creadas y 1 correos en cola» (pluraliza «invitación», no «correos») | `frontend/src/features/hospital/pages/NeedDetailPage.tsx:31`, `NeedBatchesPage.tsx:65`; test solo cubre 2/2 (`HospitalReal.test.tsx:76`) |
| m3 | «Sin resultados» por defecto en 10 de 12 empty states de primer uso (verificado en vivo); «Aún no tienes invitaciones / No hay invitaciones activas» se contradice | `frontend/src/components/states/EmptyState.tsx:6` + 10 vistas listadas por el revisor |
| m4 | «Reclamar alta asistida» = calco de *claim* (en es-PE, quejarse); tarjeta válida de activación no muestra límite 24 h / un solo uso | `HomePage.tsx:32`, `ActivateAccountPage.tsx`, `AssistedSignupsPage.tsx` |
| m5 | «Solicitud» nombra dos cosas distintas para el donante (invitaciones de hospitales vs. solicitudes sobre mis datos) | `frontend/src/features/donor/pages/InvitationsPage.tsx:32` vs `DonorLayout.tsx:54`/`RequestsPage.tsx:39` |
| m6 | Copy `used`/`expired` genérico de recuperación reutilizado en verificar-correo y cambio de correo («solicita una nueva invitación» en enlace de activación) | `frontend/src/features/auth/components/TokenStatusView.tsx:16-28`; `VerifyEmailPage.tsx`, `ConfirmEmailChangePage.tsx:23`, `ResetPasswordPage.tsx:31` (solo cambian badge; `InvitationLinkPage.tsx:19-25` sí sobrescribe) |
| m7 | TOTP: sin cuenta atrás de vigencia; inconsistencia «Código de 6 dígitos» vs `CODE_SHAPE /^[0-9]{6,8}$/` («6 a 8 dígitos» en `StepUpPanel`) | `frontend/src/features/auth/pages/VerifyIdentityPage.tsx`, `superadmin/components/StepUpPanel.tsx` |
| m8 | «Solicitar lote» y «Publicar e invitar» disparan correos masivos sin confirmación (cancelar sí la tiene) | `NeedBatchesPage.tsx`, `NeedDetailPage.tsx` |
| m9 | «Amplía el radio en otra necesidad» sin salida real (no hay edición) | `NeedBatchesPage.tsx` |
| m10 | Mismo objeto con tres nombres (invitación/convocatoria/necesidad); hospital ve «Rechazada» donde el donante leyó «No podré asistir»; etiquetas duplicadas fuera de `labels.ts` | `templates/invitacion.ts`, `hospital/labels.ts`, `donor/labels.ts`, `NeedResponsesPage.tsx` |
| m11 | Acciones/ campos con nombres distintos entre pantallas: «Registrarme»/«Crear cuenta»/«Crear cuenta de donante»; «Ingresar»/«Iniciar sesión»; «Correo»/«Correo electrónico» | `PublicLayout.tsx`, `HomePage.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `RecoverAccessPage.tsx` |
| m12 | Jerga en superadmin: «step-up», «append-only», «opacos», «pista»; `SitesPage` no re-filtra al cambiar query (`useState` en vez de `useSearchParams`) | `RequestDetailPage.tsx:196`, `ConfigurationPage.tsx`, `AuditPage.tsx`, `AdminsPage.tsx:132`, `SitesPage.tsx` |
| m13 | «Entrega enviada/entregada» (jerga de email) junto a estados de donantes; «Necesidades que requieren atención» incluye borradores | `NeedResponsesPage.tsx`, `SummaryPage.tsx` |
| m14 | 2× 404 `GET /api/v1/donors/me/profile` al primer login (estado esperado como fetch fallido; no visible) | `frontend/src/features/donor/api.ts` (`fetchOwnProfile`), `DonorDemoContext` |
| m15 | Correo sin la frase «no es una cita médica ni garantiza una donación» (sí está en la página del enlace) | `templates/invitacion.ts` vs `InvitationLinkCard` |

### 🟢 Conservar (validado por ambos métodos)

Disclaimer honesto de prototipo; validación inline con foco automático; gestión de foco tras acciones (QueryView, TokenStatusView, StepUpPanel, AdminsPage); wizard de registro con estados; onboarding donante con Mapbox accesible y aviso «~110 m»; preview en vivo del vencimiento; progreso de meta con límites honestos; cobertura agregada (privacy <5); círculo E2E en tiempo real; auditoría minimizada; 404 con recuperación; login sin enumeración; responsive correcto (tabla con scroll contenido); skip-link; consola limpia.

## Plan de mejora priorizado

Criterio: impacto en la misión (donante entiende y actúa) × esfuerzo. Cada slice: un escritor, revisión inmediata de área y gates según matriz de `docs/Agent-Workflow.md`.

### P0 — Quick wins (copy puro, horas, sin cambio de contrato)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P0-1 | Header hospital: `accountRole="Hospital"` (o rol real) en vez de `displayName` | `frontend/src/features/hospital/HospitalLayout.tsx:18` | reviewer-front |
| P0-2 | Concordancia: «1 invitación creada y 1 correo en cola» (pluralizar ambos) + test con 1/1 | `NeedDetailPage.tsx:31`, `NeedBatchesPage.tsx:65`, `HospitalReal.test.tsx` | reviewer-front |
| P0-3 | EmptyState: título por defecto solo en vistas de filtro; en primer uso, copy de estado inicial («Todavía no respondiste invitaciones»); corregir contradicción de `InvitationsPage` | `components/states/EmptyState.tsx:6` + 10 vistas (lista en reporte deepseek §N6) | reviewer-front |
| P0-4 | Sobrescribir `used`/`expired` por flujo (patrón ya existe en `InvitationLinkPage`): verificar-correo → «crea tu contraseña con el segundo correo»; cambio de correo → «tu nuevo correo quedó confirmado»; activación vencida → «pide al hospital que reenvíe el enlace de activación» | `VerifyEmailPage.tsx`, `ConfirmEmailChangePage.tsx:23`, `ResetPasswordPage.tsx:31`, `ActivateAccountPage.tsx` | reviewer-front |
| P0-5 | «Amplía el radio en otra necesidad» → «Crea una necesidad nueva con un radio mayor o prueba más tarde» | `NeedBatchesPage.tsx` | reviewer-front |
| P0-6 | «Entrega enviada/entregada» → «Correos enviados/entregados»; un solo estado vacío en respuestas | `NeedResponsesPage.tsx` | reviewer-front |
| P0-7 | Unificar nombres de acción/campo: «Crear cuenta» en todos lados; «Ingresar» o «Iniciar sesión» pero uno solo; «Correo electrónico» | `PublicLayout.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `RecoverAccessPage.tsx`, `routes.tsx` | reviewer-front |
| P0-8 | Superadmin legible: «step-up» → «Verificación de seguridad adicional»; «append-only» → «no se puede modificar»; «pista» → «últimos dígitos»; `SitesPage` con `useSearchParams` (re-filtrado por query) | `RequestDetailPage.tsx:196`, `AuditPage.tsx`, `AdminsPage.tsx:132`, `SitesPage.tsx` | reviewer-front |
| P0-9 | TOTP: unificar `CODE_SHAPE` a 6 dígitos (o etiqueta «6 a 8») | `VerifyIdentityPage.tsx`, `StepUpPanel.tsx` | reviewer-front |

### P1 — Epic «correo de invitación accionable» (resuelve M2+M3+M4+m15; máximo impacto en el donante)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P1-1 | Botones reales en el correo: «Sí, quiero asistir» / «No podré asistir» (CTA con estilo, texto legible, no la URL cruda) | `backend/src/modules/email-delivery/templates/common.ts` (`compose()`), `templates/invitacion.ts` | reviewer-back + security-privacy-auditor (enlaces firmados intactos) |
| P1-2 | Plazo en hora de Lima con el mismo formato que la app («18 dic 2026, 19:16 · Lima, UTC−5») | `backend/src/modules/email-delivery/application/email-payload.ts:59` (quitar `timeZone:'UTC'`, usar formateo de Lima) | reviewer-back |
| P1-3 | Incluir **dirección pública de la sede** en correo, tarjeta del enlace y detalle de invitación (agregar `publicAddress` a `InvitationActionPreview`) | `frontend/src/features/invitation/api.ts`, `InvitationLinkCard.tsx`, `donor/pages/InvitationDetailPage.tsx`; RPC en migraciones | solution-architect (cambio de contrato de respuesta) + reviewer-front/back |
| P1-4 | Llevar al correo la frase de límites: «Una invitación no garantiza que puedas donar: el personal de salud evaluará tu aptitud» | `templates/invitacion.ts` | clinical-safety-reviewer |

### P1 — Dead-end del home y alta asistida (M5+m4)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P1-5 | CTA «Reclamar alta asistida» → «Activar cuenta con enlace del hospital»; en `ActivateAccountPage` sin token, tarjeta informativa (no error rojo): «El enlace te lo envía el hospital por correo, dura 24 h y es de un solo uso. Si no lo tienes, pídelo al hospital que te contactó.» | `HomePage.tsx:32`, `ActivateAccountPage.tsx`, `PublicLayout.tsx` | reviewer-front |
| P1-6 | Tarjeta válida de activación: mostrar «Este enlace vence en 24 h y sirve una sola vez.» | `ActivateAccountPage.tsx` (`ValidInvitation`) | reviewer-front |

### P1 — Borradores y acciones masivas (M6+m8)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P1-7 | Renderizar «Cancelar necesidad» también para `borrador` y borrador `vencida` (el backend ya lo permite); renombrar botón o explicar («Guarda los datos para publicar después; no se puede editar») | `NeedDetailPage.tsx`, `CreateNeedPage.tsx` | reviewer-front |
| P1-8 | Confirmación en línea (patrón existente de «Cancelar») antes de «Solicitar lote» y al publicar desde borrador | `NeedBatchesPage.tsx`, `NeedDetailPage.tsx` | reviewer-front; qa-reliability si se tocan reintentos/idempotencia |

### P2 — Primera respuesta del donante (M1): decisión de producto con opciones

- **Opción A (mínima, sin contrato nuevo)**: alinear copy del detalle con el correo real + botón «Reenviar correo de invitación» (backend ya tiene patrones idempotentes de envío; reutilizar `dev-mailbox` en pruebas). Gates: solution-architect (nuevo endpoint/RPC), security-privacy-auditor, qa-reliability (email idempotente).
- **Opción B (estratégica)**: permitir primera respuesta in-app con verificación ligera (p. ej. re-autenticación o código al correo). Cambio de contrato → **requiere `solution-architect` y ADR** antes de implementar.
- Recomendación del revisor y de esta evaluación: **A primero** (elimina el callejón sin salida), B como decisión posterior documentada.

### P2 — Registro coherente (m1)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P2-1 | El correo de fijar contraseña tras registro con asunto/contexto propios («Crea tu contraseña») en vez de «Restablece tu contraseña… si no fuiste tú, ignora» | `templates/recuperacion.ts` (parametrizar contexto) | reviewer-back |
| P2-2 | `ResetPasswordPage` al guardar: indicar siguiente paso («Ahora completa tu perfil») | `ResetPasswordPage.tsx:107-115` | reviewer-front |

### P2 — Vocabulario unificado (m5+m10+m13)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P2-3 | Unificar el objeto como «invitación» (correo: «Invitación para donar sangre», no «convocatoria»); hospital ve «No podrá asistir» (no «Rechazada»); centralizar etiquetas en `labels.ts` y eliminar duplicados locales | `templates/invitacion.ts`, `hospital/labels.ts`, `NeedResponsesPage.tsx` | reviewer-front; clinical-safety no aplica (no cambia límites) |
| P2-4 | Nav donante: «Mis solicitudes» → «Mis datos y solicitudes» (o similar); descripción de invitaciones sin la palabra «solicitudes» | `DonorLayout.tsx:54`, `InvitationsPage.tsx:32` | reviewer-front |
| P2-5 | SummaryPage: separar «Por publicar (borradores)» de «Próximas a vencer» | `SummaryPage.tsx` | reviewer-front |

### P2 — Detalles de accesibilidad/consistencia (m7+m14)

| # | Qué | Dónde | Gate |
|---|-----|-------|------|
| P2-6 | TOTP: cuenta atrás o aviso dinámico de ventana de 30 s | `VerifyIdentityPage.tsx`, `StepUpPanel.tsx` | frontend-accessibility-engineer + reviewer-front |
| P2-7 | Eliminar doble fetch 404 de perfil al primer login | `frontend/src/features/donor/api.ts` / `DonorDemoContext` | reviewer-front |

### P3 — Estratégico (requieren decisión y ADR/ contrato)

- Edición de borradores antes de publicar (hoy: publicar tal cual o descartar).
- Primera respuesta in-app (Opción B de P2/M1).
- Revisión global del glosario es-PE donante-lego como tarea de diseño («preselección», «alta asistida», «convocatoria»).

## Verificación y aceptación

1. Tras cada slice: pasada Playwright del flujo afectado (credenciales sembradas en `backend/test/support/local-env.ts`).
2. Tests nuevos sugeridos: plural 1/1 (`HospitalReal.test.tsx`), empty states, render de plantilla de invitación con botones y hora Lima, cancelación de borrador.
3. Pendiente de verificación en navegador (no bloquea el plan, confirmar al implementar): detalle de borrador creado (M6), `/superadmin/solicitudes` y `/superadmin/configuracion` (jerga), re-filtrado de `SitesPage` por query.
4. Restricciones vigentes: no cambiar stack (ADR-001), sin PII en logs, textos clínicos con revisión de `clinical-safety-reviewer`, cambios de contrato con `solution-architect` + ADR si sustituyen una decisión vigente.

## Bitácora de delegación

| Artefacto | Autor | Revisión |
|-----------|-------|----------|
| Evaluación Playwright completa | Senior (ejecución directa) | Agente `reviewer` (`opencode-go/deepseek-v4.1-flash`) — reporte en `.local/reporte-revision-ux-deepseek.md` |
| Cruce de reportes | Senior | — |
| Este plan | Senior | Pendiente de aprobación del usuario; implementación por slices con gates de área |
