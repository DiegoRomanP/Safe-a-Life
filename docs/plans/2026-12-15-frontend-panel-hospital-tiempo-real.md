# Plan: el panel del hospital se actualiza solo (H5.2)

| Campo | Valor |
| --- | --- |
| Estado | Implementado, verificado y revisado (PASS en ronda 2); pendiente de prueba y aprobación de la persona usuaria |
| Fecha | 2026-12-15 |
| Rama | `frontend` (local, desde `main` en `1c5efe9`) |
| Historia | H5.2 (Must): «… el dashboard se actualiza en < 5 s» (`Save_a_Life.xlsx`, hoja Backlog) |
| Alcance | Solo `frontend/`; sin cambios de backend ni de contrato |
| Gate | `reviewer-front` independiente del autor |

## 1. Problema

Cuando un donante confirma o rechaza, el hospital no lo ve hasta recargar la página. Las pantallas afectadas son:

- el **Resumen operativo** (`SummaryPage`, HOS-01): es el «dashboard» de la historia, con el indicador «Intenciones
  confirmadas»;
- la lista de **Necesidades** (`NeedsPage`), con su «N de M»;
- **Respuestas** (`NeedResponsesPage`), con la lista y el contador de intenciones;
- el **detalle de la necesidad** (`NeedDetailPage`), con el avance «N de M».

## 2. Cambios

1. **`lib/usePolling.ts` (nuevo):** llama a una función cada `PANEL_REFRESH_MS` (4 s) mientras esté activo y la pestaña
   esté visible. Con la pestaña oculta no pide nada; al volver revalida enseguida.
2. **Respuestas:** cada vuelta cambia la identidad de la lectura y `useDemoQuery` revalida mostrando los datos anteriores
   (`refreshing`), sin volver a «Cargando».
   - Si una vuelta falla por red o servidor, se conserva la última lista de esa necesidad y no se muestra error.
   - Si responde «sin permiso» (403/404), el error sí se muestra y la lista desaparece.
   - El 401 ya lo maneja `call()`, que expira la sesión.
3. **`HospitalContext.refreshNeeds` (nuevo):** revalida en silencio solo `GET /hospitals/me/needs`, sin repetir sedes ni
   altas.
   - No corre durante una escritura (`inFlight`).
   - Una carga completa posterior invalida sus respuestas viejas (`needsSeq`).
   - Sin permiso, recarga el área para mostrarlo; con red o servidor caídos, conserva la lista.
4. **Resumen, Necesidades y Detalle:** usan `refreshNeeds` en cada vuelta. El Resumen y Necesidades solo lo hacen si hay
   alguna necesidad que todavía puede recibir respuestas.
   - Para no acumular vueltas si el backend tarda más que el intervalo, `refreshNeeds` no arranca una nueva mientras la
     anterior no terminó.
   - Respuestas, por la misma razón, no programa la siguiente vuelta mientras la anterior está en curso (`refreshing`).
5. **Cuándo se revalida:** solo si la necesidad está `activa` o `meta_alcanzada`, los estados en que todavía llegan
   respuestas (`isLiveNeed` en `labels.ts`). Una necesidad `borrador`, `cerrada`, `cancelada` o `vencida` no se revalida.
6. **El mapa de cobertura no entra en la vuelta:** el backend lo limita a 20 consultas por hora y por admin (ADR-008), y
   `CoverageSection` solo se vuelve a pedir cuando cambia el estado de la necesidad.

## 3. Aceptación

- Con latencia normal, una respuesta nueva aparece en el Resumen, en Necesidades, en Respuestas y en el detalle en menos de
  5 s, sin recargar ni pasar por «Cargando».
- Con la pestaña oculta o una necesidad terminada no se hacen peticiones.
- La revalidación del detalle no repite sedes, altas ni cobertura.
- `test`, `lint` y `build` del workspace `frontend` pasan.

## 4. Bitácora

