import { ApiError, type ApiErrorKind } from '../demoApi.js';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type RequestOptions = Readonly<{ body?: unknown; csrfToken?: string; headers?: Readonly<Record<string, string>> }>;

export function idempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return [...globalThis.crypto.getRandomValues(new Uint8Array(16))]
    .map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Un reintento idéntico tras un fallo sin respuesta definitiva (red caída o 5xx) reutiliza la misma clave: si la primera
// llegó, el servidor repite su resultado en vez de duplicar el efecto. Cualquier respuesta definitiva la descarta.
const unresolvedKeys = new Map<string, string>();
const UNRESOLVED_LIMIT = 50;

function kindFor(status: number): ApiErrorKind {
  if (status === 403 || status === 404) return 'sin_permiso';
  if (status === 409) return 'conflicto';
  if (status === 400 || status === 422) return 'validacion';
  if (status === 429) return 'limite';
  return 'red';
}

function errorCode(body: unknown): string | undefined {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * Llamada al backend real por el proxy same-origin (ADR-004): cookies HttpOnly, sin referrer, Idempotency-Key en cada
 * mutación y CSRF cuando hay sesión. Los GET usan `no-cache`: el navegador revalida con el ETag y solo guarda lo que el
 * servidor permite (catálogos `private, no-cache`; todo lo demás llega `no-store`, ADR-010). Las mutaciones, `no-store`. Todo fallo es un `ApiError` con el estado y el código del contrato.
 */
export async function apiRequest(method: Method, path: string, options: RequestOptions = {}): Promise<unknown> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const signature = `${method} ${path} ${options.body === undefined ? '' : JSON.stringify(options.body)}`;
  if (method !== 'GET') headers['Idempotency-Key'] = unresolvedKeys.get(signature) ?? idempotencyKey();
  const keep = () => {
    if (method === 'GET') return;
    if (unresolvedKeys.size >= UNRESOLVED_LIMIT) unresolvedKeys.delete(unresolvedKeys.keys().next().value as string);
    unresolvedKeys.set(signature, headers['Idempotency-Key'] as string);
  };
  if (options.csrfToken) headers['X-CSRF-Token'] = options.csrfToken;
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      cache: method === 'GET' ? 'no-cache' : 'no-store',
      referrerPolicy: 'no-referrer',
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    keep();
    throw new ApiError('red');
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.status >= 500) keep();
  else unresolvedKeys.delete(signature);
  if (!response.ok) throw new ApiError(kindFor(response.status), response.status, errorCode(body));
  return body;
}
