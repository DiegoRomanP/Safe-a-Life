# Plan: la zona del donante se marca solo con el mapa (sin latitud ni longitud)

| Campo | Valor |
| --- | --- |
| Estado | Implementado, verificado y revisado (PASS frontend y privacidad, ronda 2); pendiente de prueba y aprobación de la persona usuaria |
| Fecha | 2026-12-16 |
| Rama | `frontend` (local; sobre `cdd5a28`) |
| Origen | Observación del profesor: los campos de latitud y longitud junto al mapa confunden, si el mapa ya permite elegir |
| Alcance | `frontend/` (perfil, onboarding y mapa del donante) y unas líneas de `scripts/test-e2e-real.mjs`; sin cambios de backend ni de contrato |
| Gate | `reviewer-front` y `security-privacy-auditor` (la ubicación es un dato sensible), independientes del autor |

## 1. Problema

En **Mi perfil** (DON-02) y en **Completa tu perfil** (DON-01) se veían el mapa y, debajo, los campos **Latitud** y
**Longitud**. Solo se ocultaban con un token de Mapbox (`lib/mapbox.ts`), que no hay en local ni en las demos sin token. Sin
embargo, el mapa (`LocationMap`, teselas de OpenStreetMap) ya es un control completo:

- se usa con mouse y con teclado (flechas, `+`/`−` y Enter para marcar el centro);
- redondea a tres decimales (~110 m);
- rechaza puntos fuera del polígono de Lima.

## 2. Cambios

1. **Perfil y onboarding:** se quitan siempre los campos Latitud y Longitud y el texto «Máximo tres decimales». La zona se
   marca con el mapa o, si hay Mapbox, con la búsqueda de dirección. Lo que se guarda no cambia: la misma zona aproximada.
2. **`LocationMap`:**
   - Acepta un `error` opcional: se muestra debajo del mapa, se enlaza con `aria-describedby`, marca `aria-invalid` y pone
     el borde en rojo.
   - Expone con `ref` su elemento enfocable (`role="application"`), para llevar ahí el foco ante un error.
   - La pantalla de Sedes del superadmin, que también usa el mapa, no cambia: no pasa `error` ni `ref`.
3. **`location.ts`:** `zoneError(lat, lon)` valida la zona:
   - sin zona: «Marca tu zona en el mapa.»; con Mapbox, «Busca tu dirección o marca tu zona en el mapa.»;
   - con forma inválida, pide marcarla de nuevo;
   - fuera de Lima: «Elige un punto dentro de Lima.».

   En el onboarding, con Mapbox, el foco va a la búsqueda de dirección y sin Mapbox, al mapa. En el perfil va siempre al
   mapa.
4. **Texto de la zona marcada:** como el donante ya no ve coordenadas, bajo el mapa se dice cerca de qué distrito quedó,
   por ejemplo «Ubicación aproximada marcada en el mapa: cerca de Miraflores».
   - `districts.ts` tiene 22 distritos de referencia y `nearestDistrict` busca el más cercano.
   - Solo informa: no se guarda ni se envía al backend.
   - La pantalla de Sedes no cambia.
5. **`AddressSearch`:** si la búsqueda con Mapbox falla, el mensaje ya no pide escribir latitud y longitud («No se pudo
   buscar. Marca tu zona en el mapa.»). También se corrigió el comentario de `lib/mapbox.ts`.
6. **`scripts/test-e2e-real.mjs`** (de Diego): ya no escribe en Latitud ni Longitud.
   - Enfoca el mapa y presiona Enter, que marca el centro de Lima. Según el ancho de la ventana, Leaflet lo ajusta a los
     límites, así que queda a unos 0,5 a 2 km de Sede Central Uno, siempre dentro del radio de 10 km.
   - Luego espera «Ubicación aproximada marcada en el mapa».
   - **No se pudo ejecutar en Windows**, porque el script de npm usa `node_modules/.bin/tsx`. Lo debe confirmar Diego en
     su entorno.

## 2.1 Limitación conocida (decisión de la persona usuaria)

