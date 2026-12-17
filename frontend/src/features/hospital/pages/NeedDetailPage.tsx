import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { InlineConfirm, useInlineConfirm } from '../../../components/actions/InlineConfirm.js';
import { SuccessNotice } from '../../../components/states/SuccessNotice.js';
import { LinkButton } from '../../../components/ui/LinkButton.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { bloodTypeLabel, formatDateTime } from '../../../lib/format.js';
import { PANEL_REFRESH_MS, usePolling } from '../../../lib/usePolling.js';
import { ActionError } from '../components/ActionError.js';
import { CoverageSection } from '../components/CoverageSection.js';
import type { BatchRequestResult } from '../types.js';
import { useHospital } from '../HospitalContext.js';
import { isLiveNeed, needCode, needStatusLabel, urgencyLabel } from '../labels.js';

const backLink = (
  <Link to="/hospital/necesidades" className="self-start rounded font-semibold text-petrol underline underline-offset-4">
    Volver a necesidades
  </Link>
);

const createdMessage = {
  activa: 'Necesidad publicada',
  borrador: 'Borrador guardado',
} as const;

function plural(n: number, singular: string, pluralForm: string): string {
  return n === 1 ? singular : pluralForm;
}

// Qué pasó con el primer lote al publicar: nunca se promete un envío que el servidor no hizo.
function invitationDetail(invitation: BatchRequestResult | null | undefined): string {
  if (invitation === undefined) return '';
  if (invitation === null) return ' No se pudo solicitar el lote de invitaciones: pídelo desde «Lotes de invitación».';
  if (invitation.createdInvitationCount === 0) return ' No había donantes compatibles disponibles: no se envió ningún correo.';
  const invitations = plural(invitation.createdInvitationCount, 'invitación creada', 'invitaciones creadas');
  const emails = plural(invitation.queuedEmailCount, 'correo', 'correos');
  return ` ${invitation.createdInvitationCount} ${invitations} y ${invitation.queuedEmailCount} ${emails} en cola de envío.`;
}

