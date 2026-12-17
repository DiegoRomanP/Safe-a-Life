import type { RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type RecuperacionData = Readonly<{ link: string }>;

export function recuperacion({ link }: RecuperacionData): RenderedEmail {
  return unCorreo('Restablece tu contraseña')
    .parrafo('Recibimos una solicitud para restablecer tu contraseña. Abre el enlace para elegir una nueva.')
    .parrafo('Si no fuiste tú, ignora este mensaje.')
    .enlace(link)
    .build();
}
