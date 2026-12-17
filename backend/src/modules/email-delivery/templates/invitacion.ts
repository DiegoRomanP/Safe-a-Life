import { compose, INTENT_NOTICE, type RenderedEmail } from './common.js';

export type InvitacionData = Readonly<{
  hospitalName: string; sitePublicName: string; publicAddress: string; deadline: string; link: string; rejectLink: string;
}>;

/** Convocatoria general con un enlace por acción (confirmar y rechazar): sin grupo sanguíneo, ubicación, distancia ni datos de paciente. */
export function invitacion({ hospitalName, sitePublicName, publicAddress, deadline, link, rejectLink }: InvitacionData): RenderedEmail {
  return compose(
    'Convocatoria de donación de sangre',
    [
      `${hospitalName} necesita donantes de sangre y te invita a participar en ${sitePublicName}.`,
      `Sede: ${sitePublicName} — ${publicAddress}`,
      `La convocatoria está abierta hasta ${deadline}.`,
      INTENT_NOTICE,
      'Una invitación no garantiza que puedas donar: en la sede, el personal de salud verificará tu identidad, tu grupo y evaluará tu aptitud antes de cualquier donación.',
      'Elige una opción para responder:',
    ],
    { url: link, label: 'Sí, quiero asistir', button: true },
    [{ url: rejectLink, label: 'No podré asistir', button: true }],
  );
}
