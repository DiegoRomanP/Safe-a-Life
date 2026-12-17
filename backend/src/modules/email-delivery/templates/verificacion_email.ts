import type { RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type VerificacionEmailData = Readonly<{ link: string }>;

export function verificacionEmail({ link }: VerificacionEmailData): RenderedEmail {
  return unCorreo('Verifica tu correo')
    .parrafo('Recibimos una solicitud para registrarte como donante. Abre el enlace para verificar tu correo.')
    .parrafo('Si no fuiste tú, ignora este mensaje.')
    .enlace(link)
    .build();
}
