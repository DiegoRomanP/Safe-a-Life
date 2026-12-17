import { useLocation } from 'react-router-dom';
import { PageHeader } from '../../../components/layout/PageHeader.js';
import { EmptyState } from '../../../components/states/EmptyState.js';
import { QueryView } from '../../../components/states/QueryView.js';
import { SuccessNotice } from '../../../components/states/SuccessNotice.js';
import { Alert } from '../../../components/ui/Alert.js';
import { Badge } from '../../../components/ui/Badge.js';
import { LinkButton } from '../../../components/ui/LinkButton.js';
import { formatDateTime } from '../../../lib/format.js';
import { useDemoQuery } from '../../../lib/useDemoQuery.js';
import { useDonorDemo } from '../DonorDemoContext.js';
import { responseLabel, urgencyLabel, validityLabel } from '../labels.js';
import type { DonorInvitation } from '../types.js';

// DON-03 Mis invitaciones (Penpot «+»). Datos de listOwnInvitations.
export function InvitationsPage() {
  const { scenario, listInvitations } = useDonorDemo();
  const query = useDemoQuery(listInvitations, scenario);
  // DonorLayout trae aquí al donante que acaba de completar su perfil (pantalla de enfoque).
  const onboarded = (useLocation().state as { onboarded?: boolean } | null)?.onboarded === true;

  return (
    <>
      {onboarded && (
        <SuccessNotice
          message="Perfil completo"
          detail="Hospitales autorizados podrán contactarte cuando haya una necesidad compatible cercana."
        />
      )}
      <PageHeader
        title="Mis invitaciones"
        description="Consulta solicitudes de hospitales autorizados y administra tu respuesta."
      />
      <Alert tone="info" title="Sobre la preselección">
        Tu grupo declarado se usa solo para preselección. El hospital debe verificar identidad, grupo y
        elegibilidad mediante sus procesos.
      </Alert>

      <QueryView query={query} loadingMessage="Cargando tus invitaciones…" backTo="/donante/perfil" backLabel="Ir a mi perfil">
        {(invitations) => <InvitationList invitations={invitations} />}
      </QueryView>
    </>
  );
}

function InvitationList({ invitations }: { invitations: DonorInvitation[] }) {
  const active = invitations.filter((item) => item.validity === 'activa').length;
  const answered = invitations.filter((item) => item.response !== 'sin_respuesta').length;

  return (
    <>
      {invitations.length === 0 ? (
        <NoInvitations />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <Badge tone="info">{`${active} ${active === 1 ? 'activa' : 'activas'}`}</Badge>
            <Badge tone="success">{`${answered} ${answered === 1 ? 'respondida' : 'respondidas'}`}</Badge>
          </div>
          <section aria-label="Invitaciones" className="rounded-xl border border-line bg-surface px-6 py-2">
            <ul className="divide-y divide-line">
              {invitations.map((item) => {
                const urgency = urgencyLabel[item.urgency];
                const response = responseLabel[item.response];
                return (
                  <li
                    key={item.invitationId}
                    className="grid gap-4 py-5 md:grid-cols-[minmax(0,1.6fr)_auto_auto_minmax(0,1.4fr)] md:items-start"
                  >
                    <div>
                      <h2 className="text-lg font-semibold text-ink">{item.hospitalName}</h2>
                      <p className="text-sm text-muted">{item.publicSiteName}</p>
                      <p className="break-words text-sm text-muted">{item.publicAddress}</p>
                    </div>
                    <Badge tone={urgency.tone} className="self-start">
                      {`${urgency.label} · informativa`}
                    </Badge>
                    <div className="flex flex-wrap gap-2 self-start">
                      {item.validity !== 'activa' && <Badge tone={validityLabel[item.validity].tone}>{validityLabel[item.validity].label}</Badge>}
                      <Badge tone={response.tone}>{response.label}</Badge>
                    </div>
                    <div className="flex flex-col gap-4 md:items-end">
                      <p className="text-sm text-ink">
                        <span className="text-muted">Plazo: </span>
                        {formatDateTime(item.expiresAt)}
                      </p>
                      <LinkButton to={`/donante/invitaciones/${item.invitationId}`} variant="secondary">
                        Ver invitación<span className="sr-only"> de {item.hospitalName}</span>
                      </LinkButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

// El área del donante solo se abre con el perfil completo (DonorLayout), así que aquí no hace falta ofrecer completarlo.
function NoInvitations() {
  return <EmptyState title="Aún no tienes invitaciones" message="Cuando un hospital te envíe una invitación, aparecerá aquí." />;
}
