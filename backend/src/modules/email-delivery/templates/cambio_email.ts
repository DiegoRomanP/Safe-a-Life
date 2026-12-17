import type { RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type CambioEmailData = Readonly<{ link: string }>;

export function cambioEmail({ link }: CambioEmailData): RenderedEmail {
  return unCorreo('Confirma el cambio de tu correo')
    .parrafo('Pediste cambiar el correo de tu cuenta. Abre el enlace para confirmarlo.')
    .parrafo('Si no fuiste tú, ignora este mensaje; tu correo actual no cambiará.')
    .enlace(link)
    .build();
}
