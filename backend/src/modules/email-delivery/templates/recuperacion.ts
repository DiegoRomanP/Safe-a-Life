import type { RenderedEmail } from './common.js';
import { unCorreo } from './email-builder.js';

export const RECOVERY_INTENTS = ['recovery', 'password_setup'] as const;
export type RecoveryIntent = (typeof RECOVERY_INTENTS)[number];

export type RecuperacionData = Readonly<{ link: string; intent?: RecoveryIntent }>;

export function recuperacion({ link, intent = 'recovery' }: RecuperacionData): RenderedEmail {
  switch (intent) {
    case 'password_setup':
      return unCorreo('Crea tu contraseña para activar tu cuenta')
        .parrafo('Tu correo quedó verificado. Abre el enlace para crear tu contraseña y continuar con la activación de tu cuenta.')
        .parrafo('Después podrás ingresar y completar tu perfil de donante.')
        .enlace(link)
        .build();
    case 'recovery':
      return unCorreo('Restablece tu contraseña')
        .parrafo('Recibimos una solicitud para restablecer tu contraseña. Abre el enlace para elegir una nueva.')
        .parrafo('Si no fuiste tú, ignora este mensaje.')
        .enlace(link)
        .build();
    default:
      throw new RangeError('Intención de recuperación no válida.');
  }
}
