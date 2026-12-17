import { INTENT_NOTICE, type RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type InvitacionData = Readonly<{
  hospitalName: string; sitePublicName: string; publicAddress: string; deadline: string; link: string; rejectLink: string;
}>;

/** Convocatoria general con un enlace por acción (confirmar y rechazar): sin grupo sanguíneo, ubicación, distancia ni datos de paciente. */
export function invitacion({ hospitalName, sitePublicName, publicAddress, deadline, link, rejectLink }: InvitacionData): RenderedEmail {
  return unCorreo('Convocatoria de donación de sangre')
    .parrafo(`${hospitalName} necesita donantes de sangre y te invita a participar en ${sitePublicName}.`)
    .parrafo(`Sede: ${sitePublicName} — ${publicAddress}`)
    .parrafo(`La convocatoria está abierta hasta ${deadline}.`)
    .parrafo(INTENT_NOTICE)
    .parrafo('Una invitación no garantiza que puedas donar: en la sede, el personal de salud verificará tu identidad, tu grupo y evaluará tu aptitud antes de cualquier donación.')
    .parrafo('Elige una opción para responder:')
    .enlace({ url: link, label: 'Sí, quiero asistir', button: true })
    .enlaceExtra({ url: rejectLink, label: 'No podré asistir', button: true })
    .build();
}
