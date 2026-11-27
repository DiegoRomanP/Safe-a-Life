import { fileURLToPath } from 'node:url';
import type { WorkerConfig } from './config/env.js';
import { createOutboxProcessor } from './modules/email-delivery/application/process-outbox.js';
import { createWorkerLoop } from './modules/email-delivery/application/worker-loop.js';
import { createDevMailboxSender } from './modules/email-delivery/infrastructure/dev-mailbox-sender.js';
import { FakeEmailSender } from './modules/email-delivery/infrastructure/fake-sender.js';
import { createOutboxRpcGateway } from './modules/email-delivery/infrastructure/outbox-rpc-gateway.js';
import { createResendSender } from './modules/email-delivery/infrastructure/resend-sender.js';
import { createPurgeJob } from './modules/privacy-requests/application/purge-job.js';
import { createPrivacyPurgeRpcGateway } from './modules/privacy-requests/infrastructure/privacy-requests-rpc-gateway.js';
import { deriveHmacKey, hmacSha256Hex } from './shared/crypto/hmac.js';
import { createTechnicalInvoker } from './shared/persistence/technical-rpc.js';
import { createTechnicalSession } from './shared/auth/technical-session.js';
import { createSupabaseSessionGateway } from './shared/auth/supabase-session.js';
import { createRpcInvoker } from './shared/persistence/rpc-invoker.js';
import { createSupabaseFactory } from './shared/persistence/supabase-client.js';
import type { Logger } from './shared/observability/logger.js';
import type { EmailSender } from './modules/email-delivery/application/email-sender.js';

/** Las purgas no son urgentes: cada 10 minutos basta (la ventana más corta es de 15 min). */
const PURGE_EVERY_MS = 10 * 60_000;

/**
 * Con Resend la allowlist falla cerrada (vacía = Set vacío, no sale nada); solo el comodín explícito `*` (modo demo,
 * decisión 2026-11-27) la quita. Con el remitente falso y el buzón local no hay envío real que restringir (RF-EML-04).
 */
export function resolveInboxAllowlist(email: Pick<WorkerConfig['email'], 'provider' | 'inboxAllowlist' | 'inboxAllowAll'>): ReadonlySet<string> | null {
  return email.provider === 'resend' && !email.inboxAllowAll ? new Set(email.inboxAllowlist) : null;
}

export interface WorkerOverrides {
  /** Solo pruebas: sustituye al remitente (por ejemplo un `FakeEmailSender` programable). */
  readonly sender?: EmailSender;
  readonly random?: () => number;
}

/**
 * Raíz de composición del worker: proceso separado de la API, con la identidad técnica `worker` (V13). Solo llama a
 * las RPC `worker_*`; no usa `service_role` ni el SDK fuera de los adaptadores.
 */
export function buildWorker(config: WorkerConfig, logger: Logger, overrides: WorkerOverrides = {}) {
  const supabase = createSupabaseFactory(config);
  const sessions = createSupabaseSessionGateway(config);
  const technicalSession = createTechnicalSession({
    signIn: () => sessions.signIn(config.worker.email, config.worker.password),
    refresh: (refreshToken) => sessions.refresh(refreshToken),
  });
  const rpc = createRpcInvoker(supabase);
  const gateway = createOutboxRpcGateway(rpc, () => technicalSession.accessToken(), () => technicalSession.invalidate());
  // Purgas (F7): el ledger de eliminaciones usa su propia clave derivada. Las cuentas de Auth vencidas las borra una RPC
  // con el JWT del worker (ADR-003 b2, decisión 2026-10-22): sin `service_role` ni `eraser`.
  const ledgerKey = deriveHmacKey(config.secrets.emailHmac, 'deletion-ledger');
  const purge = createPurgeJob({
    repository: createPrivacyPurgeRpcGateway(createTechnicalInvoker(rpc, () => technicalSession.accessToken(), () => technicalSession.invalidate())),
    ledgerHmac: (userId) => hmacSha256Hex(ledgerKey, userId),
  });

  const sender = overrides.sender ?? (config.email.provider === 'resend'
    ? createResendSender({ apiKey: config.email.resendApiKey as string, from: config.email.from })
    : config.email.provider === 'dev-mailbox'
      ? createDevMailboxSender(fileURLToPath(new URL('../.dev-mailbox/', import.meta.url)))
      : new FakeEmailSender());
  const inboxAllowlist = resolveInboxAllowlist(config.email);

  const processor = createOutboxProcessor({
    gateway, sender, keyring: config.secrets.outboxKeyring, appPublicUrl: config.appPublicUrl, inboxAllowlist,
    ...(overrides.random ? { random: overrides.random } : {}),
  });
  const loop = createWorkerLoop({
    processor, gateway, pollMs: config.worker.pollMs,
    maintenance: { run: () => purge.runOnce(), everyMs: PURGE_EVERY_MS },
    log: (event, code, durationMs) => logger.log(event === 'worker.error' ? 'error' : 'info', { event, code, durationMs }),
  });
  return Object.freeze({ processor, loop, gateway, sender, purge });
}
