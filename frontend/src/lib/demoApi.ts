// Tipos de error comunes a las vistas. Los datos ya vienen del backend real (`lib/api/http.ts`); el nombre del archivo se
// conserva por sus muchos importadores.

/** Fallos que las vistas saben mostrar. */
export type ApiErrorKind = 'red' | 'sin_permiso' | 'conflicto' | 'validacion' | 'limite';

export class ApiError extends Error {
  /** `status` y `code` solo llegan del backend real (`lib/api/http.ts`). */
  constructor(readonly kind: ApiErrorKind, readonly status?: number, readonly code?: string) {
    super(`ApiError: ${kind}`);
    this.name = 'ApiError';
  }
}

export function errorKindOf(error: unknown): ApiErrorKind {
  return error instanceof ApiError ? error.kind : 'red';
}

// Solo queda como parte de la clave de las consultas del donante (DonorDemoContext); ya no hay escenarios simulados.
export type DemoScenario = 'normal' | 'cargando' | 'error' | 'sin_permiso' | 'conflicto';
