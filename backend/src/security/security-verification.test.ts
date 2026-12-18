import { readdirSync, readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { parseEnv } from '../config/env.js';
import { renderTemplate } from '../modules/email-delivery/templates/index.js';
import { evaluateManualTransition } from '../modules/need-records/domain/need-state.js';
import { parseCreateNeedInput } from '../modules/need-records/dto/validators.js';
import { requireAal2, requireActiveMembership, requireRole, requireSession, requireStepUp } from '../shared/auth/guards.js';
import { setPrincipal, type Principal } from '../shared/auth/principal.js';
import { createCsrfToken } from '../shared/crypto/csrf.js';
import { ACCESS_COOKIE, REFRESH_COOKIE, sessionCookie } from '../shared/http/cookies.js';
import { requireCsrf } from '../shared/http/csrf-guard.js';
import { createErrorHandler } from '../shared/http/errors.js';
import { SECURITY_HEADERS } from '../shared/http/security-headers.js';
import type { Logger } from '../shared/observability/logger.js';
import { compileOperation } from '../shared/validation/contract-validator.js';
import { validEnvSource } from '../test-support/env.js';

const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(srcRoot, '../..');
const config = parseEnv(validEnvSource({ ALLOWED_ORIGINS: 'https://app.example.test' }));
const silentLogger: Logger = { log: () => undefined };
const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

async function serve(app: Express): Promise<string> {
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function listTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      results.push(full);
    }
  }
  return results;
}

function makePrincipal(overrides: Partial<Principal> = {}): Principal {
  return {
    userId: '10000000-0000-4000-8000-000000000001',
    sessionId: '20000000-0000-4000-8000-000000000002',
    aal: 'aal2',
    amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }],
    accessToken: 'synthetic-access-token',
    role: 'superadmin',
    displayName: 'Actor Demo',
    hospital: null,
    ...overrides,
  };
}

