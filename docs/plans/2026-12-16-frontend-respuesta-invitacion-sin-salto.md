# Plan: responder una invitación sin que la página salte

| Campo | Valor |
| --- | --- |
| Estado | Implementado, verificado y revisado (PASS frontend ronda 3; clínica PASS ronda 2); pendiente de aprobación de la persona usuaria |
| Fecha | 2026-12-16 |
| Rama | `frontend` (local) |
| Origen | La persona usuaria notó una «recarga» al cambiar la respuesta en el detalle de una invitación, y pidió quitar el recuadro «Antes de responder» |
| Alcance | `frontend/src/features/donor/pages/InvitationDetailPage.tsx` y su prueba |
| Gate | `reviewer-front` y `clinical-safety-reviewer` (cambia un texto clínico), independientes del autor |

## 1. Problema

No era una recarga: el menú, el título y la página se mantenían, y el foco seguía en el botón pulsado con un clic real.
Lo que se veía era un salto. Medido a 1440 px:

- El aviso de éxito aparecía **arriba** de los botones y los empujaba ~145 px hacia abajo.
- Al cambiar otra vez la respuesta, ese aviso de arriba se encogía a «Guardando…» y volvía a crecer con el aviso nuevo.
  Los botones subían a 848 px a los 30 ms y volvían a 993 px a los 80 ms: un sube-y-baja.
- La causa en los dos casos era la posición del aviso, encima de los botones.

Además, el recuadro «Antes de responder» repetía una frase sin utilidad («Abrir esta invitación no registra una
respuesta»).

## 2. Cambios

1. Los avisos (éxito, «Guardando tu respuesta…» y error) van **debajo** de los botones. Al aparecer ya no mueven lo que
   se acaba de pulsar.
2. Al volver a responder, la zona del aviso no se achica.
   - El aviso anterior sigue visible mientras se guarda.
   - «Guardando tu respuesta…» va en una línea propia (`data-saving-status`, `min-h-5`) que conserva su alto aunque quede
     vacía.
   - Al terminar, el aviso se reemplaza por el nuevo.
   - Si falla, se quitan los dos y queda solo el error.
3. Se quita el recuadro «Antes de responder». Queda una sola frase corta junto a los botones, con lo obligatorio
   (AGENTS.md: el sistema no certifica elegibilidad): «Confirmar es solo tu intención de asistir: el hospital verificará
   tu identidad, grupo y elegibilidad antes de cualquier donación.». También aparece cuando la primera respuesta se da por el correo.

## 3. Aceptación

- La posición de los botones no cambia al responder ni al cambiar otra vez la respuesta, tampoco con el scroll al fondo de
  la página.
- El aviso de éxito sigue anunciándose (`aria-live="polite"`) y el foco sigue en el botón pulsado.
- La frase clínica corta está visible cada vez que se puede responder.
- `test`, `lint` y `build` del workspace `frontend` pasan.

## 4. Bitácora

- 2026-12-16: causa medida en el navegador: botón en 993 → 848 → 993 px. Plan aprobado por la persona usuaria, con la
  frase clínica corta en lugar de quitar el aviso del todo.
- 2026-12-16: implementado. Al quitar el recuadro falló 1 prueba que buscaba el texto viejo. Se actualizó para comprobar la
  frase nueva y la ausencia del recuadro. Se agregaron 2 casos:
  - los avisos quedan después de los botones en el DOM;
  - al cambiar otra vez, el aviso pasa por «Guardando…» y luego al nuevo, sin quedar vacío.
- 2026-12-16: verificación:
  - `frontend`: 480/480 pruebas, lint + typecheck y build OK;
  - en el navegador, contra el backend local, se cambió la respuesta dos veces seguidas y el botón quedó siempre en
    661 px. El recuadro ya no está y la frase clínica sí.
- 2026-12-16: revisión ronda 1 (`reviewer-front` y `clinical-safety-reviewer`): **frontend PASS** y **clínica BLOCKED**
  (severidad baja).
  - La frase había perdido «grupo», que el donante solo declara y que el hospital debe verificar. Se corrigió a «…tu
    identidad, grupo y elegibilidad antes de cualquier donación.».
  - Quitar el recuadro se consideró aceptable.
  - Observaciones de frontend atendidas:
    - el comentario de `answer()` y el §2.2 del plan atribuían el arreglo a «no vaciar el aviso»; el arreglo real es el
      reordenamiento;
    - la segunda prueba nueva no detectaba nada y se reemplazó por el caso de fallo: tras un éxito, un segundo cambio
      que falla no deja el aviso de éxito junto al error.
- 2026-12-16: tras la corrección, `frontend` 480/480 pruebas, lint + typecheck y build OK.
- 2026-12-16: ronda 2: **PASS** en frontend y en clínica. La frase recupera «grupo» y «antes de cualquier donación», y
  la prueba de fallo es significativa. No verificado por el revisor: navegador, lector de pantalla real y backend.
- 2026-12-16: la persona usuaria notó que, **con la página bajada hasta los botones**, toda la pantalla seguía moviéndose.
  - Reproducido a 1440×700 con el scroll al fondo tras un primer aviso: mientras se guardaba, el aviso grande se cambiaba
    por la línea «Guardando…» y la página se acortaba 145 px (alto 1062 → 917).
  - El navegador subía el scroll de 362 a 217 y el botón pasaba de 238 a 383 px; al llegar el aviso nuevo volvía. Era
    el caso que la revisión había dejado como observación (posible salto residual con el scroll al fondo).
  - Corrección: la zona del aviso no se achica al volver a responder.
    - El aviso anterior sigue visible mientras se guarda.
    - «Guardando tu respuesta…» va en una línea propia (`data-saving-status`, `min-h-5`) que conserva su alto aunque esté
      vacía.
    - Al llegar el resultado, el aviso se reemplaza por otro del mismo tamaño.
    - Solo se achica si falla, porque se quita el aviso de éxito y aparece el error.
  - Prueba nueva: al cambiar otra vez, mientras se guarda, conviven el aviso anterior y «Guardando…». Con la versión
    anterior falla.
  - `frontend`: 481/481 pruebas, lint + typecheck y build OK.
  - En el navegador, a 1440×700 con el scroll al fondo y dos cambios (`PATCH` 200), el scroll quedó en 382, el botón en
    218 px y el alto en 1082 durante todo el proceso.
- 2026-12-16: ronda 3 (`reviewer-front`):
  - El código y las pruebas no tuvieron hallazgos:
    - `aria-live` anuncia solo «Guardando…» y luego el aviso nuevo, sin anuncios dobles;
    - el `<p>` vacío no se lee;
    - en la primera respuesta la zona solo crece;
    - la prueba nueva falla con la versión anterior.
  - Bloqueó solo por el §2.2 del plan, que no describía el comportamiento nuevo. El revisor indicó que, corregido eso, el
    PASS no requería revisar el código otra vez.
  - Se corrigieron el §2.2 y el §3 («tampoco con el scroll al fondo»): **PASS**.
  - El texto clínico no cambió desde el PASS clínico de la ronda 2.
