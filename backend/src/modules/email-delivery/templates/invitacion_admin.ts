import type { RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type InvitacionAdminData = Readonly<{ hospitalName: string; link: string }>;

export function invitacionAdmin({ hospitalName, link }: InvitacionAdminData): RenderedEmail {
  return unCorreo('Invitación como administrador hospitalario')
    .parrafo(`Te invitaron a administrar las necesidades de sangre de ${hospitalName}. Abre el enlace para aceptar y crear tu contraseña.`)
    .parrafo('Si no esperabas este mensaje, ignóralo.')
    .enlace(link)
    .build();
}
