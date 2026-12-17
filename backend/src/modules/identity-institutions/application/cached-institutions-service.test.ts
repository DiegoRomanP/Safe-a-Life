import { describe, expect, it, vi } from 'vitest';
import { createMemoryTtlCache } from '../../../shared/cache/ttl-cache.js';
import { createCachedInstitutionsService } from './cached-institutions-service.js';
import type { InstitutionsService } from './institutions-service.js';

function stubService(): InstitutionsService {
  return {
    listHospitals: vi.fn(async (_token, query) => ({
      items: [{ hospitalId: query.cursor?.id ?? 'h1', publicName: 'H1', legalName: 'H1 SAC', isAuthorized: true, createdAt: '2026-01-01T00:00:00Z' }],
      next: null,
    })),
    createHospital: vi.fn(async () => ({ hospitalId: 'h2', publicName: 'H2', legalName: 'H2 SAC', isAuthorized: false, createdAt: '2026-01-02T00:00:00Z' })),
    getHospital: vi.fn(async () => ({ hospitalId: 'h1', publicName: 'H1', legalName: 'H1 SAC', isAuthorized: true, createdAt: '2026-01-01T00:00:00Z' })),
    updateHospital: vi.fn(async () => ({ hospitalId: 'h1', publicName: 'H1-up', legalName: 'H1 SAC', isAuthorized: true, createdAt: '2026-01-01T00:00:00Z' })),
    listHospitalSites: vi.fn(async () => []),
    createHospitalSite: vi.fn(async () => ({ siteId: 's1', hospitalId: 'h1', publicName: 'S1', publicAddress: 'Av 1', coordinates: { latitude: -12, longitude: -77 }, publicInstructions: null, isActive: true, isApproved: true })),
    updateHospitalSite: vi.fn(async () => ({ siteId: 's1', hospitalId: 'h1', publicName: 'S1', publicAddress: 'Av 1', coordinates: { latitude: -12, longitude: -77 }, publicInstructions: null, isActive: true, isApproved: true })),
    listMemberships: vi.fn(async () => ({ items: [], next: null })),
    revokeMembership: vi.fn(async () => ({ membershipId: 'm1', hospitalId: 'h1', role: 'admin_hospitalario' as const, status: 'revocada' as const, emailHint: 'a***@example.test' })),
    getConfiguration: vi.fn(async () => ({ finalDemoAt: null, isImmutable: false })),
    setFinalDemoAt: vi.fn(async () => ({ finalDemoAt: '2026-12-31T23:59:59Z', isImmutable: false })),
    listAuditEvents: vi.fn(async () => ({ items: [], next: null })),
    listTasks: vi.fn(async () => []),
    listOwnSites: vi.fn(async (token) => ({ items: [{ siteId: token, publicName: `Sede-${token}` }], next: null })),
  };
}

describe('createCachedInstitutionsService', () => {
  it('reutiliza lecturas institucionales, distingue cursores e invalida al mutar', async () => {
    const inner = stubService();
    const cache = createMemoryTtlCache({ maxEntries: 32, defaultTtlMs: 30_000 });
    const cached = createCachedInstitutionsService(inner, cache);

    await cached.listHospitals('tok-super', { limit: 20, cursor: null });
    await cached.listHospitals('tok-super', { limit: 20, cursor: null });
    expect(inner.listHospitals).toHaveBeenCalledTimes(1);

    const p2 = await cached.listHospitals('tok-super', { limit: 20, cursor: { createdAt: '2026-01-01T00:00:00Z', id: 'h-cursor' } });
    expect(p2.items[0]?.hospitalId).toBe('h-cursor');
    expect(inner.listHospitals).toHaveBeenCalledTimes(2);

    await cached.createHospital('tok-super', 'idem-1', { publicName: 'H2', legalName: 'H2 SAC' });
    await cached.listHospitals('tok-super', { limit: 20, cursor: null });
    expect(inner.listHospitals).toHaveBeenCalledTimes(3);

    await cached.getConfiguration('tok-super');
    await cached.getConfiguration('tok-super');
    expect(inner.getConfiguration).toHaveBeenCalledTimes(1);
    await cached.setFinalDemoAt('tok-super', 'idem-2', '2026-12-31T23:59:59Z');
    await cached.getConfiguration('tok-super');
    expect(inner.getConfiguration).toHaveBeenCalledTimes(2);
  });

  it('aisla las claves por actor en listOwnSites y no cachea auditoria ni membresias', async () => {
    const inner = stubService();
    const cache = createMemoryTtlCache({ maxEntries: 32, defaultTtlMs: 30_000 });
    const cached = createCachedInstitutionsService(inner, cache);

    const a = await cached.listOwnSites('tok-admin-1', { limit: 20, afterSiteId: null });
    const b = await cached.listOwnSites('tok-admin-2', { limit: 20, afterSiteId: null });
    expect(a.items[0]?.siteId).toBe('tok-admin-1');
    expect(b.items[0]?.siteId).toBe('tok-admin-2');
    expect(inner.listOwnSites).toHaveBeenCalledTimes(2);

    await cached.listMemberships('tok-super', { limit: 20, cursor: null });
    await cached.listMemberships('tok-super', { limit: 20, cursor: null });
    expect(inner.listMemberships).toHaveBeenCalledTimes(2);

    await cached.listAuditEvents('tok-super', { limit: 20, cursor: null });
    await cached.listAuditEvents('tok-super', { limit: 20, cursor: null });
    expect(inner.listAuditEvents).toHaveBeenCalledTimes(2);
  });
});