Sin Mapbox, la zona solo se elige con el mapa. Quien usa lector de pantalla puede marcarla con el teclado (Tab, flechas
y Enter) y escucha cerca de qué distrito quedó, pero **no puede elegir un distrito por texto**. La revisión propuso un
selector de distritos o un campo de coordenadas desplegable. La persona usuaria eligió la solución simple, porque es un
prototipo académico: el anuncio del distrito cubre lo principal, que es saber dónde quedó la zona, y lo demás queda como
mejora futura. En los bordes del área permitida (por ejemplo el Callao o el extremo norte y sur) el distrito
anunciado es solo el más cercano de la lista, de ahí el «cerca de».

## 3. Aceptación

- En perfil y onboarding no existen campos de latitud ni longitud.
- Sin zona marcada, el error queda en el mapa y el foco va a él; marcarla lo quita.
- Una zona fuera de Lima se rechaza al guardar, sin llamar al backend.
- Guardar una zona marcada con el mapa funciona contra el backend.
- `test`, `lint` (ESLint + typecheck) y `build` del workspace `frontend` pasan.

## 4. Bitácora

- 2026-12-16: plan aprobado por la persona usuaria (opción A: ajustar también la E2E de Diego y avisarle).
- 2026-12-16: al quitar los campos fallaron **8 pruebas** que escribían en Latitud y Longitud:
  - 2 de `OnboardingPage.address.test.tsx`, por el mensaje nuevo;
  - 3 de `OnboardingPage.test.tsx`;
  - 3 de `ProfilePage.test.tsx`.

  Se adaptaron para marcar la zona con el mapa, con el helper nuevo `test/map.ts`, que enfoca el mapa y presiona Enter,
  como una persona con teclado. Se agregaron casos:
  - no hay campos de latitud ni longitud;
  - error en el mapa con el foco en él;
  - zona fuera de Lima rechazada;
  - guardar la zona marcada con un clic;
  - marcar con Enter.

  En la primera corrida dos de los casos nuevos fallaron por el helper de etiquetas (`#` vacío lanza un error); se
  cambió la comprobación por la lista de etiquetas.
- 2026-12-16: verificación:
  - `frontend`: 477/477 pruebas, lint + typecheck y build OK;
  - `scripts/test-e2e-real.mjs`: `node --check` y ESLint OK; no se ejecutó, ver §2.6.
- 2026-12-16: verificación en el navegador contra el backend local:
  - **Mi perfil**: sin campos de coordenadas. Mover el mapa con las flechas y marcar con Enter, y luego Guardar →
    `PATCH /donors/me/profile` 200 y «Cambios guardados».
  - **Onboarding** (`donor1`): sin campos de coordenadas. Enviar sin zona → «Marca tu zona en el mapa.», `aria-invalid`
    en el mapa y el foco en él.
- 2026-12-16: revisión `reviewer-front`, ronda 1: **BLOCKED**.
  - **B1** (accesibilidad): sin campos ni Mapbox, quien usa lector de pantalla no sabe dónde marcó la zona. Se resolvió
    con la solución simple, anunciar el distrito más cercano, y la limitación quedó en §2.1.
  - **B2:** el mensaje de error de `AddressSearch` pedía escribir latitud y longitud. Se corrigió.
  - También se corrigieron las inexactitudes del plan: el centro que marca la E2E y el foco del perfil.
- 2026-12-16: tras la corrección:
  - `frontend`: 478/478 pruebas (`districts.test.ts` nueva), lint + typecheck y build OK.
  - En el navegador, el onboarding con Enter sobre el mapa anuncia «Ubicación aproximada marcada en el mapa: cerca de
    Cercado de Lima».
- 2026-12-16: ronda 2 (`reviewer-front` y `security-privacy-auditor`): **PASS** en frontend y en privacidad.
  - Aceptó el anuncio del distrito como mínimo aceptable, con la limitación del §2.1. B2 quedó resuelto.
  - Privacidad:
    - el distrito no sale del navegador, no se envía, no se registra y no va a analítica;
    - no se expone una coordenada más precisa que antes;
    - la zona guardada sigue siendo de ~110 m, validada también por el backend.
  - Observaciones sin cambio:
    - Si se marca de nuevo en el mismo distrito, el texto no cambia y el lector puede no volver a anunciarlo.
    - En los bordes el distrito es aproximado (anotado en §2.1).
    - Falta una prueba de que los 22 puntos de referencia estén dentro de Lima; el revisor los comprobó a mano.
- Pendiente: prueba de la persona usuaria, commit y aviso a Diego por la E2E.
