# Documento de Seguridad, Pentesting Web y OWASP Top 10 — Save a Life

> Estado: **Verificado** | Alcance: **3 Guías de Laboratorio Semana 13 (12 módulos)** + **OWASP Top 10 (2021)** + **Transporte y Dependencias**.

Este documento consolida la revisión de seguridad de **Save a Life**, contrastando la arquitectura y el código real frente a los doce vectores de los laboratorios de Pentesting Web (Semana 13: Labs 1, 2 y 3) y las diez categorías del estándar **OWASP Top 10 (2021)**, con evidencia automatizada reproducible.

---

## 1. Cobertura de los 3 Laboratorios de Pentesting Web (Semana 13)

Se inspeccionaron las guías de laboratorio en `/home/diego/Documentos/UNI_Clases/Desarrollo_De_Software/semana13/`:
1. `Laboratorio - Pentesting Web 1.pdf` (**SQL Injection, Authentication, Path Traversal, Access Control**)
2. `Guía_de_Laboratorio - Pentesting_Web_2.pdf` (**SSRF, File Upload, OS Command Injection, Business Logic**)
3. `Guía_de_Laboratorio - Pentesting_Web_3.pdf` (**XSS, CSRF, XXE, SSTI**)

| Laboratorio | Módulo evaluado | Riesgo equivalente en Save a Life | Control implementado y verificado en el código |
| --- | --- | --- | --- |
| **Lab 1** | 1.1 SQL Injection | Manipulación de filtros PostgREST/SQL o parámetros de consulta | Consultas vía funciones RPC estrictas (`ADR-003`), allowlist `service_role` (`ADR-006`), validación estricta de UUIDs/tipos sin interpolación SQL dinámica. |
| **Lab 1** | 1.2 Authentication | Enumeración de usuarios, fuerza bruta 2FA/MFA, bypass `step-up` | Mensajes genéricos `401` sin distinguir existencia de correo; compuerta obligatoria `AAL2` para hospital/superadmin y tokens `step-up` acotados a 5 minutos. |
| **Lab 1** | 1.3 Path Traversal | Lectura de archivos locales (`../../etc/passwd`) vía rutas o Nginx | Sin lectura dinámica de archivos por parámetro de usuario; validadores rechazan traversal en IDs; Nginx solo sirve `dist/` sin autoindex ni acceso a archivos ocultos (`location ~ /\`). |
| **Lab 1** | 1.4 Broken Access Control | IDOR entre donantes/hospitales, cookies manipulables, `robots.txt` o mass assignment | Autorización en servidor (`RequireRole` + `requireVerifiedEdge` + RLS Supabase); sesiones en cookies `HttpOnly` firmadas por servidor; parsers con lista cerrada de llaves (`hasOnlyKeys`). |
| **Lab 2** | 2.1 SSRF | Peticiones salientes del backend hacia `169.254.169.254` o red interna | Ningún endpoint acepta URLs externas a consultar; clientes salientes limitados a configuraciones fijas (`SUPABASE_URL`, `RESEND_API_URL`) validadas en `env.ts`. |
| **Lab 2** | 2.2 File Upload | Subida de webshells `.php`/`.js` o payloads masivos | No existe endpoint de carga binaria; Express limita `express.json({ limit })` y valida `Content-Type` estrictamente. |
| **Lab 2** | 2.3 OS Command Injection | Ejecución de shell con entradas del usuario (`child_process`) | Auditoría estática automatizada confirma **cero** importaciones o usos de `child_process`, `exec`, `execSync` o `spawn` en `backend/src/**`. |
| **Lab 2** | 2.4 Business Logic | Reabrir necesidades terminales, radios/metas inválidos, confirmar sin idempotencia | Reglas puras en `need-state.ts` bloquean transiciones ilegales (`cerrada`/`cancelada` son terminales) y exigen `Idempotency-Key` en confirmaciones. |
| **Lab 3** | 3.1 XSS | Scripts en nombres, sedes o plantillas de correo | React escapa texto automáticamente; backend aplica `escapeHtml` en correos; CSP prohíbe `unsafe-inline` en `script-src` y `object-src 'none'`. |
| **Lab 3** | 3.2 CSRF | Mutaciones forjadas desde sitios externos | Doble barrera (`ADR-004`): verificación estricta de cabecera `Origin` + `X-CSRF-Token` obligatorio en toda mutación (`POST/PUT/PATCH/DELETE`), además de `SameSite`. |
| **Lab 3** | 3.3 XXE | Entidades externas XML (`<!DOCTYPE ... ENTITY>`) | API acepta exclusivamente JSON; no incluye parsers XML (`xml2js`, `libxmljs`), rechazando payloads XML antes de llegar a servicios. |
| **Lab 3** | 3.4 SSTI | Inyección de plantillas (`{{7*7}}`, `${7*7}`) en notificaciones | Los correos se construyen en funciones TypeScript estáticas con interpolación escapada (`escapeHtml`), sin motores de plantillas evaluables (`eval`/`Handlebars`/`EJS`). |

---

## 2. Revisión integral OWASP Top 10 (2021)

| Categoría OWASP Top 10 (2021) | Estado en Save a Life | Controles comprobados | Brechas / Requisitos pendientes fuera de prototipo |
| --- | --- | --- | --- |
| **A01:2021 Broken Access Control** | **Mitigado** | RBAC en servidor, RLS en PostgreSQL, `X-Contextual-Grant` en superadmin, anti-IDOR, CORS nulo/estricto y `X-Edge-Secret` en borde. | Verificación humana continua de políticas RLS tras nuevas migraciones en Supabase remoto. |
| **A02:2021 Cryptographic Failures** | **Mitigado** | Hash SHA-256 en claves de caché y tokens; producción exige `HTTPS` (`X-Forwarded-Proto: https`) y `HSTS`; prohibido almacenar claves reales en repo. | Gestión rotativa de secretos gestionada por plataforma de despliegue (Render/Vercel/Secret Manager). |
| **A03:2021 Injection** | **Mitigado** | Sin SQL concatenado (RPCs parametrizados), sin `child_process`, sin `eval`, `escapeHtml` en emails, React auto-escaping y `CSP`. | Mantener reglas ESLint de tipado estricto en futuras ampliaciones de parsers. |
| **A04:2021 Insecure Design** | **Mitigado** | Invariantes puras de compatibilidad `RBC`, Haversine, máquina de estados de necesidades, idempotencia, `step-up` 5m y caché sin PII (`ADR-010`). | Intervalos clínicos de donación y cumplimiento legal peruano (Ley N.º 29733) pendientes de validación profesional antes de uso clínico real. |
| **A05:2021 Security Misconfiguration** | **Mitigado** | `X-Powered-By` y `ETag` suprimidos en Express, `USER node` y `nginx-unprivileged` en Docker, `check:headers` con `27/27` validaciones. | Configurar secretos fuertes propios por ambiente en `.env` (no reutilizar valores sintéticos de prueba). |
| **A06:2021 Vulnerable and Outdated Components** | **Verificado** | Node `24.19.0-slim`, Nginx `1.27-alpine`, `npm audit --omit=dev` ejecutado con **`0 vulnerabilities`**. | Ejecutar `npm audit` periódicamente en CI al habilitar nuevas dependencias. |
| **A07:2021 Identification and Authentication Failures** | **Mitigado** | Cookies `HttpOnly`/`Secure`, MFA (`AAL2`) obligatorio institucional, `step-up`, respuestas uniformes `401`, limpieza de `queryCache` al cerrar sesión. | Monitorear umbrales de rate-limiting bajo proxy real (`TRUSTED_PROXIES`). |
| **A08:2021 Software and Data Integrity Failures** | **Mitigado** | `package-lock.json` congelado con `npm ci`, outbox idempotente y validación cerrada de respuestas JSON (`parseSession`, DTOs). | Firma de imágenes OCI en registro privado si se pasa a producción real. |
| **A09:2021 Security Logging and Monitoring Failures** | **Mitigado** | Logger estructurado redacta PII/tokens/coordenadas exactas; eventos administrativos quedan registrados en tabla de auditoría con `actorCode` anónimo. | Integrar alertas externas en etapa productiva (actualmente consolidado en reporte/auditoría interna). |
| **A10:2021 Server-Side Request Forgery (SSRF)** | **Mitigado** | Sin fetch arbitrario dirigido por usuario; orígenes de salida limitados a variables de entorno verificadas (`env.ts`). | Mantener prohibición de URLs de callback suministradas por clientes en futuras integraciones. |

> [!NOTE]
> Este informe complementa la auditoría previa de seguridad estática registrada en [`docs/reports/security/REPORT.md`](./reports/security/REPORT.md) (donde `run-1` arrojó 0 hallazgos críticos confirmados y 3 ítems `needs_validation` ligados al runtime de despliegue).

---

## 3. Evidencias de verificación de seguridad

### Bloque de evidencia SEG-E1: Ejecución de la suite defensiva para Laboratorios 1, 2 y 3 (12 módulos)

1. **Descripción (para una persona no técnica):**
   Para comprobar de manera automática y repetible que el sistema bloquea las 12 técnicas de ataque enseñadas en los tres laboratorios de Pentesting Web (desde robo de base de datos e inyección de código hasta falsificación de peticiones o saltos de permisos), ejecutamos una batería dedicada que pone a prueba esas defensas sobre el código real del servidor.
2. **Artefacto y comando evaluado:**
   - Archivo evaluado: `backend/src/security/security-verification.test.ts` (enlazado a `app.ts`, `env.ts`, `cookies.ts`, `guards.ts`, `need-state.ts`, `cached-institutions-service.ts`).
   - Comando ejecutado:
     ```bash
     npm test --workspace backend -- src/security/security-verification.test.ts
     ```
3. **Captura de pantalla / Imagen:**
   ![Ejecución de los 12 módulos de seguridad Web Labs 1-3 y OWASP Top 10](./assets/evidencias/ev-05-security-labs-1-2-3.png)
4. **Resultado:**
   - **12 / 12 pruebas aprobadas** en `1.21s` sin casos omitidos ni advertencias.
5. **Explicación del resultado:**
   Cada prueba verifica un control real: rechazo de cargas XML (`XXE`), ausencia de `child_process` (`OS Command Injection`), invalidación de orígenes externos (`CSRF`), escape HTML y ausencia de evaluación de plantillas (`XSS`/`SSTI`), límites de transición en necesidades (`Business Logic`), exclusión estricta de PII en caché (`A01`/`A04`) y flags de cookies/CSP (`A05`).
6. **Comentario:**
   Al integrarse como prueba Vitest dentro del workspace `backend`, cualquier modificación futura que debilite accidentalmente alguna defensa romperá el pipeline de pruebas.
7. **Conclusión:**
   Los 12 módulos de Pentesting Web quedan cubiertos y verificados automáticamente en el código del proyecto.

### Bloque de evidencia SEG-E2: Verificación de transporte seguro, Edge Secret y dependencias libres de CVE

1. **Descripción (para una persona no técnica):**
   Confirmamos que el servidor web protege toda comunicación mediante cabeceras de seguridad modernas, exige identificación secreta desde el proxy frontal y no utiliza librerías públicas con vulnerabilidades conocidas en producción.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `scripts/check-security-headers.mjs`, `frontend/vercel.json`, `frontend/nginx.conf`, `package-lock.json`.
   - Comandos ejecutados:
     ```bash
     npm run check:headers
     npm run audit:production
     ```
3. **Captura de pantalla / Imagen:**
   ![Verificación de 27 cabeceras de seguridad y auditoría npm sin vulnerabilidades](./assets/evidencias/ev-06-security-headers-audit.png)
4. **Resultado:**
   - `npm run check:headers`: **`27 / 27 PASS`** (`Todas las comprobaciones de transporte seguro pasan.`).
   - `npm run audit:production`: **`found 0 vulnerabilities`** (código de salida `0`).
5. **Explicación del resultado:**
   El backend rechaza con `403` tráfico directo sin `X-Edge-Secret` o sin protocolo HTTPS, aplica política `CSP` estricta sin scripts en línea y mantiene limpia su cadena de dependencias productivas.
6. **Comentario:**
   Las cabeceras `CSP`, `COOP`, `CORP`, `X-Frame-Options: DENY` y `X-Content-Type-Options: nosniff` también fueron verificadas directamente sobre Nginx dentro del contenedor Docker (`ev-04-docker-http-headers.png`).
7. **Conclusión:**
   Las categorías OWASP Top 10 de diseño seguro, control de acceso, transporte criptográfico y componentes externos cuentan con verificación integral vigente.
