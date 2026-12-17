# Matriz de Trazabilidad Completa — Save a Life

> Estado: **Sincronizada** | Alcance: Trazabilidad bidireccional desde **Requisitos** hacia **Arquitectura/ADRs**, **Código Fuente**, **Casos de Prueba** y **Evidencias PNG**.

Esta matriz garantiza que cada requisito funcional y técnico cuente con implementación verificable, casos de prueba asociados y respaldo documental objetivo.

---

## 1. Matriz de trazabilidad requisitos ↔ código ↔ pruebas ↔ evidencia

| Requisito | Descripción resumida | ADR / Arquitectura | Módulos e implementaciones clave | Casos de prueba | Evidencia verificable |
| --- | --- | --- | --- | --- | --- |
| `RF-AUT-01` .. `03` | Registro, login `HttpOnly`, CSRF y cierre de sesión con limpieza | `ADR-004`, `ADR-007` | `backend/src/security/cookies.ts`, `frontend/src/lib/api/auth.ts`, `session.ts` | `CP-AUT-01` .. `03`, `07` | `ev-07-full-test-suite.png`, `ui-02-ingresar.png`, `ui-03-registro-donante.png` |
| `RF-AUT-04` .. `05` | MFA (`AAL2`) obligatorio institucional y `step-up` de 5 min | `ADR-004` | `frontend/src/app/routes.tsx`, `backend/src/security/guards.ts` | `CP-AUT-04` .. `05`, `CP-SEG-02` | `ev-05-security-labs-1-2-3.png`, `ui-07-portal-hospital.png` |
| `RF-AUT-06` | Alta asistida y reinicio limpio ante nuevo token de activación | `deploy/demo-bajo-costo` | `frontend/src/features/auth/pages/` (`b1eb4a6`) | `CP-AUT-06` | `ev-01-git-merge-main.png`, `ui-04-recuperar-acceso.png` |
| `RF-DON-01` .. `04` | Perfil donante, disponibilidad, respuestas idempotentes y ARCO | `ADR-001`, `ADR-003` | `backend/src/modules/donor-records/`, `frontend/src/features/donor/` | `CP-DON-01` .. `04` | `ui-06-portal-donante.png`, `ev-07-full-test-suite.png` |
| `RF-HOS-01` .. `04` | Necesidades `RBC`, máquina de estados, cobertura agregada y outbox | `ADR-005`, `ADR-008` | `backend/src/modules/need-records/`, `invitation-coordination/`, `email-delivery/` | `CP-MAT-01` .. `04`, `CP-EML-01` .. `03` | `ui-07-portal-hospital.png`, `ev-05-security-labs-1-2-3.png` |
| `RF-SA-01` .. `04` | Autorización de hospitales, `?estado=` en sedes, grants y auditoría | `ADR-003`, `ADR-006` | `backend/src/modules/identity-institutions/`, `frontend/src/features/superadmin/` | `CP-INS-01` .. `05` | `ui-08-portal-superadmin.png`, `ev-01-git-merge-main.png` |
| `RF-INF-01` / `RNF-REN-01..03` | Caché `LRU+TTL` acotada sin PII + benchmark reproducible | `ADR-010` | `ttl-cache.ts`, `cached-institutions-service.ts`, `perf-cache-benchmark.ts` | `CP-CAC-01` .. `06` | `ev-02-cache-benchmark.png` (`20.36x`, `95.33%` RPC) |
| `RF-INF-02` / `RNF-REN-05` | Caché cliente `queryCache` con deduplicación y limpieza al salir | `ADR-010` | `frontend/src/lib/cache/query-cache.ts`, `superadmin/api.ts` | `CP-CAC-07`, `CP-AUT-07` | `ev-07-full-test-suite.png` (`458/458` frontend PASS) |
| `RF-INF-03` / `RNF-CAL-01` | Contenedores Docker no privilegiados, Nginx gzip e inmutabilidad | `ADR-001`, `ADR-010` | `docker-compose.yml`, `frontend/Dockerfile`, `frontend/nginx.conf`, `backend/Dockerfile` | `CP-DOC-01` .. `03`, `CP-CAC-08` | `ev-03-docker-build-ps.png`, `ev-04-docker-http-headers.png` |
| `RNF-SEG-01` .. `05` | Borde HTTPS, CSP, 12 módulos Labs Semana 13, OWASP Top 10, audit npm | `ADR-004`, `ADR-006` | `backend/src/security/security-verification.test.ts`, `scripts/check-security-headers.mjs` | `CP-SEG-01` .. `12`, `CP-DOC-04` | `ev-05-security-labs-1-2-3.png`, `ev-06-security-headers-audit.png` |
| `RNF-CAL-02` .. `04` | Tipado, ESLint, responsividad móvil (`390x844`) y límites clínicos | `ADR-001`, `ADR-002` | `package.json`, `frontend/src/app/routes.tsx` | `CP-UI-01` | `ui-05-vista-movil.png`, `ev-07-full-test-suite.png` |

---

## 2. Evidencia de integridad de trazabilidad y compilación documental

### Bloque de evidencia MT-E1: Verificación de enlaces cruzados y compilación de la biblioteca documental

1. **Descripción (para una persona no técnica):**
   Para comprobar que todos los documentos creados (incluyendo sus tablas de trazabilidad, diagramas e imágenes) están bien conectados sin enlaces rotos ni errores de formato dentro del sitio de documentación del proyecto, compilamos toda la documentación con la herramienta oficial VitePress.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `docs/README.md`, `docs/.vitepress/config.mts`, los 13 documentos nuevos y sus 15 imágenes en `docs/assets/evidencias/`.
   - Comando ejecutado:
     ```bash
     npm run docs:build
     ```
3. **Captura de pantalla / Imagen:**
   ![Grafo de integración del proyecto y trazabilidad desde main](./assets/evidencias/ev-01-git-merge-main.png)
4. **Resultado:**
   - Compilación de `VitePress` ejecutada en etapa final con código de salida `0` y sin enlaces internos muertos (`deadLinks`).
   - Cada fila de la matriz vincula directamente requisitos, ADRs, rutas reales de código fuente y archivos PNG existentes en disco.
5. **Explicación del resultado:**
   VitePress valida durante la compilación que cada vínculo interno entre archivos `.md` e imágenes exista y genere HTML estático navegable con buscador local incluido.
6. **Comentario:**
   El histórico de documentación previa (`1_Primeros_Alcances.md`, `ADR-001..008`, planes anteriores) se conservó intacto manteniendo sus rutas citadas por scripts y agentes.
7. **Conclusión:**
   Existe trazabilidad completa de punta a punta desde la necesidad funcional hasta la evidencia gráfica verificada en repositorio.
