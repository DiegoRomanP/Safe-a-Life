import { PageHeader } from '../../../components/layout/PageHeader.js';
import { EmptyState } from '../../../components/states/EmptyState.js';
import { LinkButton } from '../../../components/ui/LinkButton.js';
import { NeedsTable } from '../components/NeedsTable.js';
import { PANEL_REFRESH_MS, usePolling } from '../../../lib/usePolling.js';
import { useHospital } from '../HospitalContext.js';
import { isLiveNeed } from '../labels.js';

// Lista completa de necesidades del hospital (listOwnHospitalNeeds), destino
// de «Necesidades» en la navegación. Usa la tabla de HOS-01. Como el Resumen, se
// revalida sola mientras alguna necesidad puede recibir respuestas (H5.2).
export function NeedsPage() {
  const { needs, refreshNeeds } = useHospital();
  usePolling(() => void refreshNeeds(), PANEL_REFRESH_MS, needs.some((need) => isLiveNeed(need.status)));

  return (
    <>
      <PageHeader
        title="Necesidades"
        description="Todas las necesidades de tu hospital, con su meta de intenciones y vencimiento."
        actions={<LinkButton to="/hospital/necesidades/nueva">Crear necesidad</LinkButton>}
      />
      {needs.length === 0 ? (
        <EmptyState title="Aún no tienes necesidades" message="Todavía no hay necesidades" detail="Crea una necesidad para empezar." />
      ) : (
        <NeedsTable needs={needs} caption="Necesidades del hospital" />
      )}
    </>
  );
}
