import { useState } from 'react';
import { Alert } from '../../../components/ui/Alert.js';
import { AuthShell } from '../components/AuthShell.js';
import { DevStatusPicker } from '../components/DevStatusPicker.js';
import { TokenConfirmCard } from '../components/TokenConfirmCard.js';
import {
  defaultTokenStatusCopy,
  TokenStatusView,
  type TokenStatus,
  type TokenStatusCopy,
} from '../components/TokenStatusView.js';
import { apiRequest } from '../../../lib/api/http.js';
import { tokenStatusFor, useLinkPreview } from '../tokenStatus.js';
import { useFragmentToken } from '../useFragmentToken.js';

// El enlace vencido se renueva desde la cuenta, no con el hospital.
const changeCopy: TokenStatusCopy = {
  ...defaultTokenStatusCopy,
  used: {
    ...defaultTokenStatusCopy.used,
    title: 'El cambio de correo ya fue confirmado',
    badge: 'Correo actualizado',
    tone: 'success',
    detail: 'El cambio de correo ya se confirmó. Ingresa con tu nuevo correo.',
  },
  expired: {
    ...defaultTokenStatusCopy.expired,
    title: 'Enlace de cambio de correo no disponible',
    detail: 'Este enlace ya no permite continuar. Si ya confirmaste el cambio, ingresa con el nuevo correo; si no, ingresa a tu cuenta y solicita un nuevo cambio.',
  },
};

// Confirmar cambio de correo (`/cambiar-correo#token`), enlace que llega al
// correo nuevo. El botón ejecuta verifyEmailChange; el estado del enlace se
// comprueba al abrir con getEmailChangePreview y, de nuevo, al confirmar.
export function ConfirmEmailChangePage() {
  const { token } = useFragmentToken();
  const [status, setStatus] = useState<TokenStatus>(token ? 'valid' : 'invalid');
  // Un token nuevo (otro enlace en la misma pestaña) se comprueba desde cero.
  const [checkedToken, setCheckedToken] = useState(token);
  if (checkedToken !== token) {
    setCheckedToken(token);
    setStatus(token ? 'valid' : 'invalid');
  }
  useLinkPreview(token ? `/donor-email-change-actions/${encodeURIComponent(token)}` : null, setStatus);

  async function confirm(): Promise<boolean> {
    if (!token) return false;
    try {
      await apiRequest('POST', `/donor-email-change-actions/${encodeURIComponent(token)}`);
      return true;
    } catch (error) {
      const next = tokenStatusFor(error);
      if (next) setStatus(next);
      return false;
    }
  }

  return (
    <AuthShell
      asideTitle="Cambiar correo"
      asideDetail="El nuevo correo reemplaza al anterior solo después de confirmarlo."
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
          copy={changeCopy}
          validContent={
            <TokenConfirmCard
              idPrefix="cambiar-correo"
              title="Confirma tu nuevo correo"
              description="Al confirmar, usarás este correo para ingresar y recibir avisos."
              actionLabel="Confirmar nuevo correo"
              doneTitle="Correo actualizado"
              doneDetail="El cambio quedó confirmado. Ingresa con tu nuevo correo."
              doneLink={{ to: '/ingresar', label: 'Ingresar' }}
              onConfirm={confirm}
            />
          }
        />
      </div>
    </AuthShell>
  );
}
