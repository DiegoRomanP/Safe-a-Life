import { useEffect } from 'react';
import { apiRequest } from '../../lib/api/http.js';
import { ApiError } from '../../lib/demoApi.js';
import type { TokenStatus } from './components/TokenStatusView.js';

/** Estado del enlace según la respuesta del backend; `null` si el fallo no dice nada del enlace (red, 429, 5xx). */
export function tokenStatusFor(error: unknown): TokenStatus | null {
  const status = error instanceof ApiError ? error.status : undefined;
  // 410: usado, vencido o invalidado (el backend no los distingue).
  if (status === 410) return 'expired';
  if (status === 400 || status === 404 || status === 409) return 'invalid';
  return null;
}

/**
 * GET de vista previa del enlace (no lo consume): si el backend ya lo da por usado, vencido o inexistente, la vista lo
 * muestra al abrirla en vez de esperar al envío. Un fallo que no dice nada del enlace deja la vista como está.
 */
export function useLinkPreview(path: string | null, onLinkProblem: (status: TokenStatus) => void): void {
  useEffect(() => {
    if (!path) return;
    let live = true;
    apiRequest('GET', path).catch((error: unknown) => {
      const next = tokenStatusFor(error);
      if (live && next) onLinkProblem(next);
    });
    return () => { live = false; };
  }, [path, onLinkProblem]);
}
