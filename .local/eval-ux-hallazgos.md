# Hallazgos de evaluación UX — Playwright (sesión 2026-12-16)

Evaluación a nivel de usuario del prototipo Save a Life (app real: frontend Vite :5174 + API :3000 + worker + dev-mailbox :4025, todos corriendo). Método: recorridos completos con Playwright como donante nuevo, hospital y superadmin + pasada transversal (móvil 390×844, teclado, errores, consola).

## Credenciales sembradas (solo local)
- Hospital: `admin1@example.test` / `Demo-Password-Sintetica-2026` + TOTP (`backend/.local/totp-secrets.json`, generador: `backend/test/support/totp.ts`).
- Donante evaluación (creado vía UI): `eval-donor-2026@example.test` / `Contrasena-Donante-Eval-2026` (grupo O+, dirección Av. Arequipa, Lima).
- Superadmin: `superadmin@example.test` / `Demo-Password-Sintetica-2026` + TOTP.
- Correos: `backend/.dev-mailbox/outbox-*.html` o UI 127.0.0.1:4025.

## 🔴 Bloqueantes
(ninguno)

## 🟠 Mayores
1. **Primera respuesta del donante no disponible en la app** (`frontend/src/features/donor/invitaciones`): el detalle de invitación dice «Para responder por primera vez usa los botones "Confirmar" o "No podré asistir" del correo» y no ofrece acción in-app. Fricción alta + ruptura de modelo mental (estoy dentro de la app y me mandan al correo).
2. **El correo de invitación no tiene botones reales** (template en `frontend/` o backend email service): dos URLs crudas consecutivas (confirmar / no podré asistir) con el enlace como texto visible. Clic equivocado fácil, apariencia poco confiable, e **inconsistente con la UI que promete "botones"** que no existen.
3. **Header hospital duplicado**: muestra «Hospital Demo Uno» dos veces (la segunda línea debería ser el rol/identificador; el donante muestra nombre + «Donante» correctamente).

## 🟡 Menores
4. Registro con 2 correos secuenciales (verificar → fijar contraseña) y la segunda pantalla se titula «Recuperar acceso / Completar recuperación» dentro del flujo de registro: rompe el modelo mental («¿recuperar qué?»).
5. Concordancia numérica: «1 invitación creadas y 1 correos en cola de envío» (banner post-publicación de necesidad).
6. Plazo en el correo expresado en UTC («18 de diciembre … 00:16 UTC») vs app en hora Lima (17 dic 19:16, UTC−5): un donante que compara ve fechas distintas.
7. CTA del home «Reclamar alta asistida»: jerga hospitalaria incomprensible para un donante lego.
8. «Mis solicitudes» (donante) es ambiguo: son solicitudes sobre tu propia cuenta (corregir nombre/grupo, cambiar correo, eliminar datos), no invitaciones; la página se explica bien, la etiqueta no.
9. Primer login donante: 2× 404 `GET /api/v1/donors/me/profile` en consola (estado esperado "sin perfil" implementado como fetch fallido duplicado; no visible para el usuario).
10. Pantalla TOTP sin indicador de vigencia del código (mi código venció entre generar y usar; el mensaje de error es excelente, pero falta cuenta atrás o aviso de ventana de 30 s).

## 🟢 Highlights (cosas bien hechas — conservar)
- Home con propósito claro en <10 s + disclaimer honesto de prototipo académico.
- Wizard de registro con validación inline exacta y foco automático al primer error.
- Flujos de token (verificar correo / restablecer) con chips de estado y foco gestionado.
- Onboarding donante: búsqueda Mapbox real, mapa accesible por teclado, aviso de privacidad «~110 m, no tu dirección».
- Hospital: formulario de necesidad con preview en vivo del vencimiento («17 dic 2026, 19:16 · Lima, UTC−5»), sidebar «Antes de publicar» con límites honestos, progreso de meta con progressbar, cobertura agregada (privacy: zonas con <5 donantes no se detallan).
- Círculo E2E cerrado en tiempo real: publicar → 1 invitación → correo → confirmar → hospital ve «1 de 5».
- Auditoría superadmin «minimizada» con IDs opacos y sin valores personales.
- 404 con recuperación («Volver al inicio» / «Intentar nuevamente») y nota de seguridad honesta.
- Login con credenciales erróneas sin enumeración de usuarios + anticipa caso «recién verificado».
- Responsive correcto en admin (tabla `min-w-[760px]` dentro de contenedor `overflow-x-auto` + `scroll-shadow-x`; layout `flex-col lg:flex-row`).
- Teclado: skip-link «Saltar al contenido» primero en el orden de foco.
- Consola limpia: 0 errores JS no manejados.

## Screenshots
- `eval-01-home.png`, `eval-02-donante-invitaciones.png`, `eval-03-hospital-resumen.png`, `eval-04-respuestas-confirmadas.png`, `eval-05-home-movil-390.png`, `eval-06-sedes-movil.png`
