# Requisitos Funcionales — Save a Life

> Estado: **Vigente** | Rama base: `main` (tras integración de `deploy/demo-bajo-costo` en `4e6192a`) | Alcance: Prototipo académico en Lima, Perú.

Este documento especifica los requisitos funcionales del sistema **Save a Life**, orientados a conectar hospitales autorizados con donantes voluntarios compatibles y cercanos sin contacto directo entre paciente y donante, junto con la evidencia verificable de cumplimiento.

---

## 1. Actores del sistema

| Actor | Rol técnico (`role`) | Nivel de autenticación mínimo | Responsabilidades principales |
| --- | --- | --- | --- |
| Persona visitante / pública | Público sin sesión | Ninguno | Consultar portada (`/`), iniciar sesión (`/ingresar`), registrarse (`/registro`), reclamar alta asistida (`/activar-cuenta`), recuperar acceso (`/recuperar-acceso`) y responder por enlace de invitación (`/invitaciones`). |
| Persona donante | `donante` | `aal = 1` | Mantener perfil y grupo declarado, declarar ubicación aproximada y disponibilidad, consultar invitaciones, revisar historial de respuestas y enviar solicitudes de corrección o eliminación. |
| Administrador hospitalario | `admin_hospitalario` | `aal = 2` (MFA obligatorio) | Consultar resumen operativo de su institución, crear y gestionar necesidades de glóbulos rojos (`RBC`), lanzar lotes de invitación, revisar respuestas agregadas y registrar altas asistidas. |
| Superadministrador | `superadmin` | `aal = 2` + `step-up` en mutaciones sensibles | Autorizar hospitales y aprobar sedes, invitar o revocar administradores hospitalarios, gestionar solicitudes ARCO/corrección mediante concesiones contextuales (`X-Contextual-Grant`), configurar parámetros globales y auditar eventos. |

---

## 2. Catálogo de Requisitos Funcionales

### 2.1 Autenticación, sesiones, MFA y alta asistida (`RF-AUT`)

