import { ApiError } from '../demoApi.js';
import { queryCache } from '../cache/query-cache.js';
import { apiRequest } from './http.js';

export type ActorRole = 'donante' | 'admin_hospitalario' | 'superadmin';

export type LoginSession = Readonly<{
  role: ActorRole;
  aal: 1 | 2;
  mfaRequired: boolean;
  mfaChallengeId?: string;
  // Identidad para la cabecera (actor del contrato). Solo vive en memoria, como el resto de la sesión.
  displayName?: string;
  hospitalName?: string;
}>;

type Credentials = Readonly<{ email: string; password: string }>;
type LoginResult = Readonly<{ session: LoginSession; csrfToken: string }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function parseSession(value: unknown): LoginSession {
  if (!isRecord(value) || !hasOnlyKeys(value, ['data']) || !isRecord(value.data)) throw new Error();
  const data = value.data;
  if (!hasOnlyKeys(data, ['actor', 'aal', 'mfaRequired', 'mfaChallengeId', 'expiresAt']) || !isRecord(data.actor)) throw new Error();
  const actor = data.actor;
  const role = actor.role;
  const roles: ActorRole[] = ['donante', 'admin_hospitalario', 'superadmin'];
  if (!hasOnlyKeys(actor, ['role', 'displayName', 'hospitalName']) || !roles.includes(role as ActorRole)) throw new Error();
  if (typeof actor.displayName !== 'string' || actor.displayName.length > 120) throw new Error();
  if (actor.hospitalName !== undefined && (typeof actor.hospitalName !== 'string' || actor.hospitalName.length > 160)) throw new Error();
  if ((data.aal !== 1 && data.aal !== 2) || typeof data.mfaRequired !== 'boolean') throw new Error();
  if (data.mfaChallengeId !== undefined && (typeof data.mfaChallengeId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(data.mfaChallengeId))) throw new Error();
  if (data.expiresAt !== undefined && (typeof data.expiresAt !== 'string' || !Number.isFinite(Date.parse(data.expiresAt)))) throw new Error();
  return {
    role: role as ActorRole,
    aal: data.aal,
    mfaRequired: data.mfaRequired,
    ...(typeof data.mfaChallengeId === 'string' ? { mfaChallengeId: data.mfaChallengeId } : {}),
    ...(actor.displayName ? { displayName: actor.displayName } : {}),
    ...(typeof actor.hospitalName === 'string' && actor.hospitalName ? { hospitalName: actor.hospitalName } : {}),
  };
}

function parseCsrfToken(value: unknown): string {
  if (!isRecord(value) || !hasOnlyKeys(value, ['data']) || !isRecord(value.data)) throw new Error();
  const { data } = value;
  if (!hasOnlyKeys(data, ['token']) || typeof data.token !== 'string' || data.token.length < 32 || data.token.length > 512) throw new Error();
  return data.token;
}

export async function loginAndBootstrap(credentials: Credentials): Promise<LoginResult> {
  const session = parseSession(await apiRequest('POST', '/auth/sessions', { body: credentials }));
  const csrfToken = parseCsrfToken(await apiRequest('GET', '/auth/csrf-token'));
  return { session, csrfToken };
}

