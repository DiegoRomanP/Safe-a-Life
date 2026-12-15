# Requisitos de Software (ERS / No Funcionales y Técnicos) — Save a Life

> Estado: **Vigente** | Stack aprobado: **ADR-001 + ADR-010** | Prototipo académico sin afirmación de cumplimiento clínico ni legal definitivo.

Este documento complementa a [Requisitos Funcionales](./Requisitos-Funcionales.md) detallando los requisitos técnicos, atributos de calidad (`RNF`), interfaces externas, restricciones de diseño y criterios medibles del software **Save a Life**.

---

## 1. Interfaces externas e infraestructura tecnológica

| Capa | Tecnología aprobada | Puerto / Protocolo | Justificación y referencia |
| --- | --- | --- | --- |
| Cliente Web (`frontend/`) | React 18, TypeScript, Vite, CSS modular | HTTP/HTTPS (`8080` en Docker, Nginx unprivileged) | SPA estática con enrutamiento por rol (`ADR-001`, `ADR-004`). |
| Servidor API (`backend/`) | Node.js 24 (`24.19.0-slim`), Express, TypeScript | HTTP interno (`3000`) + Proxy HTTPS (`X-Edge-Secret`) | Monolito modular con separación de controladores, servicios y adaptadores (`ADR-001`). |
| Base de Datos y Auth | PostgreSQL / Supabase + RPC (`service_role` allowlist) | HTTPS / RPC parametrizado | Aislamiento por RLS y contratos RPC estrictos (`ADR-003`, `ADR-006`). |
| Mensajería asíncrona | Cola Outbox + Worker Node.js + Resend API | HTTPS TLS + firma de idempotencia | Envío auditable y desacoplado de notificaciones (`ADR-005`). |
| Caché en proceso | `CacheStore` (`LRU + TTL`) en backend y `queryCache` en frontend + Nginx `gzip/immutable` | Memoria de proceso / HTTP headers | Aceleración de lecturas sin introducir infraestructura externa no aprobada (`ADR-010`). |

---

## 2. Requisitos No Funcionales (`RNF`)

### 2.1 Rendimiento y eficiencia (`RNF-REN`)

| ID | Atributo | Métrica objetivo | Valor medido |
| --- | --- | --- | --- |
| `RNF-REN-01` | Aceleración de lecturas repetidas institucionales | >= 5x respecto a llamadas RPC directas sin caché | **20.36x** (`5,529.75 ms` -> `271.62 ms` en 300 ops). |
| `RNF-REN-02` | Reducción de tráfico hacia Supabase RPC en lecturas frecuentes | >= 75% de reducción con 2% de escrituras | **95.33%** de reducción (`300` -> `14` llamadas RPC). |
| `RNF-REN-03` | Tasa de aciertos (`hitRate`) de caché | >= 85% en carga repetitiva institucional | **97.28%** (`286` aciertos / `8` fallos). |
| `RNF-REN-04` | Compresión HTTP y cacheo de activos estáticos | Assets comprimidos con `gzip` + `Cache-Control: immutable` | JS reducido de `574.52 kB` a `168.60 kB` gzip; caché `31536000s`. |
| `RNF-REN-05` | Deduplicación de peticiones concurrentes en UI | Múltiples componentes montados a la vez emiten 1 sola petición GET | Verificado mediante `frontend/src/lib/cache/query-cache.ts`. |

### 2.2 Seguridad y privacidad (`RNF-SEG`)

