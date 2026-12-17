import type { RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export type AltaAsistidaData = Readonly<{ hospitalName: string; link: string }>;

export function altaAsistida({ hospitalName, link }: AltaAsistidaData): RenderedEmail {
  return unCorreo('Activa tu cuenta de donante')
    .parrafo(`${hospitalName} te preparó un registro como donante. Abre el enlace para activar tu cuenta y elegir tu contraseña.`)
    .parrafo('Si no esperabas este mensaje, ignóralo.')
    .enlace(link)
    .build();
}
