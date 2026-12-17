import { useState } from 'react';
import { Alert } from '../../../components/ui/Alert.js';
import { AuthShell } from '../components/AuthShell.js';
import { DevMailboxLink } from '../components/DevMailboxLink.js';
import { DevStatusPicker } from '../components/DevStatusPicker.js';
import { StepList } from '../components/StepList.js';
import { registrationSteps } from '../registrationSteps.js';
import { TokenConfirmCard } from '../components/TokenConfirmCard.js';
import {
  defaultTokenStatusCopy,
  TokenStatusView,
  type TokenStatus,
  type TokenStatusCopy,
} from '../components/TokenStatusView.js';
import { apiRequest } from '../../../lib/api/http.js';
import { tokenStatusFor } from '../tokenStatus.js';
import { useFragmentToken } from '../useFragmentToken.js';

// En el registro propio no interviene un hospital: un enlace vencido se renueva
// registrándose otra vez (createDonorRegistration responde igual exista o no la
// cuenta) y no hay operación de reenvío.
const verifyCopy: TokenStatusCopy = {
  ...defaultTokenStatusCopy,
  used: {
    ...defaultTokenStatusCopy.used,
    title: 'Tu correo ya fue verificado',
    badge: 'Correo verificado',
    tone: 'success',
    detail: 'Si ya definiste una contraseña, ingresa y completa tu perfil; si no, revisa el correo con el enlace para crearla.',
  },
  expired: {
    ...defaultTokenStatusCopy.expired,
    title: 'Enlace de verificación no disponible',
    detail: 'Este enlace ya no permite verificar el correo. Si tu correo ya fue verificado, ingresa y completa tu perfil; si no, regístrate otra vez para recibir un nuevo enlace.',
  },
};

// AUTH-02 paso 2 (`/verificar-correo#token`). El botón ejecuta verifyDonorEmail;
// después el backend cierra las sesiones y envía un segundo enlace para fijar la
// contraseña (barrera de sesión). La cuenta sigue inactiva hasta completar el perfil (DON-01).
export function VerifyEmailPage() {
  const { token } = useFragmentToken();
  const [status, setStatus] = useState<TokenStatus>(token ? 'valid' : 'invalid');

  async function verify(): Promise<boolean> {
    if (!token) return false;
    try {
      await apiRequest('POST', `/donor-email-verification-actions/${encodeURIComponent(token)}`);
      return true;
    } catch (error) {
      const next = tokenStatusFor(error);
      if (next) setStatus(next);
      return false;
    }
  }

  return (
    <AuthShell
      asideTitle="Crea tu cuenta de donante"
      asideDetail="Completa tu perfil con datos sintéticos para participar en la demostración."
      asideContent={<StepList label="Pasos del registro" steps={registrationSteps} current={2} />}
      asideFooter={
        <Alert tone="info" title="Privacidad del enlace">
          El token nunca se muestra en esta vista. No ingreses credenciales reales.
        </Alert>
      }
    >
      <div className="flex w-full max-w-[640px] flex-col items-center gap-6">
        {import.meta.env.DEV && <DevStatusPicker value={status} onChange={setStatus} />}
        <TokenStatusView
          status={status}
          copy={verifyCopy}
          validContent={
            <TokenConfirmCard
              idPrefix="verificar-correo"
              title="Verifica tu correo"
              description="Confirma que este correo es tuyo para continuar con el registro."
              actionLabel="Verificar correo"
              doneTitle="Correo verificado"
              doneDetail={
                <>
                  Te enviamos un segundo correo para crear tu contraseña. Después ingresa y completa tu perfil: la cuenta
                  se activa con el perfil obligatorio completo. <DevMailboxLink />
                </>
              }
              doneLink={{ to: '/ingresar', label: 'Ingresar' }}
              onConfirm={verify}
            />
          }
        />
      </div>
    </AuthShell>
  );
}