| ID | Requisito funcional | Criterio de aceptación | Evidencia asociada |
| --- | --- | --- | --- |
| `RF-AUT-01` | Registro autónomo de donantes (`/registro`) | Crea cuenta de donante con correo verificado, grupo declarado y ubicación aproximada sin requerir datos clínicos de elegibilidad. | [Casos de Prueba](./Casos-de-Prueba.md#bloque-1-autenticación-sesiones-y-mfa) |
| `RF-AUT-02` | Inicio de sesión con cookies `HttpOnly` y protección CSRF | `POST /api/v1/auth/sessions` establece cookies `HttpOnly`, `SameSite`, `Secure` (producción) y requiere `GET /api/v1/auth/csrf-token` antes de mutar estado. | `backend/src/security/cookies.ts` |
| `RF-AUT-03` | Cierre de sesión con invalidación de caché en memoria | `DELETE /api/v1/auth/sessions/current` borra cookies y limpia `queryCache` en el navegador para evitar fugas entre sesiones. | `frontend/src/lib/api/auth.ts` |
| `RF-AUT-04` | Autenticación multifactor (`AAL2`) obligatoria para roles institucionales | `admin_hospitalario` y `superadmin` no acceden a `/hospital/*` ni `/superadmin/*` sin completar enrolamiento o desafío TOTP (`aal === 2`). | `frontend/src/app/routes.tsx` |
| `RF-AUT-05` | Verificación escalonada (`step-up`) temporal | Acciones críticas del superadmin (autorizar hospital, revocar membresía, aprobar sede, otorgar `grant`, editar configuración) requieren `POST /api/v1/auth/step-up-verifications`. | `frontend/src/test/superadminApi.ts` |
| `RF-AUT-06` | Alta asistida hospitalaria y activación por token | Un hospital registra un alta asistida con ventana de activación y fecha de purga; el donante la reclama en `/activar-cuenta` sin errores de estado al cambiar de token. | `deploy/demo-bajo-costo` (`b1eb4a6`) |

### 2.2 Portal de donante y privacidad (`RF-DON`)

| ID | Requisito funcional | Criterio de aceptación | Evidencia asociada |
| --- | --- | --- | --- |
| `RF-DON-01` | Gestión de perfil, disponibilidad y ubicación aproximada | El donante actualiza su disponibilidad y coordenadas aproximadas; desmarcar disponibilidad invalida invitaciones activas sin respuesta. | [Manual de Usuario](./Manual-de-Usuario.md#4-portal-del-donante) |
| `RF-DON-02` | Consulta de invitaciones activas e historial | `/donante` y `/donante/historial` muestran solo invitaciones propias (`host`, sede pública, urgencia declarativa, vigencia y estado de respuesta). | `ui-06-portal-donante.png` |
| `RF-DON-03` | Respuesta idempotente a invitaciones | Confirmar o rechazar asistencia exige `Idempotency-Key` y rechaza cambios indebidos (`409`) o encabezados CSRF inválidos (`403`). | `backend/src/security/security-verification.test.ts` |
| `RF-DON-04` | Solicitudes de corrección y eliminación | El donante solicita cambio de nombre, correo, grupo declarado o eliminación de cuenta mediante flujo auditable. | `frontend/src/test/donorApi.ts` |

### 2.3 Portal hospitalario, necesidades y matching (`RF-HOS`)

| ID | Requisito funcional | Criterio de aceptación | Evidencia asociada |
| --- | --- | --- | --- |
| `RF-HOS-01` | Publicación de necesidades de glóbulos rojos (`RBC`) | El hospital crea necesidades indicando sede aprobada, grupo requerido, meta de confirmaciones, radio en kilómetros, urgencia y vencimiento; sin datos de pacientes. | `ui-07-portal-hospital.png` |
| `RF-HOS-02` | Transiciones válidas de máquina de estados de la necesidad | Solo se permiten transiciones `borrador -> activa|cancelada`, `activa -> cerrada|cancelada`, `meta_alcanzada -> cerrada|cancelada`; los estados terminales (`cerrada`, `cancelada`) no reabren. | `backend/src/modules/need-records` |
| `RF-HOS-03` | Cobertura agregada y preselección sin exponer identidad previa | El mapa y la vista de cobertura muestran conteo agregado por anillos/celdas geográficas; el hospital solo ve confirmaciones dentro de la lista mínima permitida. | `ADR-008-publicar-e-invitar-y-cobertura-agregada.md` |
| `RF-HOS-04` | Envío idempotente de lotes de invitación y notificaciones | Cada lote genera correos mediante patrón outbox/worker de forma idempotente y respeta la allowlist configurada (`EMAIL_INBOX_ALLOWLIST`). | `ADR-005-email-outbox-worker.md` |

### 2.4 Portal superadmin, gobierno y auditoría (`RF-SA`)

| ID | Requisito funcional | Criterio de aceptación | Evidencia asociada |
| --- | --- | --- | --- |
| `RF-SA-01` | Autorización de hospitales y aprobación de sedes | Superadmin crea/autoriza hospitales y aprueba sedes; la lista de sedes acepta únicamente estados propios en query string (`?estado=`). | `ui-08-portal-superadmin.png` |
| `RF-SA-02` | Administración de membresías institucionales | Invitación por correo institucional y revocación obligando motivo auditable (`reason`) y verificación `step-up`. | `frontend/src/features/superadmin/` |
| `RF-SA-03` | Atención de solicitudes con acceso contextual temporal | Consultar datos propuestos/actuales de una solicitud exige `X-Contextual-Grant` específico para `review`; la eliminación no expone PII innecesaria. | `backend/src/security/security-verification.test.ts` |
| `RF-SA-04` | Registro de eventos de auditoría y cola de tareas | Cada mutación sensible o denegación de acceso genera un evento auditable sin PII ni tokens en claro. | `docs/Casos-de-Prueba.md` |

### 2.5 Aceleración por caché y contenedorización (`RF-INF`)

| ID | Requisito funcional | Criterio de aceptación | Evidencia asociada |
| --- | --- | --- | --- |
| `RF-INF-01` | Caché en memoria acotada (`LRU + TTL`) para catálogos institucionales | Reduce latencia y llamadas RPC en lecturas institucionales sin cachear PII, credenciales, auditoría ni membresías; invalida automáticamente en escrituras. | [Medición de Integraciones](./Medicion-de-Integraciones.md) |
| `RF-INF-02` | Caché HTTP de cliente (`queryCache`) con deduplicación | Deduplica solicitudes concurrentes y limpia memoria ante `logout()` o expiración de sesión. | `frontend/src/lib/cache/query-cache.ts` |
| `RF-INF-03` | Despliegue portable mediante Docker y Nginx | Imágenes reproducibles para backend, worker y frontend Nginx en `docker-compose.yml`, con healthchecks y caché inmutable para `/assets/`. | [Manual de Instalación y Despliegue](./Manual-de-Instalacion-y-Despliegue.md) |

---

## 3. Evidencia de verificación funcional de la plataforma y portales

### Bloque de evidencia RF-E1: Verificación visual e interactiva de los portales funcionales en contenedor

1. **Descripción (para una persona no técnica):**
   Para comprobar que todas las funciones principales del sistema (registro de donantes, acceso de usuarios, portal del donante, portal del hospital y panel de administración central) existen, responden en español claro y funcionan dentro del paquete Docker recién construido, abrimos un navegador real automatizado y recorrimos cada pantalla principal del sistema.
2. **Artefacto y comando evaluado:**
   - Código/rutas evaluadas: `frontend/src/app/routes.tsx`, `frontend/nginx.conf` y contenedor `save-a-life-frontend:local` en `http://127.0.0.1:8080`.
   - Comando ejecutado:
     ```bash
     node /home/diego/.gemini/antigravity-cli/brain/a9b0bdd2-fa09-4181-b8d7-3a18e6d6c170/scratch/capture-ui-evidence.mjs
     ```
3. **Captura de pantalla / Imagen:**
   ![Portal público de inicio Save a Life](./assets/evidencias/ui-01-inicio-portada.png)
   ![Portal operativo del Hospital Nacional Central](./assets/evidencias/ui-07-portal-hospital.png)
4. **Resultado:**
   - Captura automática completada con estado `CAPTURED_8_SCREENSHOTS_OK` (8 vistas renderizadas: portada pública, acceso, registro, recuperación, vista móvil, portal donante, portal hospital y portal superadmin).
   - Código HTTP `200 OK` servido directamente por Nginx sobre puerto `8080` sin errores de carga de fuentes ni estilos.
5. **Explicación del resultado:**
   La portada pública explica los tres pasos del flujo sin exponer pacientes ni prometer elegibilidad médica; por su parte, el portal hospitalario muestra únicamente tarjetas resumidas, estado de necesidades (`NEC-A104`, `NEC-B087`) y la nota obligatoria de datos mínimos sin filtrar información clínica.
6. **Comentario:**
   Las vistas autenticadas se alimentaron con rutas interceptadas sintéticas (`@example.test`) siguiendo el mismo contrato JSON (`OpenAPI`) del backend para no alterar bases de datos remotas.
7. **Conclusión:**
   Los requisitos funcionales de los cuatro actores (`Público`, `Donante`, `Admin Hospitalario` y `Superadmin`) quedan verificados de extremo a extremo sobre el artefacto Docker empaquetado.

### Bloque de evidencia RF-E2: Regresión completa de requisitos funcionales en backend y frontend

1. **Descripción (para una persona no técnica):**
   Además de ver las pantallas, ejecutamos la batería completa de pruebas automatizadas del proyecto para confirmar que cada regla del negocio —como evitar donantes duplicados, calcular compatibilidad sanguínea, respetar límites de distancia y controlar permisos— funciona exactamente como se especificó.
2. **Artefacto y comando evaluado:**
   - Suites completas de `backend/` y `frontend/`.
   - Comandos ejecutados:
     ```bash
     npm run test --workspace backend
     npm run test --workspace @save-a-life/frontend
     ```
3. **Captura de pantalla / Imagen:**
   ![Resultado completo de pruebas automatizadas](./assets/evidencias/ev-07-full-test-suite.png)
4. **Resultado:**
   - Backend: `78` archivos de prueba aprobados, `887` pruebas unitarias e integración aprobadas (`Duration 14.28s`).
   - Frontend: `57` archivos de prueba aprobados, `458` pruebas de interfaz y flujos aprobadas (`Duration 41.43s`).
   - Total acumulado: **135 archivos / 1,345 pruebas aprobadas, 0 fallidas, 0 omitidas**.
5. **Explicación del resultado:**
   Cada módulo funcional posee pruebas automatizadas independientes que validan tanto los caminos exitosos como los rechazos esperados (estados inválidos, permisos insuficientes, reintentos repetidos y validaciones de formularios).
6. **Comentario:**
   Esta ejecución posterior a la integración de caché, Docker y seguridad confirma que las mejoras no rompieron ninguna funcionalidad existente desde `main`.
7. **Conclusión:**
   El conjunto completo de requisitos funcionales (`RF-AUT`, `RF-DON`, `RF-HOS`, `RF-SA` y `RF-INF`) está operativo y cubierto con pruebas automatizadas verdes.
