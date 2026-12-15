# Manual de Usuario — Save a Life

> Estado: **Vigente** | Dirigido a: **Donantes voluntarios**, **Administradores hospitalarios** y **Superadministradores** | Uso académico con datos sintéticos (`@example.test`).

**Save a Life** permite que hospitales autorizados publiquen necesidades urgentes de glóbulos rojos (`RBC`) en Lima y contacten a donantes voluntarios compatibles cercanos sin exponer pacientes ni establecer contacto directo entre donante y paciente.

> [!IMPORTANT]
> **Aviso académico y clínico:** Este sistema es un prototipo educativo. Las confirmaciones registradas expresan intención de asistencia, pero cada hospital debe validar identidad, grupo sanguíneo real y elegibilidad médica presencialmente antes de cualquier extracción o transfusión.

---

## 1. Inicio y navegación pública

1. Ingresa a la dirección web principal (`/`) del portal.
2. En la portada puedes consultar los tres pasos del proceso (*El hospital publica*, *El sistema preselecciona*, *Tú decides*), iniciar el registro como donante (**Crear cuenta de donante**), reclamar un alta realizada por un hospital (**Reclamar alta asistida**) o acceder con una cuenta existente (**Ingresar**).

### Evidencia visual MU-E1: Portada pública e inicio de sesión

1. **Descripción (para una persona no técnica):**
   Capturamos la pantalla inicial de bienvenida y la pantalla de ingreso tal como las ve cualquier usuario al entrar desde la versión empaquetada en Docker, mostrando los botones de registro, reclamo de alta y acceso seguro.
2. **Artefacto y comando evaluado:**
   - Archivos evaluados: `frontend/src/features/public/LandingPage.tsx`, `frontend/src/features/auth/pages/LoginPage.tsx`.
   - Comando ejecutado:
     ```bash
     node /home/diego/.gemini/antigravity-cli/brain/a9b0bdd2-fa09-4181-b8d7-3a18e6d6c170/scratch/capture-ui-evidence.mjs
     ```
3. **Captura de pantalla / Imagen:**
   ![Portada pública de Save a Life](./assets/evidencias/ui-01-inicio-portada.png)
   ![Pantalla de inicio de sesión](./assets/evidencias/ui-02-ingresar.png)
4. **Resultado:**
   - Las rutas `/` e `/ingresar` renderizan al 100% con contraste accesible, tipografía cargada localmente y advertencia visible de uso académico sin datos reales.
5. **Explicación del resultado:**
   El visitante comprende inmediatamente qué hace y qué no hace la plataforma antes de ingresar datos personales.
6. **Comentario:**
   Desde `/ingresar` también se puede navegar a `/recuperar-acceso` en caso de olvido de contraseña.
7. **Conclusión:**
   La experiencia de entrada pública guía de forma clara hacia registro o inicio de sesión protegido.

---

## 2. Registro de donante y recuperación de acceso

### 2.1 Registro autónomo (`/registro`)
1. Haz clic en **Registrarme** o **Crear cuenta de donante**.
2. Completa nombre, correo electrónico (solo sintético en pruebas), contraseña segura, grupo sanguíneo declarado y ubicación aproximada.
3. Confirma tu correo desde el enlace enviado para habilitar tus credenciales.

### 2.2 Recuperación de acceso (`/recuperar-acceso`)
1. Si olvidaste tu contraseña, pulsa **¿Olvidaste tu contraseña?** en `/ingresar`.
2. Ingresa tu correo y solicita las instrucciones de restablecimiento. Por seguridad, el sistema mostrará siempre una respuesta uniforme sin confirmar si el correo existe.

### Evidencia visual MU-E2: Flujos de registro y recuperación de contraseña

1. **Descripción (para una persona no técnica):**
   Verificamos que una persona nueva pueda abrir el formulario de registro y que quien pierda su contraseña tenga un camino sencillo para recuperarla sin revelar información privada a terceros.
2. **Artefacto y comando evaluado:**
   - Rutas evaluadas: `/registro` y `/recuperar-acceso` en `frontend/src/app/routes.tsx`.
   - Comando ejecutado:
     ```bash
     node /home/diego/.gemini/antigravity-cli/brain/a9b0bdd2-fa09-4181-b8d7-3a18e6d6c170/scratch/capture-ui-evidence.mjs
     ```
3. **Captura de pantalla / Imagen:**
   ![Formulario de registro de donante](./assets/evidencias/ui-03-registro-donante.png)
   ![Pantalla de recuperación de acceso](./assets/evidencias/ui-04-recuperar-acceso.png)
4. **Resultado:**
   - Ambos formularios cargaron sin errores (`HTTP 200`), mostrando etiquetas claras, validaciones accesibles y avisos de uso sintético.
5. **Explicación del resultado:**
   La interfaz de autenticación separa claramente alta voluntaria, activación asistida (`/activar-cuenta`) y recuperación, minimizando errores de usuario.
6. **Comentario:**
   También se verificó la adaptación móvil en resolución `390x844` (`ui-05-vista-movil.png`).