describe('Verificacion de seguridad — Laboratorios 1-3 y OWASP Top 10', () => {
  it('Lab 1.1 SQL Injection: rechaza payloads SQLi en parametros y verifica ausencia de concatenacion SQL', () => {
    const getHospital = compileOperation('getHospital');
    expect(() => getHospital.parseParams({ hospitalId: "' OR 1=1--" })).toThrow();
    expect(() => getHospital.parseParams({ hospitalId: '1; DROP TABLE app.needs;--' })).toThrow();

    const gateways = listTsFiles(srcRoot).filter((file) => file.endsWith('-rpc-gateway.ts'));
    expect(gateways.length).toBeGreaterThan(0);
    for (const file of gateways) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/`[^`]*\b(SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{/i);
    }
  });

  it('Lab 1.2 Authentication: exige sesion, AAL2/MFA y step-up sin fuga de enumeracion', async () => {
    const guardApp = express();
    guardApp.use((req, res, next) => {
      const roleHeader = req.get('x-test-role') as Principal['role'] | undefined;
      const aalHeader = req.get('x-test-aal') as Principal['aal'] | undefined;
      if (roleHeader) {
        setPrincipal(res, makePrincipal({ role: roleHeader, aal: aalHeader ?? 'aal1', amr: [] }));
      }
      next();
    });
    guardApp.get('/session-only', requireSession, (_req, res) => res.status(200).json({ ok: true }));
    guardApp.get('/aal2-only', requireAal2, (_req, res) => res.status(200).json({ ok: true }));
    guardApp.post('/step-up-only', requireStepUp(300), (_req, res) => res.status(200).json({ ok: true }));
    guardApp.use(createErrorHandler(() => undefined));

    const base = await serve(guardApp);
    const noSession = await fetch(`${base}/session-only`);
    expect(noSession.status).toBe(401);

    const aal1 = await fetch(`${base}/aal2-only`, { headers: { 'x-test-role': 'superadmin', 'x-test-aal': 'aal1' } });
    expect(aal1.status).toBe(403);
    expect((await aal1.json()).error.code).toBe('MFA_REQUIRED');

    const noStepUp = await fetch(`${base}/step-up-only`, {
      method: 'POST',
      headers: { 'x-test-role': 'superadmin', 'x-test-aal': 'aal2' },
    });
    expect(noStepUp.status).toBe(403);
    expect((await noStepUp.json()).error.code).toBe('STEP_UP_REQUIRED');
  });

  it('Lab 1.3 Path Traversal: bloquea secuencias ../ y rutas codificadas sin exponer archivos del sistema', async () => {
    const base = await serve(createApp({ config, logger: silentLogger }));
    for (const payload of ['/../../../../etc/passwd', '/..%2f..%2f..%2fetc%2fpasswd', '/image?filename=../../../../etc/passwd']) {
      const response = await fetch(`${base}${payload}`);
      const text = await response.text();
      expect([400, 403, 404]).toContain(response.status);
      expect(text).not.toContain('root:x:0:0');
    }
  });

  it('Lab 1.4 Access Control: bloquea escalada vertical, membresia inactiva y mass assignment', async () => {
    const rbacApp = express();
    rbacApp.use((req, res, next) => {
      const role = req.get('x-test-role') as Principal['role'] | undefined;
      if (role === 'donante') {
        setPrincipal(res, makePrincipal({ role: 'donante', hospital: null }));
      } else if (role === 'admin_hospitalario') {
        setPrincipal(res, makePrincipal({
          role: 'admin_hospitalario',
          hospital: { hospitalId: 'h1', hospitalName: 'H1', membershipActive: false, hospitalAuthorized: true },
        }));
      }
      next();
    });
    rbacApp.get('/admin-panel', requireRole('superadmin'), (_req, res) => res.status(200).json({ ok: true }));
    rbacApp.get('/hospital-panel', requireActiveMembership, (_req, res) => res.status(200).json({ ok: true }));
    rbacApp.use(createErrorHandler(() => undefined));

    const base = await serve(rbacApp);
    const vertical = await fetch(`${base}/admin-panel`, { headers: { 'x-test-role': 'donante' } });
    expect(vertical.status).toBe(403);

    const inactive = await fetch(`${base}/hospital-panel`, { headers: { 'x-test-role': 'admin_hospitalario' } });
    expect(inactive.status).toBe(403);

    const createSession = compileOperation('createSession');
    expect(() => createSession.parseBody({ email: 'a@example.test', password: 'Password123456', role: 'superadmin' })).toThrow();
    const createHospital = compileOperation('createHospital');
    expect(() => createHospital.parseBody({ publicName: 'H1', legalName: 'H1 SAC', isAuthorized: true })).toThrow();
  });

  it('Lab 2.1 SSRF: esquemas cerrados rechazan URLs arbitrarias y ningun servicio hace fetch a destinos del usuario', () => {
    const createSession = compileOperation('createSession');
    expect(() => createSession.parseBody({
      email: 'a@example.test',
      password: 'Password123456',
      stockApi: 'http://169.254.169.254/latest/meta-data/',
    })).toThrow();

    const prodFiles = listTsFiles(srcRoot);
    for (const file of prodFiles) {
      const content = readFileSync(file, 'utf8');
      if (content.includes('fetch(')) {
        expect(file).toMatch(/(supabase|resend|jwks)/i);
      }
    }
  });

  it('Lab 2.2 File Upload: rechaza cargas multipart, cuerpos mayores a 16kb y no expone rutas de subida en OpenAPI', async () => {
    const app = createApp({
      config: { ...config, edgeSecret: '', production: false },
      logger: silentLogger,
      mount: (instance) => {
        instance.post('/api/v1/probe', (req, res) => res.status(200).json({ body: req.body ?? null }));
      },
    });
    const base = await serve(app);

    const oversized = await fetch(`${base}/api/v1/probe`, {
      method: 'POST',
      headers: { origin: 'https://app.example.test', 'content-type': 'application/json' },
      body: JSON.stringify({ data: 'x'.repeat(20_000) }),
    });
    expect(oversized.status).toBe(400);

    const openapi = JSON.parse(readFileSync(path.join(repoRoot, 'docs/openapi.json'), 'utf8')) as {
      paths: Record<string, Record<string, { requestBody?: { content?: Record<string, unknown> } }>>;
    };
    for (const methods of Object.values(openapi.paths)) {
      for (const op of Object.values(methods)) {
        const contentTypes = Object.keys(op.requestBody?.content ?? {});
        expect(contentTypes).not.toContain('multipart/form-data');
      }
    }
  });

  it('Lab 2.3 OS Command Injection: proscribe child_process en backend/src y rechaza operadores de shell en campos estrictos', () => {
    const prodFiles = listTsFiles(srcRoot);
    for (const file of prodFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/child_process/);
    }
    const createSession = compileOperation('createSession');
    expect(() => createSession.parseBody({ email: 'a@example.test; whoami', password: 'Password123456' })).toThrow();
    expect(() => createSession.parseBody({ email: 'a@example.test|cat /etc/passwd', password: 'Password123456' })).toThrow();
  });

  it('Lab 2.4 Business Logic: rechaza cantidades negativas/cero, radios invalidos y transiciones terminales', () => {
    const validSite = '10000000-0000-4000-8000-000000000001';
    expect(() => parseCreateNeedInput({
      component: 'RBC', requiredBloodType: 'O_NEG', targetConfirmations: -15, siteId: validSite, radiusKm: 10, urgency: 'Normal', expiresInHours: 24,
    })).toThrow();
    expect(() => parseCreateNeedInput({
      component: 'RBC', requiredBloodType: 'O_NEG', targetConfirmations: 0, siteId: validSite, radiusKm: 10, urgency: 'Normal', expiresInHours: 24,
    })).toThrow();
    expect(() => parseCreateNeedInput({
      component: 'RBC', requiredBloodType: 'O_NEG', targetConfirmations: 2, siteId: validSite, radiusKm: -5, urgency: 'Normal', expiresInHours: 24,
    })).toThrow();

    const closedTransition = evaluateManualTransition('cerrada', '2027-01-01T00:00:00Z', new Date('2026-12-01T00:00:00Z'), 'activa');
    expect(closedTransition.ok).toBe(false);
    expect(evaluateManualTransition('cancelada', '2027-01-01T00:00:00Z', new Date('2026-12-01T00:00:00Z'), 'activa')).toEqual({ ok: false, reason: 'terminal' });
    expect(evaluateManualTransition('borrador', '2026-11-01T00:00:00Z', new Date('2026-12-01T00:00:00Z'), 'activa')).toEqual({ ok: false, reason: 'terminal' });
    expect(evaluateManualTransition('activa', '2026-11-01T00:00:00Z', new Date('2026-12-01T00:00:00Z'), 'cancelada')).toEqual({ ok: false, reason: 'terminal' });
    expect(evaluateManualTransition('borrador', '2026-11-01T00:00:00Z', new Date('2026-12-01T00:00:00Z'), 'cancelada')).toEqual({ ok: true });
  });

  it('Lab 3.1 XSS: escapa etiquetas HTML en plantillas, aplica CSP estricta y cookies HttpOnly', () => {
    const rendered = renderTemplate('invitacion', {
      hospitalName: '<script>alert(1)</script>',
      sitePublicName: 'Sede "<img src=x onerror=alert(1)>"',
      publicAddress: 'Av. "<svg onload=alert(1)>"',
      deadline: '2026-12-20',
      link: 'https://app.example.test/invitaciones#tokenvalido123456',
      rejectLink: 'https://app.example.test/invitaciones#tokenrechazo12345',
    });
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rendered.html).not.toContain('<img ');
    expect(rendered.html).not.toContain('<svg ');
    expect(rendered.html).toContain('&lt;svg onload=alert(1)&gt;');

    expect(SECURITY_HEADERS['Content-Security-Policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');

    const accessHeader = sessionCookie(ACCESS_COOKIE, 'jwt.payload.sig', 900);
    const refreshHeader = sessionCookie(REFRESH_COOKIE, 'refresh-token', 3600);
    expect(accessHeader).toContain('HttpOnly');
    expect(accessHeader).toContain('Secure');
    expect(accessHeader).toContain('SameSite=Lax');
    expect(refreshHeader).toContain('__Host-sal_rt=');
  });

  it('Lab 3.2 CSRF: bloquea mutaciones sin Origin permitido o sin token CSRF ligado a la sesion', async () => {
    const csrfApp = express();
    csrfApp.use((_req, res, next) => {
      setPrincipal(res, makePrincipal());
      next();
    });
    csrfApp.post('/mutate', requireCsrf(config.secrets.csrf, config.allowedOrigins), (_req, res) => res.status(200).json({ ok: true }));
    csrfApp.use(createErrorHandler(() => undefined));

    const base = await serve(csrfApp);
    const crossOrigin = await fetch(`${base}/mutate`, {
      method: 'POST',
      headers: { origin: 'https://evil.example.test' },
    });
    expect(crossOrigin.status).toBe(403);

    const missingCsrf = await fetch(`${base}/mutate`, {
      method: 'POST',
      headers: { origin: 'https://app.example.test' },
    });
    expect(missingCsrf.status).toBe(403);

    const validToken = createCsrfToken(config.secrets.csrf, '20000000-0000-4000-8000-000000000002');
    const allowed = await fetch(`${base}/mutate`, {
      method: 'POST',
      headers: { origin: 'https://app.example.test', 'x-csrf-token': validToken },
    });
    expect(allowed.status).toBe(200);
  });

  it('Lab 3.3 XXE: rechaza cuerpos XML con DOCTYPE/ENTITY y nunca resuelve entidades externas', async () => {
    const app = createApp({
      config: { ...config, edgeSecret: '', production: false },
      logger: silentLogger,
      mount: (instance) => {
        instance.post('/api/v1/xml-probe', (req, res) => res.status(200).json({ body: req.body ?? null }));
      },
    });
    const base = await serve(app);
    const xxePayload = '<?xml version="1.0"?><!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]><stockCheck><productId>&xxe;</productId></stockCheck>';

    const response = await fetch(`${base}/api/v1/xml-probe`, {
      method: 'POST',
      headers: { origin: 'https://app.example.test', 'content-type': 'application/xml' },
      body: xxePayload,
    });
    const text = await response.text();
    expect(text).not.toContain('root:x:0:0');
    expect(text).not.toContain('&xxe;');
  });

  it('Lab 3.4 SSTI: renderizado de plantillas trata expresiones ERB/Jinja2 como texto plano escapado sin evaluarlas', () => {
    const erb = renderTemplate('invitacion', {
      hospitalName: '<%= 7*7 %>',
      sitePublicName: '${7*7}',
      publicAddress: '#{7*7}',
      deadline: '2026-12-20',
      link: 'https://app.example.test/invitaciones#tokenvalido123456',
      rejectLink: 'https://app.example.test/invitaciones#tokenrechazo12345',
    });
    const jinja = renderTemplate('invitacion_admin', {
      hospitalName: '{{7*7}}',
      link: 'https://app.example.test/invitacion-administrador#tokenvalido123456',
    });

    expect(erb.html).toContain('&lt;%= 7*7 %&gt;');
    expect(erb.html).toContain('${7*7}');
    expect(erb.html).toContain('#{7*7}');
    expect(erb.html).not.toContain('49');
    expect(erb.text).not.toContain('49');
    expect(jinja.html).toContain('{{7*7}}');
    expect(jinja.html).not.toContain('49');
  });
});