// HOS-03 Detalle de necesidad (Penpot «+»). Datos de getOwnHospitalNeed y de
// la proyección de listOwnNeedResponses: de las respuestas solo se muestran
// las confirmadas, con nombre, código, grupo declarado y hora. «Publicar e
// invitar» activa el borrador y pide el primer lote en la misma acción (ADR-008);
// cancelar usa transitionOwnHospitalNeed y pide confirmación. Mientras puede recibir respuestas, el avance «N de M» se
// revalida solo cada PANEL_REFRESH_MS (H5.2). El mapa de cobertura no entra en esa vuelta: tiene su propio tope por hora.
export function NeedDetailPage() {
  const { needId = '' } = useParams();
  const { needs, sites, transitionNeed, publishNeed, refreshNeeds } = useHospital();
  const location = useLocation();
  const navigate = useNavigate();
  // `extra`: lo que ocurrió con el lote de invitaciones (solo al publicar).
  const [notice, setNotice] = useState<{ message: string; extra: string } | undefined>(() => {
    const state = location.state as { created?: keyof typeof createdMessage; invitation?: BatchRequestResult | null } | null;
    return state?.created ? { message: createdMessage[state.created], extra: state.created === 'activa' ? invitationDetail(state.invitation) : '' } : undefined;
  });
  const noticeRef = useRef<HTMLDivElement>(null);
  const need = needs.find((item) => item.needId === needId);
  usePolling(() => void refreshNeeds(), PANEL_REFRESH_MS, need !== undefined && isLiveNeed(need.status));

  const {
    open: publishingOpen,
    pending: publishingPending,
    confirmRef: publishConfirmRef,
    cancelRef: publishCancelRef,
    start: startPublish,
    dismiss: dismissPublish,
    reset: resetPublish,
    confirm: confirmPublish,
  } = useInlineConfirm({
    onConfirm: async () => {
      if (!need) return false;
      const outcome = await publishNeed(need.needId);
      if (!outcome) return false;
      setNotice({ message: createdMessage.activa, extra: invitationDetail(outcome.invitation) });
      return true;
    },
  });

  const {
    open: cancellingOpen,
    pending: cancellingPending,
    confirmRef: cancelConfirmRef,
    cancelRef: cancelTriggerRef,
    start: startCancel,
    dismiss: dismissCancel,
    reset: resetCancel,
    confirm: confirmCancel,
  } = useInlineConfirm({
    onConfirm: async () => {
      if (!need) return false;
      if (!(await transitionNeed(need.needId, 'cancelada'))) return false;
      setNotice({ message: 'Necesidad cancelada', extra: '' });
      return true;
    },
  });

  useEffect(() => {
    if (!notice) return;
    noticeRef.current?.focus();
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }, [notice, location.state, location.pathname, navigate]);

  if (!need) {
    return (
      <>
        {backLink}
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-8">
          <h1 className="text-3xl font-bold text-ink">No pudimos abrir esta necesidad</h1>
          <p className="text-muted">Puede que no exista o que no pertenezca a tu hospital.</p>
        </section>
      </>
    );
  }

  const code = needCode(need.needId);
  const site = sites.find((item) => item.siteId === need.siteId)?.publicName ?? 'Sede';
  const status = needStatusLabel[need.status];
  const urgency = urgencyLabel[need.urgency];
  const progress = Math.min(100, Math.round((need.confirmedIntentCount / need.targetConfirmations) * 100));
  const canCancel = need.status === 'activa' || need.status === 'borrador' || need.status === 'vencida';
  const canPublish = need.status === 'borrador';
  const busy = cancellingPending || publishingPending;

  return (
    <>
      {backLink}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold text-ink">{`Necesidad ${code}`}</h1>
          <p className="text-muted">
            {`Glóbulos rojos · grupo requerido ${bloodTypeLabel(need.requiredBloodType)} · ${site} · vence ${formatDateTime(need.expiresAt)}`}
          </p>
          <div className="flex flex-wrap gap-3">
            <Badge tone={status.tone}>{status.label}</Badge>
            <Badge tone={urgency.tone}>{`${urgency.label} · informativa`}</Badge>
          </div>
        </div>
        {(canCancel || canPublish) && (
          <div className="flex flex-wrap gap-3">
            {canCancel && !cancellingOpen && (
              <Button
                ref={cancelTriggerRef}
                variant="danger"
                aria-disabled={busy}
                onClick={() => {
                  if (busy) return;
                  resetPublish();
                  startCancel();
                }}
              >
                Cancelar necesidad
              </Button>
            )}
            {canPublish && !publishingOpen && (
              <Button
                ref={publishCancelRef}
                aria-disabled={busy}
                onClick={() => {
                  if (busy) return;
                  resetCancel();
                  startPublish();
                }}
              >
                Publicar e invitar
              </Button>
            )}
          </div>
        )}
      </div>

      {canCancel && cancellingOpen && (
        <InlineConfirm
          title={`¿Cancelar ${code}?`}
          description="La necesidad pasará a «Cancelada». Esta acción no se puede deshacer."
          confirmLabel="Sí, cancelar necesidad"
          pending={cancellingPending}
          confirmRef={cancelConfirmRef}
          onConfirm={confirmCancel}
          onCancel={dismissCancel}
        />
      )}

      {canPublish && publishingOpen && (
        <InlineConfirm
          title={`¿Publicar ${code} e invitar donantes?`}
          description="La necesidad pasará a «Activa» y se enviarán correos del primer lote a los candidatos preseleccionados compatibles disponibles."
          confirmLabel="Sí, publicar e invitar"
          confirmVariant="primary"
          pending={publishingPending}
          confirmRef={publishConfirmRef}
          onConfirm={confirmPublish}
          onCancel={dismissPublish}
        />
      )}

      <ActionError />
      <div aria-live="polite" className="live-slot">
        {notice && (
          <div ref={noticeRef} tabIndex={-1} className="rounded-xl focus-visible:outline-focus">
            <SuccessNotice announce={false} message={notice.message} detail={`Estado actual: ${status.label}.${notice.extra}`} />
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section aria-labelledby="progreso-titulo" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-6">
          <h2 id="progreso-titulo" className="sr-only">
            Progreso de la meta
          </h2>
          <p className="text-3xl font-bold text-ink">{`${need.confirmedIntentCount} de ${need.targetConfirmations}`}</p>
          <p className="text-muted">confirmaciones de intención vigentes</p>
          <div
            role="progressbar"
            aria-label="Meta de intenciones"
            aria-valuemin={0}
            aria-valuemax={need.targetConfirmations}
            aria-valuenow={need.confirmedIntentCount}
            aria-valuetext={`${need.confirmedIntentCount} de ${need.targetConfirmations} intenciones`}
            className="h-3 overflow-hidden rounded-full bg-neutral-soft"
          >
            <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-sm text-muted">La meta no representa unidades ni suficiencia clínica.</p>
        </section>
        <section aria-labelledby="datos-titulo" className="rounded-xl border border-line bg-surface p-6">
          <h2 id="datos-titulo" className="sr-only">
            Datos de la necesidad
          </h2>
          <dl className="grid grid-cols-2 gap-6">
            <div>
              <dt className="text-sm font-semibold text-muted">Radio</dt>
              <dd className="font-semibold text-ink">{`${need.radiusKm} km`}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-muted">Meta</dt>
              <dd className="font-semibold text-ink">{`${need.targetConfirmations} intenciones`}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-muted">Componente</dt>
              <dd className="font-semibold text-ink">Glóbulos rojos (RBC)</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-muted">Sede</dt>
              <dd className="font-semibold text-ink">{site}</dd>
            </div>
          </dl>
        </section>
      </div>

      {(need.status === 'borrador' || need.status === 'activa') && <CoverageSection needId={need.needId} version={need.status} />}

      <section aria-labelledby="confirmaciones-titulo" className="flex flex-col gap-3">
        <h2 id="confirmaciones-titulo" className="text-xl font-semibold text-ink">
          Invitaciones y respuestas
        </h2>
        <div className="flex flex-wrap gap-3">
          <LinkButton to={`/hospital/necesidades/${encodeURIComponent(need.needId)}/lotes`} variant="secondary">
            Lotes de invitación
          </LinkButton>
          <LinkButton to={`/hospital/necesidades/${encodeURIComponent(need.needId)}/respuestas`} variant="secondary">
            Ver respuestas
          </LinkButton>
        </div>
      </section>

      <Alert tone="warning" title="Verificación profesional externa">
        El hospital verifica identidad, grupo y elegibilidad con sus procedimientos antes de cualquier donación. El grupo que aparece es el declarado por la persona y una intención de asistir no confirma aptitud.
      </Alert>
    </>
  );
}