7. **Conclusión:**
   Los procesos de onboarding y recuperación cumplen criterios de claridad visual y usabilidad.

---

## 3. Portal del Donante (`/donante`)

Una vez iniciada la sesión con rol `donante`:
- **Invitaciones (`/donante`):** Lista invitaciones activas enviadas por hospitales autorizados junto a su sede, urgencia declarativa (`Normal`, `Urgente`, `Critica`), plazo en horario de Lima (`UTC-5`) y botón **Ver invitación** para confirmar o rechazar asistencia.
- **Mi perfil (`/donante/perfil`):** Permite actualizar grupo declarado, ubicación aproximada y disponibilidad. Si desactivas tu disponibilidad, tus invitaciones pendientes se invalidan automáticamente.
- **Historial (`/donante/historial`):** Muestra registro histórico de confirmaciones o rechazos emitidos.
- **Mis solicitudes (`/donante/solicitudes`):** Permite solicitar formalmente la corrección de datos (`nombre`, `correo`, `grupo declarado`) o la eliminación de tu cuenta.

---

## 4. Portal del Administrador Hospitalario (`/hospital`)

El personal hospitalario requiere autenticación multifactor (**MFA / TOTP**, nivel `AAL2`):
- **Resumen operativo (`/hospital`):** Panel con métricas en tiempo real (necesidades activas, metas alcanzadas, intenciones confirmadas, borradores) y tabla de atención rápida sin exponer datos no autorizados.
- **Necesidades (`/hospital/necesidades`):** Crear nuevas necesidades de glóbulos rojos seleccionando sede aprobada, grupo sanguíneo, radio de búsqueda en kilómetros y meta de confirmaciones; cambiar estado (`activa`, `cerrada`, `cancelada`).
- **Lotes de invitación y cobertura:** Antes de lanzar un lote, muestra un mapa con conteo agregado anónimo de candidatos compatibles.
- **Altas asistidas (`/hospital/altas`):** Registra donantes presenciales y genera códigos de activación con expiración y purga automática.

---

## 5. Portal de Superadministración (`/superadmin`)

Acceso exclusivo con MFA (`AAL2`) y verificación escalonada temporal (`step-up` de 5 minutos) para operaciones sensibles:
- **Tareas (`/superadmin`):** Bandeja unificada de aprobaciones pendientes (sedes por revisar y solicitudes ARCO).
- **Hospitales autorizados (`/superadmin/hospitales`):** Alta de instituciones y botón para autorizar o desautorizar su operación.
- **Sedes (`/superadmin/sedes`) y Administradores (`/superadmin/administradores`):** Aprobación de sedes con coordenadas verificadas, envío de invitaciones a administradores y revocación obligando motivo auditable.
- **Solicitudes (`/superadmin/solicitudes`), Configuración y Auditoría:** Revisión controlada mediante permisos temporales (`X-Contextual-Grant`) y consulta de bitácora sin datos sensibles.

### Evidencia visual MU-E3: Vistas operativas autenticadas de Donante, Hospital y Superadministrador

1. **Descripción (para una persona no técnica):**
   Para comprobar que cada tipo de usuario ve únicamente lo que le corresponde en su trabajo diario (el donante sus invitaciones, el hospital sus necesidades sin datos extra y el superadministrador la gestión de hospitales), capturamos los tres portales internos operando sobre el cliente compilado.
2. **Artefacto y comando evaluado:**
   - Portales `/donante`, `/hospital` y `/superadmin/hospitales` servidos desde `save-a-life-frontend:local` con respuestas de API simuladas bajo el contrato OpenAPI oficial.
   - Comando ejecutado:
     ```bash
     node /home/diego/.gemini/antigravity-cli/brain/a9b0bdd2-fa09-4181-b8d7-3a18e6d6c170/scratch/capture-ui-evidence.mjs
     ```
3. **Captura de pantalla / Imagen:**
   ![Portal del Donante - Mis invitaciones](./assets/evidencias/ui-06-portal-donante.png)
   ![Portal del Hospital - Resumen operativo](./assets/evidencias/ui-07-portal-hospital.png)
   ![Portal del Superadministrador - Hospitales autorizados](./assets/evidencias/ui-08-portal-superadmin.png)
4. **Resultado:**
   - Las tres interfaces muestran barra lateral contextual por rol, identificación clara del actor en esquina superior derecha (`Daniela Perez / Donante`, `Hospital Nacional Central / Ana Torres`, `Administracion central / Superadmin`), botón seguro **Cerrar sesión** y datos correctamente formateados.
5. **Explicación del resultado:**
   La separación visual y estructural evita confusiones operativas y refuerza el principio de mínimo privilegio en cada pantalla.
6. **Comentario:**
   Al pulsar **Cerrar sesión**, el navegador invoca `DELETE /api/v1/auth/sessions/current` y vacía la caché `queryCache` en memoria para que el siguiente usuario no herede vistas previas.
7. **Conclusión:**
   Los tres portales de rol ofrecen flujos completos, claros y alineados con los límites de privacidad de **Save a Life**.
