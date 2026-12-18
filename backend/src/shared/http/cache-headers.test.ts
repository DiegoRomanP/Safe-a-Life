import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOG_CACHE_CONTROL, cacheableCatalog, clearBrowserCache } from './cache-headers.js';
import { securityHeaders } from './security-headers.js';

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

let catalog = { data: { items: [{ hospitalId: 'h-1', publicName: 'Hospital Demo' }] } };

async function start(): Promise<string> {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);
  app.use(securityHeaders);
  app.get('/api/catalogo', cacheableCatalog, (_req, res) => res.status(200).json(catalog));
  app.get('/api/catalogo-denegado', cacheableCatalog, (_req, res) => res.status(403).json({ error: { code: 'ACCESS_DENIED' } }));
  app.get('/api/donante', (_req, res) => res.status(200).json({ data: { bloodType: 'O_POS' } }));
  app.delete('/api/sesion', clearBrowserCache, (_req, res) => res.status(204).end());
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('cacheableCatalog', () => {
  it('marca el catálogo como privado y revalidable, con ETag y Vary: Cookie', async () => {
    const base = await start();
    const response = await fetch(`${base}/api/catalogo`);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(CATALOG_CACHE_CONTROL);
    expect(response.headers.get('vary')).toBe('Cookie');
    expect(response.headers.get('etag')).toMatch(/^W\/"[\w-]{27}"$/);
    expect(await response.json()).toEqual(catalog);
  });

  it('responde 304 sin cuerpo cuando el navegador ya tiene la misma versión', async () => {
    const base = await start();
    const etag = (await fetch(`${base}/api/catalogo`)).headers.get('etag') as string;

    const again = await fetch(`${base}/api/catalogo`, { headers: { 'if-none-match': etag } });

    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
    expect(again.headers.get('etag')).toBe(etag);
  });

  it('si el catálogo cambia, el ETag cambia y vuelve a responder 200 con el dato nuevo', async () => {
    const base = await start();
    const etag = (await fetch(`${base}/api/catalogo`)).headers.get('etag') as string;
    catalog = { data: { items: [{ hospitalId: 'h-1', publicName: 'Hospital Demo Renombrado' }] } };

    const again = await fetch(`${base}/api/catalogo`, { headers: { 'if-none-match': etag } });

    expect(again.status).toBe(200);
    expect(again.headers.get('etag')).not.toBe(etag);
    expect(await again.json()).toEqual(catalog);
  });

  it('un error en una ruta de catálogo no se cachea', async () => {
    const base = await start();
    const response = await fetch(`${base}/api/catalogo-denegado`);

    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('etag')).toBeNull();
    expect(response.headers.get('vary')).toBeNull();
  });

  it('las rutas con datos personales siguen con no-store y sin ETag', async () => {
    const base = await start();
    const response = await fetch(`${base}/api/donante`);

    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('etag')).toBeNull();
  });
});

describe('clearBrowserCache', () => {
  it('pide al navegador borrar su caché al cerrar sesión', async () => {
    const base = await start();
    const response = await fetch(`${base}/api/sesion`, { method: 'DELETE' });

    expect(response.status).toBe(204);
    expect(response.headers.get('clear-site-data')).toBe('"cache"');
  });
});