- 2026-12-15: plan aprobado por la persona usuaria. Implementado:
  - `lib/usePolling.ts` y su prueba (5 casos);
  - `NeedResponsesPage`, `NeedDetailPage`, `HospitalContext` y `labels.ts`;
  - `pages/PanelRefresh.test.tsx` (7 casos): respuesta nueva sin «Cargando», pestaña oculta, necesidad terminada, fallo
    de servidor que conserva la lista, sin permiso que la oculta, y detalle que solo pide necesidades.
- 2026-12-15: verificación. `frontend`: 470/470 pruebas (12 nuevas), lint + typecheck y build OK.
- 2026-12-15: prueba real contra el backend local (`npm run dev:local`), con el script `backend/.local/prueba-panel-hospital.mts`
  (fuera de git):
  - `admin1` publicó una necesidad O+ en Sede Central Uno y el lote invitó a 1 donante.
  - Con Respuestas abierta en el navegador, el donante confirmó con el enlace del correo del buzón local.
  - La pantalla cambió sola a «1 intención confirmada», con su nombre y grupo declarado, a los **3,97 s** de la respuesta
    `200` (medido con un `MutationObserver`).
  - Se confirmó además que la primera respuesta solo se da con el enlace del correo: `PATCH
    /donors/me/invitations/{id}/response` responde 409 si la invitación aún no tiene respuesta (RF-INV-04).
- 2026-12-15: revisión `reviewer-front` (subagente de contexto separado), ronda 1: **BLOCKED**.
  - **B1:** el Resumen operativo, que es el «dashboard» de H5.2, no se revalidaba (tampoco Necesidades). Se corrigió en las
    dos pantallas.
  - Observación atendida: con respuestas más lentas que el intervalo, las vueltas se acumulaban. Ahora hay una sola vuelta
    a la vez en `refreshNeeds` y en Respuestas.
  - Quedan anotadas sin cambio tres observaciones:
    - Si el estado cambia por una vuelta con el foco en «Cancelar necesidad», el botón desaparece y el foco cae al body.
    - El «N de M» del detalle no está en una región viva.
    - El refresco mantiene viva la sesión de una pestaña desatendida; no hay un requisito de cierre por inactividad.
- 2026-12-15: tras la corrección:
  - `frontend`: 474/474 pruebas. `PanelRefresh.test.tsx` suma 4 casos: el indicador del Resumen cambia, Necesidades se
    revalida, sin necesidades vivas no se revalida, y con una vuelta pendiente no se lanza otra (sin la protección habría
    3 peticiones encimadas).
  - Lint + typecheck y build OK.
  - Prueba real en el Resumen: el donante cambió su respuesta a «rechazada» desde la app y el indicador «Intenciones
    confirmadas» pasó solo de 1 a 0 a los 0,42 s. El peor caso es el intervalo más la latencia: 4 s + 1 latencia en el
    Resumen, Necesidades y Detalle, y 4 s + 2 latencias en Respuestas.
- 2026-12-15: ronda 2 de `reviewer-front`: **PASS**.
  - Confirmó que B1 está resuelto y que ya no hay vueltas encimadas: en Respuestas el periodo queda en 4 s más la latencia,
    sin bucles.
  - Confirmó que la prueba del `fetch` retenido distingue +1 de +3 y que la ref `polling` se libera en todos los caminos.
  - Observaciones anotadas sin cambio:
    - `lib/api/http.ts` no tiene timeout: una petición colgada frena la revalidación hasta que el navegador la falle. Un
      `AbortSignal.timeout` de unos 10 s lo acotaría.
    - En Respuestas, con más de 0,5 s de latencia el peor caso supera los 5 s. La aceptación «< 5 s» vale con latencia
      normal; en local se midió 3,97 s.
    - No hay prueba de Respuestas con una respuesta lenta.
    - Siguen sin cambio las tres de la ronda 1.
  - No verificado por el revisor: pruebas reales contra el backend (las hizo el autor) y lector de pantalla real.
