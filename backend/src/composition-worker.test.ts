import { describe, expect, it } from 'vitest';
import { resolveInboxAllowlist } from './composition-worker.js';

describe('allowlist efectiva del worker (RF-EML-04)', () => {
  it('con resend y la lista vacía bloquea todo: Set vacío, nunca null', () => {
    const allowlist = resolveInboxAllowlist({ provider: 'resend', inboxAllowlist: [], inboxAllowAll: false });
    expect(allowlist).toEqual(new Set());
  });

  it('con resend y una lista restringe a esas bandejas', () => {
    expect(resolveInboxAllowlist({ provider: 'resend', inboxAllowlist: ['a@example.test'], inboxAllowAll: false })).toEqual(new Set(['a@example.test']));
  });

  it('con resend y el comodín `*` no filtra (null)', () => {
    expect(resolveInboxAllowlist({ provider: 'resend', inboxAllowlist: [], inboxAllowAll: true })).toBeNull();
  });

  it('sin envío real (fake, dev-mailbox) no filtra', () => {
    expect(resolveInboxAllowlist({ provider: 'fake', inboxAllowlist: [], inboxAllowAll: false })).toBeNull();
    expect(resolveInboxAllowlist({ provider: 'dev-mailbox', inboxAllowlist: [], inboxAllowAll: false })).toBeNull();
  });
});
