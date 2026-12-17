import { createHash } from 'node:crypto';
import type { CacheStore } from '../../../shared/cache/ttl-cache.js';
import type { InstitutionsService } from './institutions-service.js';
import type {
  ConfigurationView, HospitalPatch, HospitalView, Page, PageQuery, SiteInput, SitePatch, SiteView,
} from './institutions.ports.js';

export interface CachedInstitutionsOptions {
  readonly ttlMs?: number;
}

const actorKey = (token: string): string => createHash('sha256').update(token).digest('hex').slice(0, 24);
const cursorKey = (cursor: PageQuery['cursor']): string => (cursor === null ? '' : `${cursor.createdAt}:${cursor.id}`);

export function createCachedInstitutionsService(
  inner: InstitutionsService,
  cache: CacheStore,
  options: CachedInstitutionsOptions = {},
): InstitutionsService {
  const ttlMs = options.ttlMs;

  const load = async <T>(key: string, producer: () => Promise<T>): Promise<T> => {
    const cached = cache.get<T>(key);
    if (cached !== undefined) return cached;
    const value = await producer();
    cache.set(key, value, ttlMs);
    return value;
  };

  return Object.freeze({
    listHospitals: (token: string, query: PageQuery): Promise<Page<HospitalView>> =>
      load(`inst:hospitals:${actorKey(token)}:${query.limit}:${cursorKey(query.cursor)}`, () => inner.listHospitals(token, query)),

    createHospital: async (token: string, key: string, input: Readonly<{ publicName: string; legalName: string }>) => {
      const created = await inner.createHospital(token, key, input);
      cache.deleteByPrefix('inst:hospitals:');
      return created;
    },

    getHospital: (token: string, hospitalId: string): Promise<HospitalView> =>
      load(`inst:hospital:${actorKey(token)}:${hospitalId}`, () => inner.getHospital(token, hospitalId)),

    updateHospital: async (token: string, key: string, hospitalId: string, patch: HospitalPatch) => {
      const updated = await inner.updateHospital(token, key, hospitalId, patch);
      cache.deleteByPrefix('inst:hospitals:');
      cache.deleteByPrefix('inst:hospital:');
      return updated;
    },

    listHospitalSites: (token: string, hospitalId: string): Promise<readonly SiteView[]> =>
      load(`inst:sites:${actorKey(token)}:${hospitalId}`, () => inner.listHospitalSites(token, hospitalId)),

    createHospitalSite: async (token: string, key: string, hospitalId: string, input: SiteInput) => {
      const created = await inner.createHospitalSite(token, key, hospitalId, input);
      cache.deleteByPrefix('inst:sites:');
      cache.deleteByPrefix('inst:own-sites:');
      return created;
    },

    updateHospitalSite: async (token: string, key: string, siteId: string, patch: SitePatch) => {
      const updated = await inner.updateHospitalSite(token, key, siteId, patch);
      cache.deleteByPrefix('inst:sites:');
      cache.deleteByPrefix('inst:own-sites:');
      return updated;
    },

    listMemberships: (token: string, query: PageQuery) => inner.listMemberships(token, query),

    revokeMembership: (token: string, key: string, membershipId: string, reason: string) =>
      inner.revokeMembership(token, key, membershipId, reason),

    getConfiguration: (token: string): Promise<ConfigurationView> =>
      load(`inst:config:${actorKey(token)}`, () => inner.getConfiguration(token)),

    setFinalDemoAt: async (token: string, key: string, finalDemoAt: string) => {
      const updated = await inner.setFinalDemoAt(token, key, finalDemoAt);
      cache.deleteByPrefix('inst:config:');
      return updated;
    },

    listAuditEvents: (token: string, query: PageQuery) => inner.listAuditEvents(token, query),

    listTasks: (token: string) => inner.listTasks(token),

    listOwnSites: (token: string, query: Readonly<{ limit: number; afterSiteId: string | null }>) =>
      load(`inst:own-sites:${actorKey(token)}:${query.limit}:${query.afterSiteId ?? ''}`, () => inner.listOwnSites(token, query)),
  });
}
