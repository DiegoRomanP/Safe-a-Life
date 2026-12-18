import { useState } from 'react';
import { PageHeader } from '../../../components/layout/PageHeader.js';
import { EmptyState } from '../../../components/states/EmptyState.js';
import { Badge } from '../../../components/ui/Badge.js';
import { Button } from '../../../components/ui/Button.js';
import { LinkButton } from '../../../components/ui/LinkButton.js';
import { StatCard, accentWhenPending } from '../../../components/ui/StatCard.js';
import { formatDateTime } from '../../../lib/format.js';
import { requestCode, taskKindLabel } from '../labels.js';
import { ActionError } from '../components/ActionError.js';
import { ResultNotice, type Notice } from '../components/ResultNotice.js';
import { useStepUpGate } from '../components/StepUpPanel.js';
import { useSuperadmin } from '../SuperadminContext.js';
import type { SuperadminTask } from '../types.js';

// SA-01 Tareas administrativas (Penpot «+»). Datos de listSuperadminTasks: tipo,
// fecha y código opaco del recurso; nunca datos del padrón de donantes.
export function TasksPage() {
  const { tasks, requests, retryDelivery } = useSuperadmin();
  const { requireStepUp, stepUpPanel } = useStepUpGate();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  // listSuperadminTasks no emite `correction_request`: las solicitudes pendientes salen de la lista de solicitudes,
  // con el requestId como taskId.
  const pendingRequests: SuperadminTask[] = requests
    .filter((request) => request.status === 'pendiente')
    .map((request) => ({ taskId: request.requestId, kind: 'correction_request', createdAt: request.createdAt, resourceCode: requestCode(request.requestId) }));
  const items = [...tasks.filter((task) => task.kind !== 'correction_request'), ...pendingRequests];
  const count = (kind: SuperadminTask['kind']) => items.filter((task) => task.kind === kind).length;
  const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Destino de «Revisar» según el tipo. Las políticas de reconocimiento son
  // borrador en el contrato y todavía no tienen vista ni indicador.
  function targetOf(task: SuperadminTask): string | null {
    if (task.kind === 'correction_request') return `/superadmin/solicitudes/${task.taskId}`;
    if (task.kind === 'hospital_review') return '/superadmin/sedes?estado=revision';
    return null;
  }

  function retry(task: SuperadminTask) {
    requireStepUp(`reintentar la entrega ${task.resourceCode ?? ''}`.trim(), async () => {
      setNotice(null);
      setRetrying(task.taskId);
      const accepted = await retryDelivery(task.taskId);
      setRetrying(null);
      if (!accepted) return;
      setNotice({ message: 'Reintento aceptado', detail: 'El servidor procesará la entrega de nuevo si la invitación sigue vigente.' });
    });
  }

  return (
    <>
      {stepUpPanel}
      <ActionError />
      <ResultNotice notice={notice} />
      <PageHeader title="Tareas administrativas" description="Resuelve acciones pendientes sin navegar el padrón de donantes." />
      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard value={count('correction_request')} label="Solicitudes pendientes" accent={accentWhenPending(count('correction_request'), 'warning')} />
        <StatCard value={count('hospital_review')} label="Sedes por revisar" accent="petrol" />
        <StatCard value={count('delivery_failure')} label="Fallos de entrega" accent={accentWhenPending(count('delivery_failure'), 'danger')} />
      </section>
      <section aria-labelledby="prioridad-titulo" className="flex flex-col gap-4">
        <h2 id="prioridad-titulo" className="text-xl font-semibold text-ink">
          Prioridad de revisión
        </h2>
        {sorted.length === 0 ? (
          <EmptyState title="Aún no hay tareas pendientes" message="Cuando aparezca una, la verás aquí." />
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface px-6">
            {sorted.map((task) => {
              const target = targetOf(task);
              return (
                <li key={task.taskId} className="flex flex-wrap items-center justify-between gap-4 py-5">
                  <div className="flex flex-col gap-1">
                    <h3 className="text-lg font-semibold text-ink">{taskKindLabel[task.kind]}</h3>
                    <p className="text-sm text-muted">{task.resourceCode ?? 'Sin código'}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <Badge tone="warning">Pendiente</Badge>
                    <p className="text-sm text-ink">{formatDateTime(task.createdAt)}</p>
                    {task.kind === 'delivery_failure' && (
                      <Button variant="secondary" aria-disabled={retrying !== null} aria-busy={retrying === task.taskId} onClick={() => { if (retrying === null) retry(task); }}>
                        Reintentar entrega<span className="sr-only"> {task.resourceCode}</span>
                      </Button>
                    )}
                    {target && (
                      <LinkButton to={target} variant="secondary">
                        Revisar<span className="sr-only"> {task.resourceCode}</span>
                      </LinkButton>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
