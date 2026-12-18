// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { click, setupRender, type } from '../../../test/render.js';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { routes } from '../../../app/routes.js';
import { render } from '../../../test/render.js';
import { renderRoute } from '../../../test/renderRoute.js';
import { clearAuthSession, expireSession, getAuthSession, logout } from '../session/session.js';

setupRender();
// La sesión vive en un módulo: sin limpiarla, un login de donante de una prueba redirigiría las siguientes.
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); clearAuthSession(); });

const csrf = { data: { token: 'token-csrf-sintetico-de-prueba-000000' } };
const successMessage = /Sesión iniciada/i;
const failureMessage = /no se pudo|no fue posible|intenta|error/i;
const unverifiedSessionWarning = 'Este intento no verificó la sesión localmente. Puede quedar una sesión activa en el servidor.';
// 401: el servidor rechazó las credenciales; mensaje neutro propio.
const rejectedMessage = 'Revisa el correo y la contraseña.';

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function waitForLive(view: Element, pattern: RegExp): Promise<string> {
  const live = view.querySelector('[aria-live="polite"]')!;
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const text = live.textContent ?? '';
      if (pattern.test(text)) { observer.disconnect(); resolve(text); }
    });
    observer.observe(live, { childList: true, subtree: true, characterData: true });
  });
}

function outsideLive(view: Element): string {
  const copy = view.cloneNode(true) as Element;
  copy.querySelector('[aria-live="polite"]')?.remove();
  return copy.textContent ?? '';
}

function fillLogin(view: Element) {
  const [email, password] = [...view.querySelectorAll('input')];
  type(email, ' persona@example.test ');
  type(password, 'clave-sintetica');
}

function submit(view: Element): HTMLButtonElement {
  const button = view.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!button) throw new Error('No se encontró el botón de ingreso.');
  click(button);
  return button;
}

