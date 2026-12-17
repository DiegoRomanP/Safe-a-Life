import type { EmailProvider } from '../../../config/env.js';
import type { EmailSender } from '../application/email-sender.js';
import { createDevMailboxSender } from './dev-mailbox-sender.js';
import { FakeEmailSender } from './fake-sender.js';
import { createResendSender } from './resend-sender.js';

/**
 * Abstract Factory: cada proveedor de correo entrega su familia completa y coherente, el enviador y la lista de
 * bandejas permitidas. Así las dos piezas no se pueden mezclar: un proveedor nuevo obliga a definir las dos.
 */
export interface EmailKit {
  crearEnviador(): EmailSender;
  /** Bandejas permitidas, o null si el proveedor no envía correos reales o el modo demo (`*`) quita el filtro. */
  destinatariosPermitidos(): ReadonlySet<string> | null;
}

/**
 * Fábrica concreta 1: envío real con Resend. La lista falla cerrada (vacía = no sale nada); solo el comodín
 * explícito `*` (modo demo, decisión 2026-11-27) la quita (RF-EML-04).
 */
export function kitResend(options: Readonly<{ apiKey: string; from: string; inboxAllowlist: readonly string[]; inboxAllowAll: boolean }>): EmailKit {
  return {
    crearEnviador: () => createResendSender({ apiKey: options.apiKey, from: options.from }),
    destinatariosPermitidos: () => (options.inboxAllowAll ? null : new Set(options.inboxAllowlist)),
  };
}

/** Fábrica concreta 2: buzón local de desarrollo. No hay envío real que restringir. */
export function kitBuzonLocal(dir: string): EmailKit {
  return {
    crearEnviador: () => createDevMailboxSender(dir),
    destinatariosPermitidos: () => null,
  };
}

/** Fábrica concreta 3: pruebas. No hay envío real que restringir. */
export function kitDePruebas(): EmailKit {
  return {
    crearEnviador: () => new FakeEmailSender(),
    destinatariosPermitidos: () => null,
  };
}

export type EmailKitConfig = Readonly<{
  provider: EmailProvider;
  from?: string;
  resendApiKey?: string | undefined;
  inboxAllowlist: readonly string[];
  inboxAllowAll: boolean;
}>;

/** Elige el kit según `EMAIL_PROVIDER`, en un solo lugar. Las piezas se crean recién al pedirlas. */
export function elegirKit(email: EmailKitConfig, devMailboxDir: string): EmailKit {
  switch (email.provider) {
    case 'resend':
      return kitResend({ apiKey: email.resendApiKey as string, from: email.from ?? '', inboxAllowlist: email.inboxAllowlist, inboxAllowAll: email.inboxAllowAll });
    case 'dev-mailbox':
      return kitBuzonLocal(devMailboxDir);
    case 'fake':
      return kitDePruebas();
  }
}
