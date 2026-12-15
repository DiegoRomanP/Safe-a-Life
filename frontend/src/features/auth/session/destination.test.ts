import { describe, expect, it } from 'vitest';
import { destinationFor } from './destination.js';

describe('destinationFor', () => {
  // H-22: la tarea principal del donante son sus invitaciones.
  it('el donante entra a sus invitaciones', () => {
    expect(destinationFor({ role: 'donante', aal: 1 })).toBe('/donante/invitaciones');
  });

  it('hospital y superadmin con aal 1 completan MFA antes de su área', () => {
    expect(destinationFor({ role: 'admin_hospitalario', aal: 1 })).toBe('/verificar-identidad');
    expect(destinationFor({ role: 'superadmin', aal: 2 })).toBe('/superadmin');
  });
});
