import { setTimeout as delay } from 'node:timers/promises';
import { createInstitutionsService } from '../src/modules/identity-institutions/application/institutions-service.js';
import { createCachedInstitutionsService } from '../src/modules/identity-institutions/application/cached-institutions-service.js';
import type { InstitutionsRepository } from '../src/modules/identity-institutions/application/institutions.ports.js';
import { createMemoryTtlCache } from '../src/shared/cache/ttl-cache.js';

interface ScenarioMetrics {
  readonly label: string;
  readonly operations: number;
  readonly totalMs: number;
  readonly avgMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly reqPerSec: number;
  readonly backendCalls: number;
}

const percentile = (values: readonly number[], p: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
};

function createSimulatedRepository(rpcLatencyMs: number): { repo: InstitutionsRepository; calls: () => number; resetCalls: () => void } {
  let callCount = 0;
  const hospital = {
    hospitalId: '10000000-0000-4000-8000-000000000001',
    publicName: 'Hospital Nacional Demo',
    legalName: 'Hospital Nacional Demo S.A.',
    isAuthorized: true,
    createdAt: '2026-10-01T00:00:00.000Z',
  };
  const site = {
    siteId: '20000000-0000-4000-8000-000000000001',
    hospitalId: hospital.hospitalId,
    publicName: 'Sede Central Lima',
    publicAddress: 'Av. Salaverry 100, Lima',
    coordinates: { latitude: -12.065, longitude: -77.043 },
    publicInstructions: null,
    isActive: true,
    isApproved: true,
  };
  const wait = async () => {
    callCount += 1;
    await delay(rpcLatencyMs);
  };
  const repo: InstitutionsRepository = {
    listHospitals: async () => { await wait(); return { items: [hospital], next: null }; },
    createHospital: async () => { await wait(); return hospital; },
    getHospital: async () => { await wait(); return hospital; },
    updateHospital: async () => { await wait(); return hospital; },
    listHospitalSites: async () => { await wait(); return [site]; },
    createHospitalSite: async () => { await wait(); return site; },
    updateHospitalSite: async () => { await wait(); return site; },
    listMemberships: async () => { await wait(); return { items: [], next: null }; },
    revokeMembership: async () => { await wait(); return { membershipId: 'm1', hospitalId: hospital.hospitalId, role: 'admin_hospitalario', status: 'revocada', emailHint: 'a***@example.test' }; },
    getConfiguration: async () => { await wait(); return { finalDemoAt: null, isImmutable: false }; },
    setFinalDemoAt: async () => { await wait(); return { finalDemoAt: '2026-12-31T23:59:59.000Z', isImmutable: false }; },
    listAuditEvents: async () => { await wait(); return { items: [], next: null }; },
    listTasks: async () => { await wait(); return []; },
    listOwnSites: async () => { await wait(); return { items: [{ siteId: site.siteId, publicName: site.publicName }], next: null }; },
  };
  return { repo, calls: () => callCount, resetCalls: () => { callCount = 0; } };
}

async function measureWorkload(
  label: string,
  service: ReturnType<typeof createInstitutionsService>,
  operations: number,
  calls: () => number,
  resetCalls: () => void,
): Promise<ScenarioMetrics> {
  resetCalls();
  const token = 'bench-token-superadmin-demo';
  const hospitalId = '10000000-0000-4000-8000-000000000001';
  const latencies: number[] = [];
  const startedTotal = performance.now();

  for (let i = 0; i < operations; i += 1) {
    const t0 = performance.now();
    if (i % 50 === 49) {
      await service.updateHospital(token, `idem-${i}`, hospitalId, { publicName: `Hospital Demo ${i}` });
    } else if (i % 3 === 0) {
      await service.listHospitals(token, { limit: 20, cursor: null });
    } else if (i % 3 === 1) {
      await service.listHospitalSites(token, hospitalId);
    } else {
      await service.getConfiguration(token);
    }
    latencies.push(performance.now() - t0);
  }

  const totalMs = performance.now() - startedTotal;
  const avgMs = latencies.reduce((acc, v) => acc + v, 0) / latencies.length;
  return {
    label,
    operations,
    totalMs: Number(totalMs.toFixed(2)),
    avgMs: Number(avgMs.toFixed(4)),
    p50Ms: Number(percentile(latencies, 50).toFixed(4)),
    p95Ms: Number(percentile(latencies, 95).toFixed(4)),
    p99Ms: Number(percentile(latencies, 99).toFixed(4)),
    reqPerSec: Number(((operations / totalMs) * 1_000).toFixed(2)),
    backendCalls: calls(),
  };
}

const RPC_LATENCY_MS = 18;
const OPERATIONS = 300;

const sim = createSimulatedRepository(RPC_LATENCY_MS);
const uncached = createInstitutionsService(sim.repo);
const cache = createMemoryTtlCache({ maxEntries: 256, defaultTtlMs: 30_000 });
const cached = createCachedInstitutionsService(uncached, cache, { ttlMs: 30_000 });

const baseline = await measureWorkload('sin_cache', uncached, OPERATIONS, sim.calls, sim.resetCalls);
const withCache = await measureWorkload('con_cache', cached, OPERATIONS, sim.calls, sim.resetCalls);
const stats = cache.stats();

const report = {
  config: { rpcLatencyMs: RPC_LATENCY_MS, operations: OPERATIONS, writeRatio: '2% (invalidation every 50 ops)' },
  baseline,
  withCache,
  cacheStats: stats,
  speedupX: Number((baseline.totalMs / withCache.totalMs).toFixed(2)),
  rpcReductionPct: Number((((baseline.backendCalls - withCache.backendCalls) / baseline.backendCalls) * 100).toFixed(2)),
};

console.table([baseline, withCache]);
console.log(JSON.stringify(report, null, 2));
