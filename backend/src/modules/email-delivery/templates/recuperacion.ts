import { compose, type RenderedEmail } from './common.js';

export const RECOVERY_INTENTS = ['recovery', 'password_setup'] as const;
export type RecoveryIntent = (typeof RECOVERY_INTENTS)[number];

export type RecuperacionData = Readonly<{ link: string; intent?: RecoveryIntent }>;

export function recuperacion({ link, intent = 'recovery' }: RecuperacionData): RenderedEmail {
  switch (intent) {
    case 'password_setup':
      return compose('Crea tu contraseña para activar tu cuenta', [
        'Tu correo quedó verificado. Abre el enlace para crear tu contraseña y continuar con la activación de tu cuenta.',
        'Después podrás ingresar y completar tu perfil de donante.',
      ], link);
    case 'recovery':
      return compose('Restablece tu contraseña', [
        'Recibimos una solicitud para restablecer tu contraseña. Abre el enlace para elegir una nueva.',
        'Si no fuiste tú, ignora este mensaje.',
      ], link);
    default:
      throw new RangeError('Intención de recuperación no válida.');
  }
}
