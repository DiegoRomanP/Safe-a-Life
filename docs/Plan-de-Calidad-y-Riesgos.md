# Plan de Calidad y Gestión de Riesgos — Save a Life

> Estado: **Vigente** | Alcance: **Calidad técnica, seguridad, privacidad de datos personales y límites clínico-legales en Perú**.

Este documento define las compuertas de calidad (`Quality Gates`) obligatorias del proyecto **Save a Life**, así como la matriz de riesgos técnicos, operativos, legales y clínicos con sus controles verificados.

---

## 1. Estándares y métricas de calidad del software

| Dimensión de calidad | Umbral mínimo exigido | Herramienta / Mecanismo | Estado verificado |
| --- | --- | --- | --- |
| Compilación TypeScript | `0` errores de tipo en todos los workspaces | `npm run typecheck` | Cumplido |
| Análisis estático (`ESLint`) | `0` errores en `backend` y `@save-a-life/frontend` | `npm run lint --workspace backend`, `npm run lint --workspace @save-a-life/frontend` | Cumplido |
| Cobertura de regresión automatizada | `100%` de suites aprobadas sin pruebas deshabilitadas | `npm run test` (`887` backend + `458` frontend) | Cumplido (`1,345/1,345`) |
| Seguridad defensiva y transporte | `12/12` módulos Labs 1–3, `27/27` cabeceras HTTP y `0` CVE prod | `security-verification.test.ts`, `check:headers`, `audit:production` | Cumplido |
| Rendimiento de caché | Aceleración >= `5x`, reducción RPC >= `75%`, cero PII cacheada | `npm run perf:cache`, revisión de `cached-institutions-service.ts` | Cumplido (`20.36x`, `95.33%`) |
| Contenedorización reproducible | `docker compose config` válido y servicios `healthy` | `docker compose up -d --wait backend frontend` | Cumplido (`healthy`) |
| Higiene de código y secretos | `0` secretos/PII en repo/logs y cumplimiento de reglas de estilo | Revisión de `git diff main..HEAD` | Cumplido |

---

## 2. Registro y mitigación de riesgos

| ID | Categoría | Riesgo identificado | Impacto | Control implementado / Estado |
| --- | --- | --- | --- | --- |
| `RSK-01` | Privacidad / Seguridad | Fuga de datos personales sensibles (grupo sanguíneo, ubicación, correo) mediante caché compartida o logs. | Crítico | Caché prohibida para donantes/auth/auditoría; claves con hash `SHA-256` por actor; logger redacta PII y coordenadas (`ADR-010`). |
| `RSK-02` | Autorización | Escalada horizontal (IDOR) entre donantes o hospitales, o bypass por interfaz modificada. | Crítico | Autorización aplicada en servidor + políticas RLS en PostgreSQL; mutaciones sensibles requieren `AAL2`, `step-up` o `X-Contextual-Grant`. |
| `RSK-03` | Seguridad Web | Ataques OWASP Top 10 (`XSS`, `CSRF`, `XXE`, `SSTI`, `SQLi`, `SSRF`, `OS Command`). | Alto | Validado con suite automatizada de 12 módulos (`security-verification.test.ts`) y `27` checks de cabeceras (`check:headers`). |
| `RSK-04` | Clínico / Legal (Perú) | Confundir la preselección automática con certificación médica o incumplir la Ley N.º 29733 / normativa MINSA. | Alto | El prototipo declara explícitamente límites académicos, no expone pacientes/diagnósticos y mantiene intervalos clínicos configurables; **pendiente de validación profesional legal y clínica antes de uso real**. |
| `RSK-05` | Operación / Despliegue | Divergencia entre entorno local de desarrollo y servidor destino (`Vercel`/Render/Docker). | Medio | `Dockerfile` multi-stage con `node:24.19.0-slim` y `nginx-unprivileged` + `docker-compose.yml` unificado y probado. |
| `RSK-06` | Disponibilidad / Consistencia | Envíos duplicados de invitaciones por reintentos o cambios concurrentes de estado en necesidades. | Medio | Patrón outbox transaccional idempotente (`ADR-005`), `Idempotency-Key` en confirmaciones y máquina de estados estricta (`need-state.ts`). |

---

## 3. Evidencias de control de calidad y mitigación de riesgos

### Bloque de evidencia PCR-E1: Control de riesgos de seguridad web y vulnerabilidades de componentes (`RSK-02`, `RSK-03`)

1. **Descripción (para una persona no técnica):**
   Para reducir al mínimo el riesgo de intrusiones o fallos de seguridad antes de entregar el sistema, ejecutamos pruebas automáticas que atacan nuestras propias defensas y revisan que las librerías de terceros no tengan fallas conocidas.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `backend/src/security/security-verification.test.ts`, `scripts/check-security-headers.mjs`, `package-lock.json`.
   - Comandos ejecutados:
     ```bash
     npm test --workspace backend -- src/security/security-verification.test.ts
     npm run check:headers && npm run audit:production
     ```
3. **Captura de pantalla / Imagen:**
   ![Validación automatizada de los 12 vectores de riesgo Web](./assets/evidencias/ev-05-security-labs-1-2-3.png)
   ![Comprobación de cabeceras y auditoría sin vulnerabilidades](./assets/evidencias/ev-06-security-headers-audit.png)
4. **Resultado:**
   - Suite defensiva Labs 1–3 / OWASP: **`12 / 12 PASS`** (`1.21s`).
   - Cabeceras de borde y transporte seguro: **`27 / 27 PASS`**.
   - Auditoría de dependencias productivas: **`0 vulnerabilities`**.
5. **Explicación del resultado:**
   La automatización convierte la gestión de riesgos técnicos en compuertas objetivas repetibles en cada cambio del proyecto.
6. **Comentario:**
   Permanece documentado como riesgo externo no resoluble solo con código (`RSK-04`) la revisión legal/clínica oficial previa a cualquier piloto hospitalario real en el Perú.
7. **Conclusión:**
   Los riesgos técnicos evaluados se encuentran mitigados y monitoreados con métricas verdes; los límites regulatorios quedan transparentados con claridad.
