import { describe, expect, it } from 'vitest';
import { elegirKit, kitBuzonLocal, kitDePruebas, kitResend } from './email-kit.js';
import { FakeEmailSender } from './fake-sender.js';

const RESEND = { apiKey: 're_test_sintetica', from: 'Save a Life <no-reply@example.test>' } as const;

describe('EmailKit (Abstract Factory)', () => {
  it('kitResend entrega un enviador y exactamente las bandejas configuradas', () => {
    const kit = kitResend({ ...RESEND, inboxAllowlist: ['a@example.test', 'b@example.test'], inboxAllowAll: false });

    expect(typeof kit.crearEnviador().send).toBe('function');
    expect(kit.destinatariosPermitidos()).toEqual(new Set(['a@example.test', 'b@example.test']));
  });

  it('kitResend con lista vacía falla cerrado: conjunto vacío, no null', () => {
    const kit = kitResend({ ...RESEND, inboxAllowlist: [], inboxAllowAll: false });

    expect(kit.destinatariosPermitidos()).toEqual(new Set());
  });

  it('kitResend con el comodín de demo no filtra bandejas', () => {
    expect(kitResend({ ...RESEND, inboxAllowlist: [], inboxAllowAll: true }).destinatariosPermitidos()).toBeNull();
  });

  it('kitBuzonLocal y kitDePruebas no restringen bandejas porque no envían correos reales', () => {
    expect(kitBuzonLocal('ignorado').destinatariosPermitidos()).toBeNull();
    expect(kitDePruebas().destinatariosPermitidos()).toBeNull();
    expect(kitDePruebas().crearEnviador()).toBeInstanceOf(FakeEmailSender);
  });

  it('elegirKit escoge el kit según el proveedor', () => {
    const base = { from: RESEND.from, resendApiKey: RESEND.apiKey, inboxAllowlist: ['a@example.test'], inboxAllowAll: false };

    expect(elegirKit({ ...base, provider: 'resend' }, 'dir').destinatariosPermitidos()).toEqual(new Set(['a@example.test']));
    expect(elegirKit({ ...base, provider: 'dev-mailbox' }, 'dir').destinatariosPermitidos()).toBeNull();
    expect(elegirKit({ ...base, provider: 'fake' }, 'dir').crearEnviador()).toBeInstanceOf(FakeEmailSender);
  });
});
