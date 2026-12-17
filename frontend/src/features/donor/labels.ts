import type { Tone } from '../../components/ui/tones.js';
import { responseLabel as canonicalResponseLabel } from '../invitation/labels.js';
import type { CorrectionRequest, DonorInvitation, InvitationResponse } from './types.js';

// Etiquetas visibles de los valores del contrato. El color siempre va con su
// texto (Penpot: «Estados expresados con texto e iconos»).
export const urgencyLabel: Record<DonorInvitation['urgency'], { label: string; tone: Tone }> = {
  Normal: { label: 'Normal', tone: 'neutral' },
  Urgente: { label: 'Urgente', tone: 'urgent' },
  Critica: { label: 'Crítica', tone: 'critical' },
};

export const responseLabel: Record<InvitationResponse, { label: string; tone: Tone }> = {
  sin_respuesta: { label: canonicalResponseLabel.sin_respuesta, tone: 'neutral' },
  confirmada: { label: canonicalResponseLabel.confirmada, tone: 'success' },
  rechazada: { label: canonicalResponseLabel.rechazada, tone: 'info' },
};

// Solo se muestra cuando la invitación ya no está vigente; «activa» no lleva insignia.
export const validityLabel: Record<Exclude<DonorInvitation['validity'], 'activa'>, { label: string; tone: Tone }> = {
  invalidada: { label: 'Anulada', tone: 'neutral' },
  vencida: { label: 'Vencida', tone: 'neutral' },
};

export const historyLabel: Record<'confirmada' | 'rechazada', string> = {
  confirmada: 'Intención de asistir confirmada',
  rechazada: 'Indicaste que no podrás asistir',
};

const fieldLabel: Record<CorrectionRequest['requestedFields'][number], string> = {
  name: 'nombre',
  email: 'correo',
  declaredBloodType: 'grupo',
  deletion: 'datos',
};

/** «Corrección de grupo», «Cambio de correo», «Eliminación de datos». */
export function requestTypeLabel(request: CorrectionRequest): string {
  if (request.type === 'eliminacion') return 'Eliminación de datos';
  if (request.requestedFields.length === 1 && request.requestedFields[0] === 'email') return 'Cambio de correo';
  return `Corrección de ${request.requestedFields.map((field) => fieldLabel[field]).join(' y ')}`;
}

export const requestStatusLabel: Record<CorrectionRequest['status'], string> = {
  pendiente: 'Pendiente',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  en_ejecucion: 'En ejecución',
  completada: 'Completada',
  fallida: 'Fallida',
};

/** Código corto visible a partir del identificador: «SOL-7F21». */
export function requestCode(requestId: string): string {
  return `SOL-${requestId.slice(0, 4).toUpperCase()}`;
}
