import { useEffect, useRef, useState } from 'react';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { LinkButton } from '../../../components/ui/LinkButton.js';
import { apiRequest } from '../../../lib/api/http.js';
import { PasswordClaimForm } from '../components/PasswordClaimForm.js';
import { AuthCard, AuthShell } from '../components/AuthShell.js';
import { DevStatusPicker } from '../components/DevStatusPicker.js';
import {
  defaultTokenStatusCopy,
  TokenStatusView,
  type TokenStatus,
  type TokenStatusCopy,
} from '../components/TokenStatusView.js';
import { useLinkPreview } from '../tokenStatus.js';
import { useFragmentToken } from '../useFragmentToken.js';

const activationCopy: TokenStatusCopy = {
  used: {
    ...defaultTokenStatusCopy.used,
    badge: 'Usado',
    detail:
      'Este enlace ya fue usado y no admite cambios. Si ya activaste tu cuenta, ingresa; si no, pide al hospital un enlace nuevo.',
  },
  expired: {
    ...defaultTokenStatusCopy.expired,
    title: 'Enlace vencido',
    detail:
      'Este enlace ya no está vigente: cada enlace vence en 24 horas y es de un solo uso. Pide al hospital un enlace nuevo para activar tu cuenta.',
  },
  invalid: {
    ...defaultTokenStatusCopy.invalid,
    detail: 'Revisa que hayas abierto el enlace completo del correo o pide uno nuevo al hospital.',
  },
};

// AUTH-03 Reclamar cuenta asistida (`/activar-cuenta#token`, contenido de
// Penpot «SaL» con estilo «+»). Abrir la vista nunca consume el token; el estado
// del enlace se comprueba al abrir (getAssistedActivationPreview) y al reclamar (claimAssistedRegistration).
export function ActivateAccountPage() {
  const { token, malformed } = useFragmentToken();
  const hasLinkAttempt = Boolean(token || malformed);
  const [status, setStatus] = useState<TokenStatus>(token ? 'valid' : 'invalid');
  const [devStatus, setDevStatus] = useState<TokenStatus | null>(null);
  useLinkPreview(token ? `/assisted-activation-actions/${encodeURIComponent(token)}` : null, setStatus);
  const [step, setStep] = useState<'preview' | 'password'>('preview');
  // Un token nuevo (otro enlace en la misma pestaña) se comprueba desde cero.
  const linkKey = `${token ?? ''}:${malformed}`;
  const [checkedKey, setCheckedKey] = useState(linkKey);
  if (checkedKey !== linkKey) {
    setCheckedKey(linkKey);
    setStatus(token ? 'valid' : 'invalid');
    setDevStatus(null);
    setStep('preview');
  }

  const showGuide = !hasLinkAttempt && devStatus === null;
  const pickerValue = hasLinkAttempt ? status : devStatus;
  const effectiveStatus = hasLinkAttempt ? status : (devStatus ?? 'invalid');

  return (
    <AuthShell
      asideTitle="Activa tu cuenta de donante"
      asideDetail="La dirección no muestra ni registra el valor del token."
      asideContent={
        <div className="flex flex-col gap-3">
          <p className="font-semibold">Antes de continuar</p>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-white/85">
            <li>Usa un enlace enviado por el hospital autorizado.</li>
            <li>No compartas este enlace con otras personas.</li>
          </ul>
        </div>
      }
      asideFooter={
        <Alert tone="info" title="Privacidad del enlace">
          El token nunca se muestra en esta vista. No ingreses credenciales reales.
        </Alert>
      }
    >
      <div className="flex w-full max-w-[790px] flex-col items-center gap-6">
        {import.meta.env.DEV && (
          <DevStatusPicker
            value={pickerValue}
            onChange={(next) => {
              if (hasLinkAttempt) setStatus(next);
              else setDevStatus(next);
              setStep('preview');
            }}
          />
        )}
        {showGuide ? (
          <ActivationGuide />
        ) : (
          <TokenStatusView
            status={effectiveStatus}
            copy={activationCopy}
            validContent={
              step === 'preview' || !token ? (
                <ValidInvitation onContinue={() => setStep('password')} />
              ) : (
                <ClaimPassword token={token} onLinkProblem={setStatus} />
              )
            }
          />
        )}
      </div>
    </AuthShell>
  );
}

function ActivationGuide() {
  return (
    <AuthCard labelledBy="activar-guia-titulo" className="max-w-[640px]">
      <Badge tone="info" className="self-start">
        Activación por correo
      </Badge>
      <div className="flex flex-col gap-2">
        <h1 id="activar-guia-titulo" className="text-3xl font-bold text-ink">
          Activa tu cuenta con el enlace del hospital
        </h1>
        <p className="text-muted">
          El enlace te lo envía por correo electrónico el hospital autorizado que inició tu registro.
        </p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-muted">
          <li>El enlace vence en 24 horas y sirve una sola vez.</li>
          <li>Si no lo tienes o ya venció, pídelo al hospital que te contactó.</li>
        </ul>
      </div>
      <div className="flex flex-wrap gap-3">
        <LinkButton to="/ingresar">Ya activé mi cuenta: Ingresar</LinkButton>
        <LinkButton to="/" variant="ghost">
          Volver a inicio
        </LinkButton>
      </div>
    </AuthCard>
  );
}

function ValidInvitation({ onContinue }: { onContinue: () => void }) {
  return (
    <AuthCard labelledBy="activar-titulo">
      <Badge tone="success" className="self-start">
        Invitación válida
      </Badge>
      <div className="flex flex-col gap-2">
        <h1 id="activar-titulo" className="text-3xl font-bold text-ink">
          Puedes reclamar la cuenta asistida
        </h1>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-muted">
          <li>Solo ahora crearás tu contraseña y completarás tu perfil.</li>
          <li>Este enlace vence en 24 h y sirve una sola vez.</li>
          <li>El token no se muestra.</li>
        </ul>
      </div>
      <div>
        <Button onClick={onContinue}>Continuar y crear contraseña</Button>
      </div>
    </AuthCard>
  );
}

function ClaimPassword({ token, onLinkProblem }: { token: string; onLinkProblem: (status: TokenStatus) => void }) {
  const [done, setDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => headingRef.current?.focus(), [done]);

  async function claim(password: string) {
    await apiRequest('POST', `/assisted-activation-actions/${encodeURIComponent(token)}/claim`, { body: { password } });
  }

  if (done) {
    return (
      <AuthCard labelledBy="activar-hecho" className="max-w-[640px]">
        <Badge tone="success" className="self-start">
          Completado
        </Badge>
        <h1 id="activar-hecho" ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-ink">
          Cuenta activada
        </h1>
        <p className="text-muted">Ingresa con tu correo y tu contraseña nueva, y completa tu perfil de donante.</p>
        <div>
          <LinkButton to="/ingresar">Ingresar</LinkButton>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard labelledBy="activar-contrasena-titulo" className="max-w-[640px]">
      <h1 id="activar-contrasena-titulo" ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-ink">
        Crea tu contraseña
      </h1>
      <PasswordClaimForm submitLabel="Activar cuenta" claim={claim} onDone={() => setDone(true)} onLinkProblem={onLinkProblem} />
    </AuthCard>
  );
}
