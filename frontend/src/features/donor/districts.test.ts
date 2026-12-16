import { describe, expect, it } from 'vitest';
import { nearestDistrict } from './districts.js';

describe('nearestDistrict', () => {
  it('nombra el distrito de referencia más cercano', () => {
    expect(nearestDistrict(-12.119, -77.037)).toBe('Miraflores');
    expect(nearestDistrict(-12.046, -77.043)).toBe('Cercado de Lima');
    expect(nearestDistrict(-11.95, -77.06)).toBe('Comas');
    expect(nearestDistrict(-12.21, -76.94)).toBe('Villa El Salvador');
  });
});