| ID | Requisito técnico | Implementación verificada |
| --- | --- | --- |
| `RNF-SEG-01` | Transporte seguro y secreto de borde | `EDGE_SHARED_SECRET` + `X-Forwarded-Proto: https` en producción (`check:headers` 27/27). |
| `RNF-SEG-02` | Política estricta de contenido (`CSP`) y aislamiento de origen | `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `COOP/CORP same-origin`. |
| `RNF-SEG-03` | Protección contra inyecciones y carga XML | Parsers JSON exclusivos (sin XML/`XXE`), sin `child_process`, HTML de emails escapado (`escapeHtml`), consultas parametrizadas. |
| `RNF-SEG-04` | Minimización de PII y exclusión en caché y logs | Prohibido cachear donantes, auth, auditoría o tokens; logs estructurados redactan correos, coordenadas y secretos. |
| `RNF-SEG-05` | Control de dependencias de producción | `npm audit --omit=dev` debe mantener **0 vulnerabilidades** conocidas. |

### 2.3 Portabilidad, mantenibilidad y calidad (`RNF-CAL`)

| ID | Requisito técnico | Criterio verificable |
| --- | --- | --- |
| `RNF-CAL-01` | Contenedores Docker no privilegiados con comprobación de salud | `backend/Dockerfile` (`USER node`) y `frontend/Dockerfile` (`nginx-unprivileged`, UID no root) con `HEALTHCHECK` activo. |
| `RNF-CAL-02` | Tipado estricto y análisis estático sin errores | `npm run typecheck`, `npm run lint --workspace backend` y `npm run lint --workspace @save-a-life/frontend` salen con código `0`. |
| `RNF-CAL-03` | Limites clínicos explícitos en software y documentación | El sistema no certifica elegibilidad médica; las reglas temporales clínicas son configurables y no hardcodeadas. |
| `RNF-CAL-04` | Operación responsive e idempotencia | Vistas utilizables en móvil (`390x844`) y desktop (`1280x800`); escrituras protegidas con `Idempotency-Key`. |

---

## 3. Evidencias de verificación de requisitos técnicos

### Bloque de evidencia RNF-E1: Cumplimiento de rendimiento y eficiencia con caché (`ADR-010`)

1. **Descripción (para una persona no técnica):**
   Para comprobar que el sistema responde mucho más rápido cuando se consultan listas frecuentes (como hospitales o sedes) sin sobrecargar la base de datos ni almacenar datos personales sensibles en memoria, corrimos una prueba de carga automatizada comparando el sistema sin caché frente al sistema con nuestra caché nueva.
2. **Artefacto y comando evaluado:**
   - Archivo evaluado: `backend/src/shared/cache/ttl-cache.ts`, `backend/src/modules/identity-institutions/application/cached-institutions-service.ts`, `backend/scripts/perf-cache-benchmark.ts`.
   - Comando ejecutado:
     ```bash
     npm run perf:cache
     ```
3. **Captura de pantalla / Imagen:**
   ![Benchmark de rendimiento con y sin caché](./assets/evidencias/ev-02-cache-benchmark.png)
4. **Resultado:**
   - Sin caché: `300` operaciones en `5,529.75 ms` (promedio `18.43 ms/op`, `54.25 req/s`, `300` llamadas RPC).
   - Con caché `LRU+TTL`: `300` operaciones en `271.62 ms` (promedio `0.90 ms/op`, `p50: 0.0232 ms`, `1,104.49 req/s`, `14` llamadas RPC).
   - Mejora global: **`20.36x` de aceleración**, **`95.33%`** menos llamadas a base de datos y **`97.28%`** tasa de acierto (`hitRate`).
5. **Explicación del resultado:**
   La caché almacena únicamente lecturas institucionales públicas/no personales durante una ventana de 30 segundos y se invalida de inmediato ante cualquier cambio (`2%` de escrituras simuladas). Gracias a ello, solo las consultas tras una invalidación o arranque inicial visitan el backend simulado.
6. **Comentario:**
   El algoritmo LRU asegura un techo máximo de memoria (`maxEntries: 256`), evitando fugas de RAM aunque crezca el tráfico.
7. **Conclusión:**
   Los requisitos `RNF-REN-01`, `RNF-REN-02` y `RNF-REN-03` superan ampliamente sus metas cuantitativas establecidas.

### Bloque de evidencia RNF-E2: Adaptación móvil y calidad visual del cliente (`RNF-CAL-04`)

1. **Descripción (para una persona no técnica):**
   Probamos cómo se ve y adapta la pantalla de acceso en un teléfono móvil pequeño (390 píxeles de ancho) dentro del servidor web empaquetado, para asegurarnos de que los botones y campos de texto sean legibles sin desplazamientos horizontales incómodos.
2. **Artefacto y comando evaluado:**
   - Archivo/ruta evaluada: `frontend/src/features/auth/pages/LoginPage.tsx` servido por `save-a-life-frontend:local` en `http://127.0.0.1:8080/ingresar`.
   - Comando ejecutado:
     ```bash
     node /home/diego/.gemini/antigravity-cli/brain/a9b0bdd2-fa09-4181-b8d7-3a18e6d6c170/scratch/capture-ui-evidence.mjs
     ```
3. **Captura de pantalla / Imagen:**
   ![Vista móvil de inicio de sesión Save a Life](./assets/evidencias/ui-05-vista-movil.png)
4. **Resultado:**
   - Captura a `390x844 px` completada sin desbordamientos horizontales; cabecera institucional, aviso de uso académico, campos de correo/contraseña y enlace de recuperación completamente legibles y accesibles al tacto.
5. **Explicación del resultado:**
   La maquetación apila la columna informativa superior sobre el formulario principal en resoluciones móviles, manteniendo contraste adecuado y etiquetas asociadas a cada entrada.
6. **Comentario:**
   La advertencia explícita *«No ingreses datos reales en este prototipo»* refuerza el requisito ético y de privacidad académica directamente en la interfaz de entrada.
7. **Conclusión:**
   Se verifica el cumplimiento visual, responsivo y de accesibilidad básica especificado en `RNF-CAL-04`.
