import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SealedPayloadError, sealPayload, type OutboxKeyring } from '../../../shared/crypto/outbox-cipher.js';
import { openEmailPayload, renderEmail, sealEmailPayload } from './email-payload.js';

const KEYRING: OutboxKeyring = { currentKid: 'k1', keys: new Map([['k1', randomBytes(32)]]) };
const ID = '60000000-0000-4000-8000-000000000001';
const TOKEN = 'tok_canario_abcdefghijklmnop0123456789';

describe('payload cifrado del correo', () => {
  it('ida y vuelta con el id del outbox como AAD', () => {
    const sealed = sealEmailPayload(KEYRING, ID, { recipient: 'd@example.test', token: TOKEN, hospitalName: 'Hospital Demo' });

    expect(openEmailPayload(KEYRING, ID, sealed)).toEqual({ recipient: 'd@example.test', token: TOKEN, hospitalName: 'Hospital Demo' });
    expect(sealed).not.toContain(TOKEN);
    expect(sealed).not.toContain('d@example.test');
  });

  it('no abre en otro outbox y rechaza formas inválidas con un error genérico', () => {
    const sealed = sealEmailPayload(KEYRING, ID, { token: TOKEN });

    expect(() => openEmailPayload(KEYRING, '60000000-0000-4000-8000-000000000002', sealed)).toThrow(SealedPayloadError);
    for (const bad of [{ token: 1 }, { token: TOKEN, extra: 'x' }, { token: TOKEN, recipient: 'no-es-correo' }, { recipient: 'd@example.test' }, [], 'texto']) {
      const forged = sealEmailPayload(KEYRING, ID, bad as never);
      expect(() => openEmailPayload(KEYRING, ID, forged)).toThrow(SealedPayloadError);
    }
  });

  it('renderEmail exige los datos de cada tipo y arma el enlace del tipo correcto', () => {
    const base = { token: TOKEN };

    expect(renderEmail('verificacion_email', base, 'https://app.example.test').text).toContain(`https://app.example.test/verificar-correo#${TOKEN}`);
    expect(renderEmail('cambio_email', base, 'https://app.example.test').text).toContain('/cambiar-correo#');
    expect(renderEmail('alta_asistida', { ...base, hospitalName: 'H' }, 'https://app.example.test').text).toContain('/activar-cuenta#');
    expect(renderEmail('invitacion_admin', { ...base, hospitalName: 'H' }, 'https://app.example.test').text).toContain('/invitacion-administrador#');
    expect(renderEmail('invitacion', { ...base, rejectToken: `${TOKEN}rechazo`, hospitalName: 'H', sitePublicName: 'S', publicAddress: 'Av. Demo 123', deadline: 'mañana' }, 'https://app.example.test').text).toContain('/invitaciones#');
    expect(() => renderEmail('invitacion', base, 'https://app.example.test')).toThrow(SealedPayloadError);
    expect(() => renderEmail('alta_asistida', base, 'https://app.example.test')).toThrow(SealedPayloadError);
  });

  describe('invitación al donante (dos tokens)', () => {
    const invitation = { token: TOKEN, rejectToken: `${TOKEN}rechazo` };
    const context = { display: { hospitalName: 'Hospital Demo', sitePublicName: 'Sede Central', publicAddress: 'Av. Central 100' }, notAfter: '2026-10-14T12:00:00.000Z' };

    it('arma dos enlaces y toma hospital, sede, dirección pública y plazo en hora de Lima desde el contexto del reclamo', () => {
      const email = renderEmail('invitacion', invitation, 'https://app.example.test', context);

      expect(email.text).toContain(`Sí, quiero asistir: https://app.example.test/invitaciones#${TOKEN}`);
      expect(email.text).toContain(`No podré asistir: https://app.example.test/invitaciones#${TOKEN}rechazo`);
      expect(email.html).toContain(`href="https://app.example.test/invitaciones#${TOKEN}"`);
      expect(email.html).toContain('>Sí, quiero asistir</a>');
      expect(email.html).toContain(`href="https://app.example.test/invitaciones#${TOKEN}rechazo"`);
      expect(email.html).toContain('>No podré asistir</a>');
      expect(email.text).toContain('Hospital Demo');
      expect(email.text).toContain('Sede Central');
      expect(email.text).toContain('Av. Central 100');
      expect(email.html).toContain('Av. Central 100');
      expect(email.text).toContain('14 oct 2026, 07:00 · Lima, UTC−5');
    });

    it.each([
      ['2026-09-24T23:00:00.000Z', '24 sep 2026, 18:00 · Lima, UTC−5'],
      ['2026-12-18T00:16:00.000Z', '17 dic 2026, 19:16 · Lima, UTC−5'],
      ['2026-10-14T05:00:00.000Z', '14 oct 2026, 00:00 · Lima, UTC−5'],
      ['2026-04-05T14:05:00.000Z', '5 abr 2026, 09:05 · Lima, UTC−5'],
    ])('formatea el plazo %s en hora de Lima idéntica al frontend (%s)', (notAfter, expected) => {
      const email = renderEmail('invitacion', invitation, 'https://app.example.test', { ...context, notAfter });

      expect(email.text).toContain(expected);
      expect(email.html).toContain(expected);
    });

    it('rechaza notAfter inválido cuando no hay deadline explícito', () => {
      expect(() => renderEmail('invitacion', invitation, 'https://app.example.test', { ...context, notAfter: 'fecha-invalida' })).toThrow(RangeError);
    });

    it('respeta deadline explícito en el payload por encima de notAfter del contexto', () => {
      const email = renderEmail(
        'invitacion',
        { ...invitation, deadline: '20 dic 2026, 10:00 · Lima, UTC−5' },
        'https://app.example.test',
        context,
      );

      expect(email.text).toContain('20 dic 2026, 10:00 · Lima, UTC−5');
      expect(email.text).not.toContain('14 oct 2026');
    });

    it('exige el segundo token y el contexto, y lo prohíbe en los demás tipos', () => {
      expect(() => renderEmail('invitacion', { token: TOKEN }, 'https://app.example.test', context)).toThrow(SealedPayloadError);
      expect(() => renderEmail('invitacion', invitation, 'https://app.example.test')).toThrow(SealedPayloadError);
      expect(() => renderEmail('recuperacion', invitation, 'https://app.example.test')).toThrow(SealedPayloadError);
    });

    it('el payload sellado admite rejectToken y publicAddress, y rechaza claves desconocidas o publicAddress vacío', () => {
      const sealed = sealEmailPayload(KEYRING, ID, invitation);
      expect(openEmailPayload(KEYRING, ID, sealed)).toEqual(invitation);
      const withAddress = { ...invitation, publicAddress: 'Av. Demo 456' };
      expect(openEmailPayload(KEYRING, ID, sealEmailPayload(KEYRING, ID, withAddress))).toEqual(withAddress);
      expect(() => openEmailPayload(KEYRING, ID, sealPayload(KEYRING, JSON.stringify({ ...invitation, publicAddress: '' }), ID))).toThrow(SealedPayloadError);
      expect(() => openEmailPayload(KEYRING, ID, sealPayload(KEYRING, JSON.stringify({ ...invitation, publicAddress: '   ' }), ID))).toThrow(SealedPayloadError);
      expect(() => openEmailPayload(KEYRING, ID, sealPayload(KEYRING, JSON.stringify({ ...invitation, publicAddress: 123 }), ID))).toThrow(SealedPayloadError);
      expect(() => renderEmail('invitacion', { ...invitation, hospitalName: 'H', sitePublicName: 'S', deadline: 'mañana' }, 'https://app.example.test')).toThrow(SealedPayloadError);
      expect(() => renderEmail('invitacion', invitation, 'https://app.example.test', { ...context, display: { hospitalName: 'H', sitePublicName: 'S', publicAddress: '' } })).toThrow(SealedPayloadError);
      expect(() => openEmailPayload(KEYRING, ID, sealPayload(KEYRING, JSON.stringify({ token: TOKEN, otro: 'x' }), ID))).toThrow(SealedPayloadError);
    });
  });

  describe('recuperación e intención en payload sellado', () => {
    it.each(['recovery', 'password_setup'] as const)('ida y vuelta con intent %s', (intent) => {
      const payload = { recipient: 'd@example.test', token: TOKEN, intent };
      const sealed = sealEmailPayload(KEYRING, ID, payload);

      expect(openEmailPayload(KEYRING, ID, sealed)).toEqual(payload);
    });

    it('un payload legado de recuperación sin intent abre y usa recovery por defecto al renderizar', () => {
      const legacySealed = sealPayload(KEYRING, JSON.stringify({ recipient: 'd@example.test', token: TOKEN }), ID);
      const opened = openEmailPayload(KEYRING, ID, legacySealed);
      const email = renderEmail('recuperacion', opened, 'https://app.example.test');

      expect(opened).toEqual({ recipient: 'd@example.test', token: TOKEN });
      expect(email.subject).toBe('Restablece tu contraseña');
      expect(email.text).toContain(`https://app.example.test/restablecer-contrasena#${TOKEN}`);
      expect(email.text).toContain('Si no fuiste tú, ignora este mensaje.');
    });

    it('renderEmail aplica la variante password_setup cuando el payload la indica', () => {
      const email = renderEmail('recuperacion', { recipient: 'd@example.test', token: TOKEN, intent: 'password_setup' }, 'https://app.example.test');

      expect(email.subject).toBe('Crea tu contraseña para activar tu cuenta');
      expect(email.text).toContain('Tu correo quedó verificado.');
      expect(email.text).toContain(`https://app.example.test/restablecer-contrasena#${TOKEN}`);
      expect(email.text.replace(/https:\/\/\S+/g, '')).not.toMatch(/restablec|si no fuiste t[uú]|ignora/i);
    });

    it('renderEmail aplica la variante recovery cuando el payload la indica explícitamente', () => {
      const email = renderEmail('recuperacion', { recipient: 'd@example.test', token: TOKEN, intent: 'recovery' }, 'https://app.example.test');

      expect(email.subject).toBe('Restablece tu contraseña');
      expect(email.text).toContain('Si no fuiste tú, ignora este mensaje.');
    });

    it.each(['otro', '', 123, null, true])('rechaza valores inválidos de intent (%s) con SealedPayloadError', (badIntent) => {
      const forged = sealPayload(KEYRING, JSON.stringify({ recipient: 'd@example.test', token: TOKEN, intent: badIntent }), ID);

      expect(() => openEmailPayload(KEYRING, ID, forged)).toThrow(SealedPayloadError);
      expect(() => renderEmail('recuperacion', { token: TOKEN, intent: badIntent as never }, 'https://app.example.test')).toThrow(SealedPayloadError);
    });

    it('rechaza intent en otros tipos de correo', () => {
      expect(() => renderEmail('verificacion_email', { token: TOKEN, intent: 'recovery' }, 'https://app.example.test')).toThrow(SealedPayloadError);
      expect(() => renderEmail('cambio_email', { token: TOKEN, intent: 'password_setup' }, 'https://app.example.test')).toThrow(SealedPayloadError);
    });
  });
});