describe('AUTH-01 Inicio de sesión', () => {
  it('tiene un solo h1 y el aviso de acceso protegido sin menciones de prototipo', () => {
    const view = renderRoute('/ingresar');
    expect([...view.querySelectorAll('h1')].map((h) => h.textContent)).toEqual(['Ingresar']);
    expect(view.textContent).toContain('Acceso protegido');
    expect(view.textContent).not.toContain('prototipo');
  });

  it.each(['donante', 'admin_hospitalario', 'superadmin'] as const)(
    'confirma sesión y CSRF sin mostrar datos y navega según el rol (rol %s)', async (role) => {
      vi.useFakeTimers();
      const login = deferred<Response>(), csrfReply = deferred<Response>(), csrfRequested = deferred<boolean>();
      const requests: Array<{ url: string; init?: RequestInit }> = [];
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requests.push({ url, init });
        if (url.endsWith('/sessions')) return login.promise;
        csrfRequested.resolve(true);
        return csrfReply.promise;
      });
      const view = renderRoute('/ingresar');
      const storage = [localStorage.length, sessionStorage.length];
      const actor = { role, displayName: 'Persona sintética', ...(role === 'admin_hospitalario' ? { hospitalName: 'Hospital sintético' } : {}) };
      const session = { data: { actor, aal: 1, mfaRequired: role !== 'donante' } };
      fillLogin(view);
      submit(view);
      expect(requests).toHaveLength(1);

      const post = requests[0]!, headers = new Headers(post.init?.headers);
      expect(post.url).toBe('/api/v1/auth/sessions');
      expect(post.init).toMatchObject({ method: 'POST', credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer' });
      expect(String(headers.get('content-type'))).toMatch(/application\/json/i);
      expect(JSON.parse(String(post.init?.body))).toEqual({ email: 'persona@example.test', password: 'clave-sintetica' });
      expect(headers.get('idempotency-key')?.length).toBeGreaterThanOrEqual(16);
      expect(headers.get('idempotency-key')?.length).toBeLessThanOrEqual(255);

      const acknowledged = waitForLive(view, successMessage);
      await act(async () => { login.resolve(jsonResponse(session)); await csrfRequested.promise; });
      expect(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions', '/api/v1/auth/csrf-token']);
      expect(requests[1]?.init).toMatchObject({ credentials: 'same-origin', cache: 'no-cache', referrerPolicy: 'no-referrer' });
      expect(requests[1]?.init?.method ?? 'GET').toBe('GET');
      expect(view.querySelector('[aria-live="polite"]')?.textContent).not.toMatch(successMessage);
      await act(async () => { csrfReply.resolve(jsonResponse(csrf)); await acknowledged; });

      expect([localStorage.length, sessionStorage.length]).toEqual(storage);
      if (role === 'donante') {
        // El área del donante tiene guard: entra con la sesión ya verificada, sin volver a pedirla, y su primer paso es consultar el perfil.
        expect(requests.map(({ url }) => url)[2]).toBe('/api/v1/donors/me/profile');
        expect(requests.map(({ url }) => url).slice(0, 2)).toEqual(['/api/v1/auth/sessions', '/api/v1/auth/csrf-token']);
        expect(requests.some(({ url }) => url.endsWith('/auth/session'))).toBe(false);
        return;
      }
      // Hospital y superadmin entran con aal 1: la sesión verificada los lleva a completar MFA, sin exponer sus datos.
      expect(view.querySelector('h1')?.textContent).toBe('Verifica tu identidad');
      expect(view.textContent).not.toContain(actor.displayName);
      if ('hospitalName' in actor) expect(view.textContent).not.toContain(actor.hospitalName);
      expect(getAuthSession()).toMatchObject({ role, aal: 1, mfaRequired: true });
      expect([localStorage.length, sessionStorage.length]).toEqual(storage);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('usa una clave nueva por envío explícito, sin reintento diferido', async () => {
    vi.useFakeTimers();
    const first = deferred<Response>(), second = deferred<Response>();
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return requests.length === 1 ? first.promise : second.promise;
    });
    const view = renderRoute('/ingresar');
    fillLogin(view);
    submit(view);
    expect(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions']);
    const error = waitForLive(view, failureMessage);
    await act(async () => { first.resolve(jsonResponse({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401)); await error; });
    expect(requests).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);

    const [, password] = [...view.querySelectorAll('input')];
    type(password, 'clave-sintetica');
    submit(view);
    const keys = requests.map(({ init }) => new Headers(init?.headers).get('idempotency-key'));
    expect(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions', '/api/v1/auth/sessions']);
    expect(new Set(keys).size).toBe(2);
    expect(keys.every((key) => key !== null && key.length >= 16 && key.length <= 255)).toBe(true);
    const retryFailed = waitForLive(view, failureMessage);
    await act(async () => { second.resolve(jsonResponse({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401)); await retryFailed; });
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain(rejectedMessage);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['rechazo del servidor', 'server'],
    ['fallo de red', 'network'],
  ] as const)('rechaza de forma segura y sin reintento un %s', async (_label, failure) => {
    vi.useFakeTimers();
    const reply = deferred<Response>(), requests: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => { requests.push(String(input)); return reply.promise; });
    const view = renderRoute('/ingresar'), before = outsideLive(view), storage = [localStorage.length, sessionStorage.length];
    fillLogin(view);
    submit(view);
    expect(requests).toEqual(['/api/v1/auth/sessions']);
    const failed = waitForLive(view, failureMessage);
    await act(async () => {
      if (failure === 'network') reply.reject(new Error('Fallo de red sintético.'));
      else reply.resolve(jsonResponse({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401));
      await failed;
    });
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain(failure === 'network' ? unverifiedSessionWarning : rejectedMessage);
    expect(requests).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(view.querySelector('h1')?.textContent).toBe('Ingresar');
    expect(outsideLive(view)).toBe(before);
    expect(view.textContent).not.toMatch(/Persona sintética|AUTHENTICATION_REQUIRED|Fallo de red sintético/);
    expect([localStorage.length, sessionStorage.length]).toEqual(storage);
  });

  it.each([
    [401, 'Revisa el correo y la contraseña. Si acabas de verificar tu correo, primero crea tu contraseña'],
    [429, 'Espera unos minutos'],
  ])('un %i del login muestra un mensaje propio y no el de sesión sin verificar', async (status, text) => {
    vi.stubGlobal('fetch', async () => jsonResponse({ error: { code: 'X' } }, status));
    const view = renderRoute('/ingresar');
    fillLogin(view);
    const shown = waitForLive(view, new RegExp(text));
    submit(view);
    await act(async () => { await shown; });
    expect(view.textContent).not.toContain(unverifiedSessionWarning);
  });

  it('no confirma sesión ni conserva estado si falla el bootstrap CSRF', async () => {
    vi.useFakeTimers();
    const login = deferred<Response>(), csrfReply = deferred<Response>(), csrfRequested = deferred<boolean>();
    const requests: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input); requests.push(url);
      if (url.endsWith('/sessions')) return login.promise;
      csrfRequested.resolve(true); return csrfReply.promise;
    });
    const view = renderRoute('/ingresar'), before = outsideLive(view), storage = [localStorage.length, sessionStorage.length];
    fillLogin(view);
    submit(view);
    expect(requests).toEqual(['/api/v1/auth/sessions']);
    await act(async () => { login.resolve(jsonResponse({ data: { actor: { role: 'donante', displayName: 'Persona sintética' }, aal: 1, mfaRequired: false } })); await csrfRequested.promise; });
    expect(requests).toEqual(['/api/v1/auth/sessions', '/api/v1/auth/csrf-token']);
    expect(view.querySelector('[aria-live="polite"]')?.textContent).not.toMatch(successMessage);
    const failed = waitForLive(view, failureMessage);
    await act(async () => { csrfReply.resolve(jsonResponse({}, 503)); await failed; });
    const message = view.querySelector('[aria-live="polite"]')?.textContent ?? '';
    expect(message).toContain(unverifiedSessionWarning);
    expect(message).not.toContain('Sesión iniciada');
    expect(view.querySelector('h1')?.textContent).toBe('Ingresar');
    expect(outsideLive(view)).toBe(before);
    expect(view.textContent).not.toContain('Persona sintética');
    expect([localStorage.length, sessionStorage.length]).toEqual(storage);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['malformed login DTO', 'login', ['/api/v1/auth/sessions']],
    ['malformed CSRF response', 'csrf', ['/api/v1/auth/sessions', '/api/v1/auth/csrf-token']],
  ] as const)('keeps %s unverified without leaking data or retrying', async (_label, failedAt, expectedRequests) => {
    vi.useFakeTimers();
    const requests: string[] = [];
    const session = { data: { actor: { role: 'superadmin', displayName: 'Persona sintética' }, aal: 1, mfaRequired: true } };
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const url = String(input); requests.push(url);
      if (url.endsWith('/sessions')) return Promise.resolve(jsonResponse(
        failedAt === 'login' ? { data: { ...session.data, aal: 3 } } : session,
      ));
      return Promise.resolve(jsonResponse({ data: { token: 'corto' } }));
    });
    const view = renderRoute('/ingresar'), before = outsideLive(view), storage = [localStorage.length, sessionStorage.length];
    fillLogin(view);
    submit(view);
    const failed = waitForLive(view, failureMessage);
    await act(async () => { await failed; });
    const message = view.querySelector('[aria-live="polite"]')?.textContent ?? '';
    expect(message).toContain(unverifiedSessionWarning);
    expect(message).not.toContain('Sesión iniciada');
    expect(message).not.toMatch(/superadmin|Persona sintética/);
    expect(requests).toEqual(expectedRequests);
    expect(view.querySelector('h1')?.textContent).toBe('Ingresar');
    expect(outsideLive(view)).toBe(before);
    expect([localStorage.length, sessionStorage.length]).toEqual(storage);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('deshabilita el envío pendiente e ignora un segundo envío', async () => {
    vi.useFakeTimers();
    const reply = deferred<Response>();
    const requests: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => { requests.push(String(input)); return reply.promise; });
    const view = renderRoute('/ingresar');
    fillLogin(view);
    const button = submit(view);
    expect(requests).toEqual(['/api/v1/auth/sessions']);
    expect(button.disabled).toBe(true);
    submit(view);
    expect(requests).toHaveLength(1);
    const failed = waitForLive(view, failureMessage);
    await act(async () => { reply.resolve(jsonResponse({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401)); await failed; });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('impide logins superpuestos tras navegar y permite un nuevo envío explícito', async () => {
    const loginReplies: Array<ReturnType<typeof deferred<Response>>> = [];
    const csrfReplies: Array<ReturnType<typeof deferred<Response>>> = [];
    const csrfStarted = [deferred<boolean>(), deferred<boolean>()];
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input); requests.push({ url, init });
      if (url.endsWith('/sessions')) {
        const reply = deferred<Response>(); loginReplies.push(reply); return reply.promise;
      }
      const reply = deferred<Response>();
      const index = csrfReplies.push(reply) - 1;
      csrfStarted[index]?.resolve(true);
      return reply.promise;
    });
    const view = renderRoute('/ingresar');
    fillLogin(view); submit(view);
    const firstKey = new Headers(requests[0]?.init?.headers).get('idempotency-key');
    click(view.querySelector('a[href="/recuperar-acceso"]'));
    expect.soft(view.querySelector('h1')?.textContent).toBe('Solicitar enlace de recuperación');
    click(view.querySelector('a[href="/ingresar"]'));
    expect.soft(view.querySelector('h1')?.textContent).toBe('Ingresar');
    fillLogin(view); submit(view);
    expect.soft(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions']);
    const postsWhilePending = loginReplies.length;

    const firstSession = { data: { actor: { role: 'admin_hospitalario', displayName: 'Primera persona sintética' }, aal: 1, mfaRequired: true } };
    await act(async () => {
      loginReplies[0]!.resolve(jsonResponse(firstSession));
      await csrfStarted[0]!.promise;
      csrfReplies[0]!.resolve(jsonResponse(csrf));
    });
    const firstMemory = { role: 'admin_hospitalario', aal: 1, mfaRequired: true, displayName: 'Primera persona sintética', csrfToken: csrf.data.token };
    expect.soft(getAuthSession()).toEqual(firstMemory);
    expect.soft(loginReplies).toHaveLength(postsWhilePending);
    expect.soft(csrfReplies).toHaveLength(1);
    // El rol administrativo con aal 1 pasa a MFA. Con una sesión verificada /ingresar redirige, así que se
    // descarta la sesión (expira) y «Cancelar» vuelve al formulario para seguir con el segundo envío.
    expect.soft(view.querySelector('h1')?.textContent).toBe('Verifica tu identidad');
    const stillFirst = loginReplies[1] !== undefined;
    if (!stillFirst) act(() => { expireSession(); });
    click(view.querySelector('a[href="/ingresar"]'));
    if (loginReplies[1]) {
      const failed = waitForLive(view, failureMessage);
      await act(async () => {
        loginReplies[1]!.resolve(jsonResponse({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401));
        await failed;
      });
      expect.soft(getAuthSession()).toEqual(firstMemory);
    }

    const nextPost = loginReplies.length, nextCsrf = csrfReplies.length;
    fillLogin(view); submit(view);
    const sessionRequests = requests.filter(({ url }) => url.endsWith('/sessions'));
    const freshKey = new Headers(sessionRequests[sessionRequests.length - 1]?.init?.headers).get('idempotency-key');
    expect(freshKey).not.toBe(firstKey);
    const secondCsrf = { data: { token: 'token-csrf-segunda-sesion-sintetico-000000' } };
    const secondSession = { data: { actor: { role: 'superadmin', displayName: 'Segunda persona sintética' }, aal: 1, mfaRequired: true } };
    const success = waitForLive(view, successMessage);
    await act(async () => {
      loginReplies[nextPost]!.resolve(jsonResponse(secondSession));
      await csrfStarted[nextCsrf]!.promise;
      csrfReplies[nextCsrf]!.resolve(jsonResponse(secondCsrf));
      await success;
    });
    expect(getAuthSession()).toEqual({ role: 'superadmin', aal: 1, mfaRequired: true, displayName: 'Segunda persona sintética', csrfToken: secondCsrf.data.token });
  });

  it('muestra el fallo del login original tras remonte y permite un nuevo intento', async () => {
    const loginReplies: Array<ReturnType<typeof deferred<Response>>> = [];
    const csrfReply = deferred<Response>(), csrfRequested = deferred<boolean>();
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input); requests.push({ url, init });
      if (url.endsWith('/sessions')) {
        const reply = deferred<Response>(); loginReplies.push(reply); return reply.promise;
      }
      csrfRequested.resolve(true); return csrfReply.promise;
    });
    const view = renderRoute('/ingresar');
    fillLogin(view); submit(view);
    const originalKey = new Headers(requests[0]?.init?.headers).get('idempotency-key');
    click(view.querySelector('a[href="/recuperar-acceso"]'));
    expect.soft(view.querySelector('h1')?.textContent).toBe('Solicitar enlace de recuperación');
    click(view.querySelector('a[href="/ingresar"]'));
    expect.soft(view.querySelector('h1')?.textContent).toBe('Ingresar');
    expect.soft(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions']);

    await act(async () => {
      loginReplies[0]!.resolve(jsonResponse({ error: { code: 'AUTHENTICATION_REQUIRED' } }, 401));
      await loginReplies[0]!.promise;
    });
    const live = view.querySelector('[aria-live="polite"]');
    const message = live?.textContent ?? '';
    expect.soft(live).not.toBeNull();
    expect.soft(message).toContain(rejectedMessage);
    expect.soft(message).not.toContain('Sesión iniciada');
    expect.soft(getAuthSession()).toBeNull();
    expect.soft(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions']);

    fillLogin(view); submit(view);
    const sessionRequests = requests.filter(({ url }) => url.endsWith('/sessions'));
    const freshKey = new Headers(sessionRequests[sessionRequests.length - 1]?.init?.headers).get('idempotency-key');
    expect(freshKey).not.toBe(originalKey);
    expect.soft(requests.map(({ url }) => url)).toEqual(['/api/v1/auth/sessions', '/api/v1/auth/sessions']);
    const session = { data: { actor: { role: 'donante', displayName: 'Persona sintética' }, aal: 1, mfaRequired: false } };
    const retryCsrf = { data: { token: 'token-csrf-reintento-sintetico-000000' } };
    const success = waitForLive(view, successMessage);
    await act(async () => {
      loginReplies[1]!.resolve(jsonResponse(session));
      await csrfRequested.promise;
      csrfReply.resolve(jsonResponse(retryCsrf));
      await success;
    });
    expect(getAuthSession()).toEqual({ role: 'donante', aal: 1, mfaRequired: false, displayName: 'Persona sintética', csrfToken: retryCsrf.data.token });
    // Después entra al área del donante, que ya pide su perfil.
    expect(requests.map(({ url }) => url).filter((url) => url.includes('/auth/'))).toEqual([
      '/api/v1/auth/sessions', '/api/v1/auth/sessions', '/api/v1/auth/csrf-token',
    ]);
  });

  it('ya no ofrece atajos a áreas demo: hospital y superadmin exigen sesión real', () => {
    const view = renderRoute('/ingresar');
    expect(view.querySelector('a[href="/hospital"]')).toBeNull();
    expect(view.querySelector('a[href="/superadmin"]')).toBeNull();
  });

  it('ofrece crear cuenta de donante', () => {
    const view = renderRoute('/ingresar');
    expect(view.textContent).not.toContain('No pudimos cerrar la sesión');
    expect(view.querySelector('a[href="/registro"]')?.textContent).toBe('Crear cuenta');
  });

  it('si el cierre de sesión no se confirmó en el servidor, lo avisa', async () => {
    await act(async () => { await logout(); }); // estado del módulo en reposo, como tras un logout real
    const router = createMemoryRouter(routes, { initialEntries: [{ pathname: '/ingresar', state: { logoutFailed: true } }] });
    const view = render(<RouterProvider router={router} />);
    expect(view.textContent).toContain('No pudimos cerrar la sesión en el servidor');
  });
});
