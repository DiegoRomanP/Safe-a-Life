import { AppLayout, initialsOf } from '../../components/layout/AppLayout.js';
import { getAuthSession } from '../auth/session/session.js';
import { HospitalProvider } from './HospitalContext.js';

// Área del hospital: navegación de Penpot sobre los datos del backend real.
export function HospitalLayout() {
  const session = getAuthSession();
  return (
    <HospitalProvider>
      <AppLayout
        navLabel="Cuenta del hospital"
        navItems={[
          { to: '/hospital', label: 'Resumen', end: true },
          { to: '/hospital/necesidades', label: 'Necesidades' },
          { to: '/hospital/altas', label: 'Altas asistidas' },
        ]}
        accountTitle={session?.hospitalName ?? 'Cuenta del hospital'}
        accountRole={session?.displayName ?? 'Hospital'}
        initials={initialsOf(session?.displayName, 'HA')}
      />
    </HospitalProvider>
  );
}