/** Restaura la sesión de las cookies tras una recarga; sin sesión (401) devuelve null. */
export async function fetchCurrentSession(): Promise<LoginResult | null> {
  let session: LoginSession;
  try {
    session = parseSession(await apiRequest('GET', '/auth/session'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
  return { session, csrfToken: parseCsrfToken(await apiRequest('GET', '/auth/csrf-token')) };
}

export async function deleteCurrentSession(csrfToken: string): Promise<void> {
  queryCache.clear();
  await apiRequest('DELETE', '/auth/sessions/current', { csrfToken });
}

export type MfaEnrollment = Readonly<{ factorId: string; otpauthUri: string; challengeId: string }>;

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function parseEnrollment(value: unknown): MfaEnrollment {
  if (!isRecord(value) || !hasOnlyKeys(value, ['data']) || !isRecord(value.data)) throw new Error();
  const { data } = value;
  if (!hasOnlyKeys(data, ['factorId', 'otpauthUri', 'challengeId'])) throw new Error();
  const { factorId, otpauthUri, challengeId } = data;
  if (typeof factorId !== 'string' || !UUID.test(factorId) || typeof challengeId !== 'string' || !UUID.test(challengeId)) throw new Error();
  if (typeof otpauthUri !== 'string' || otpauthUri.length > 512 || !otpauthUri.startsWith('otpauth://')) throw new Error();
  return { factorId, otpauthUri, challengeId };
}

/** Alta del factor TOTP (solo admin/superadmin sin factor verificado). El URI contiene el secreto: no se guarda ni se registra. */
export async function enrollMfa(csrfToken: string): Promise<MfaEnrollment> {
  return parseEnrollment(await apiRequest('POST', '/auth/mfa-enrollments', { csrfToken }));
}

/** Token CSRF de la sesión actual (ligado al session_id; se pide de nuevo si las cookies rotan). */
export async function fetchCsrfToken(): Promise<string> {
  return parseCsrfToken(await apiRequest('GET', '/auth/csrf-token'));
}

/** Completa el reto TOTP y eleva la sesión a aal 2. Las cookies rotan: quien llama pide un CSRF nuevo con `fetchCsrfToken`. */
export async function verifyMfa(csrfToken: string, challengeId: string, code: string): Promise<LoginSession> {
  return parseSession(await apiRequest('POST', '/auth/mfa-verifications', { body: { challengeId, code }, csrfToken }));
}

/** Respuesta siempre 202, exista o no la cuenta: no se interpreta nada del resultado. */
export async function requestPasswordRecovery(email: string): Promise<void> {
  await apiRequest('POST', '/auth/password-recovery-requests', { body: { email } });
}

export type AdminInvitationPreview = Readonly<{ hospitalName: string; expiresAt: string }>;

/** Vista previa del enlace de invitación (GET): no consume el token. */
export async function fetchAdminInvitationPreview(token: string): Promise<AdminInvitationPreview> {
  const body = await apiRequest('GET', `/hospital-admin-invitation-actions/${encodeURIComponent(token)}`);
  if (!isRecord(body) || !hasOnlyKeys(body, ['data']) || !isRecord(body.data)) throw new Error();
  const { data } = body;
  if (!hasOnlyKeys(data, ['hospitalName', 'role', 'expiresAt']) || data.role !== 'admin_hospitalario') throw new Error();
  if (typeof data.hospitalName !== 'string' || data.hospitalName.length > 160) throw new Error();
  if (typeof data.expiresAt !== 'string' || !Number.isFinite(Date.parse(data.expiresAt))) throw new Error();
  return { hospitalName: data.hospitalName, expiresAt: data.expiresAt };
}

/** Reclama la invitación: crea la cuenta (aal 1, MFA pendiente) y abre sesión en las cookies. El CSRF se pide aparte. */
export async function claimAdminInvitation(token: string, password: string): Promise<LoginSession> {
  return parseSession(await apiRequest('POST', `/hospital-admin-invitation-actions/${encodeURIComponent(token)}/claim`, { body: { password } }));
}

/** Step-up por acción sensible: un TOTP nuevo sobre el factor verificado. Devuelve hasta cuándo vale (ISO). */
export async function verifyStepUp(csrfToken: string, code: string): Promise<string> {
  const body = await apiRequest('POST', '/auth/step-up-verifications', { body: { code }, csrfToken });
  if (!isRecord(body) || !hasOnlyKeys(body, ['data']) || !isRecord(body.data) || !hasOnlyKeys(body.data, ['verifiedUntil'])) throw new Error();
  const until = body.data.verifiedUntil;
  if (typeof until !== 'string' || !Number.isFinite(Date.parse(until))) throw new Error();
  return until;
}
