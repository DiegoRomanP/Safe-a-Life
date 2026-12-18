import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';

/** Valor para catálogos sin PII: solo el navegador del usuario guarda la copia y la revalida siempre (ADR-010). */
export const CATALOG_CACHE_CONTROL = 'private, no-cache';

const weakEtag = (body: string): string => `W/"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;
const opaque = (tag: string): string => tag.trim().replace(/^W\//, '');

/** Comparación débil de RFC 9110 §13.1.2: `*` o cualquier etiqueta de la lista con el mismo valor opaco. */
function matches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const tags = ifNoneMatch.split(',').map((tag) => tag.trim());
  return tags.includes('*') || tags.some((tag) => opaque(tag) === opaque(etag));
}

/**
 * Hace cacheable una lectura de catálogo (hospitales, sedes, configuración). Sustituye el `no-store` global solo en esta
 * ruta, añade un ETag débil sobre el cuerpo y responde `304` sin cuerpo si el navegador ya tiene esa versión. Va después
 * de las guardias: un rechazo (401/403) no pasa por aquí y conserva `no-store`.
 */
export const cacheableCatalog: RequestHandler = (req, res, next) => {
  res.setHeader('Cache-Control', CATALOG_CACHE_CONTROL);
  res.setHeader('Vary', 'Cookie');
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode !== 200) {
      res.setHeader('Cache-Control', 'no-store');
      res.removeHeader('Vary');
      return json(body);
    }
    const etag = weakEtag(JSON.stringify(body));
    res.setHeader('ETag', etag);
    if (matches(req.get('if-none-match'), etag)) return res.status(304).end();
    return json(body);
  };
  next();
};

/** Al cerrar sesión, pide al navegador borrar su caché HTTP para que el siguiente usuario no vea catálogos anteriores. */
export const clearBrowserCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Clear-Site-Data', '"cache"');
  next();
};
