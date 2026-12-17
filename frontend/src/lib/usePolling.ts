import { useEffect, useRef } from 'react';

/** Cada cuánto se revalidan los paneles del hospital: H5.2 pide verlos actualizados en menos de 5 s. */
export const PANEL_REFRESH_MS = 4_000;

/**
 * Llama a `tick` cada `intervalMs` mientras `enabled` sea true y la pestaña esté visible. Con la pestaña oculta no
 * llama (no gasta peticiones); al volver a mostrarla llama una vez enseguida para no esperar la siguiente vuelta.
 * Solo sirve para revalidar lecturas: nunca para repetir escrituras.
 */
export function usePolling(tick: () => void, intervalMs: number, enabled: boolean): void {
  const latest = useRef(tick);
  useEffect(() => {
    latest.current = tick;
  });

  useEffect(() => {
    if (!enabled) return;
    const visible = () => document.visibilityState === 'visible';
    const timer = setInterval(() => {
      if (visible()) latest.current();
    }, intervalMs);
    const onVisibility = () => {
      if (visible()) latest.current();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, intervalMs]);
}
