import { INTENT_NOTICE, type RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type InvitacionData = Readonly<{ hospitalName: string; sitePublicName: string; deadline: string; link: string; rejectLink: string }>;

/** Convocatoria general con un enlace por acción (confirmar y rechazar): sin grupo sanguíneo, ubicación, distancia ni datos de paciente. */
export function invitacion({ hospitalName, sitePublicName, deadline, link, rejectLink }: InvitacionData): RenderedEmail {
  return unCorreo('Convocatoria de donación de sangre')
    .parrafo(`${hospitalName} necesita donantes de sangre y te invita a participar en ${sitePublicName}.`)
    .parrafo(`La convocatoria está abierta hasta ${deadline}.`)
    .parrafo(INTENT_NOTICE)
    .parrafo('El hospital verificará tu identidad y tu elegibilidad antes de cualquier donación.')
    .parrafo('Si tienes la intención de asistir, abre este enlace para confirmarlo:')
    .enlace(link)
    .enlaceExtra('Si no podrás asistir, abre este otro enlace para indicarlo:', rejectLink)
    .build();
}
