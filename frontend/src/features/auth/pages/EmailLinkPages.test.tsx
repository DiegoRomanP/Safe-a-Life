// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { routes } from '../../../app/routes.js';
import { click, render, settle, setupRender } from '../../../test/render.js';
import { renderRoute } from '../../../test/renderRoute.js';

setupRender();

// Token sintético armado en código: un literal largo junto a «token» lo marca
// gitleaks como secreto en el CI.
const TOKEN = 'tok_sintetico_'.padEnd(45, 'x');

function buttonByText(view: HTMLElement, text: string) {
  return [...view.querySelectorAll('button')].find((button) => button.textContent === text) ?? null;
}

function stubFetch(reply: () => Promise<unknown>) {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), init });
    return reply();
  });
  return requests;
}

const json = (body: unknown, status = 200) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('AUTH-02 paso 2: verificar correo', () => {
  it('sin token muestra «Enlace no disponible»', () => {
    expect(renderRoute('/verificar-correo').querySelector('h1')?.textContent).toBe('Enlace no disponible');
  });

  it('abrir el enlace no verifica nada; el botón hace un solo POST y anuncia el segundo correo', async () => {
    let release!: () => void;
    const requests = stubFetch(() => new Promise((resolve) => {
      release = () => resolve({ ok: true, status: 200, json: async () => ({ data: { status: 'reclamada_incompleta', emailVerified: true } }) });
    }));
    const view = renderRoute(`/verificar-correo#${TOKEN}`);
    expect(view.querySelector('h1')?.textContent).toBe('Verifica tu correo');
    expect(view.querySelector('[aria-current="step"]')?.textContent).toContain('Verificar correo');
    expect(view.innerHTML).not.toContain(TOKEN);
    expect(requests).toEqual([]);

    click(buttonByText(view, 'Verificar correo'));
    click(view.querySelector('button[aria-busy="true"]'));
    expect(requests.map(({ url, init }) => `${init?.method} ${url}`)).toEqual([`POST /api/v1/donor-email-verification-actions/${TOKEN}`]);
    await act(async () => { release(); });
    await settle();

    const heading = view.querySelector('h1');
    expect(heading?.textContent).toBe('Correo verificado');
    expect(document.activeElement).toBe(heading);
    expect(view.textContent).toContain('segundo correo para crear tu contraseña');
    expect(view.textContent).toContain('Abrir buzón de desarrollo');
    expect(view.textContent).not.toContain('no envía datos');
    expect(view.querySelector('a[href="/ingresar"]')?.textContent).toBe('Ingresar');
  });

  it('un 410 del backend explica que el enlace de verificación ya no permite continuar', async () => {
    stubFetch(() => json({ error: { code: 'GONE' } }, 410));
    const view = renderRoute(`/verificar-correo#${TOKEN}`);
    click(buttonByText(view, 'Verificar correo'));
    await settle();

    expect(view.querySelector('h1')?.textContent).toBe('Enlace de verificación no disponible');
    expect(view.textContent).toContain('Si tu correo ya fue verificado, ingresa y completa tu perfil');
    expect(view.textContent).not.toContain('Correo verificado');
  });

  it('un fallo de red avisa y permite reintentar con el mismo enlace', async () => {
    stubFetch(() => Promise.reject(new TypeError('sin red')));
    const view = renderRoute(`/verificar-correo#${TOKEN}`);
    click(buttonByText(view, 'Verificar correo'));
    await settle();

    expect(view.textContent).toContain('No se pudo completar');
    expect(view.querySelector('h1')?.textContent).toBe('Verifica tu correo');
    expect(buttonByText(view, 'Verificar correo')?.disabled).toBe(false);
  });
});

describe('AUTH-02 paso 2: estado del enlace de verificación', () => {
  it('si ya se usó, dice que el correo fue verificado y cómo continuar', () => {
    const view = renderRoute(`/verificar-correo#${TOKEN}`);
    click(view.querySelector('input[value="used"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Tu correo ya fue verificado');
    expect(view.textContent).toContain('ingresa y completa tu perfil');
  });

  it('si no está vigente, ofrece registrarse otra vez sin mencionar al hospital', () => {
    const view = renderRoute(`/verificar-correo#${TOKEN}`);
    click(view.querySelector('input[value="expired"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Enlace de verificación no disponible');
    expect(view.textContent).toContain('regístrate otra vez para recibir un nuevo enlace.');
    expect(view.textContent).not.toContain('hospital');
  });
});

describe('Confirmar cambio de correo', () => {
  it('confirma con un botón explícito (POST al enlace) y enfoca el resultado', async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return { ok: true, status: 200, json: async () => ({ data: { message: 'ok' } }) };
    });
    const view = renderRoute(`/cambiar-correo#${TOKEN}`);
    expect(view.querySelector('h1')?.textContent).toBe('Confirma tu nuevo correo');
    await settle();
    click(buttonByText(view, 'Confirmar nuevo correo'));
    await settle();
    // La vista previa (GET) no consume el enlace; solo el POST confirma.
    expect(requests.map(({ url, init }) => [url, init?.method ?? 'GET'])).toEqual([
      [`/api/v1/donor-email-change-actions/${TOKEN}`, 'GET'],
      [`/api/v1/donor-email-change-actions/${TOKEN}`, 'POST'],
    ]);
    expect(document.activeElement?.textContent).toBe('Correo actualizado');
  });

  it('un enlace no vigente (410) dice qué hacer si el cambio ya se confirmó', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 410, json: async () => ({ error: { code: 'X' } }) }));
    const view = renderRoute(`/cambiar-correo#${TOKEN}`);
    click(buttonByText(view, 'Confirmar nuevo correo'));
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Enlace de cambio de correo no disponible');
    expect(view.textContent).toContain('Si ya confirmaste el cambio, ingresa con el nuevo correo');
  });

  // H-09: un enlace ya usado se detecta al abrirlo (getEmailChangePreview), no al pulsar.
  it('la vista previa (GET) de un enlace usado o no vigente lo muestra sin pulsar nada', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 410, json: async () => ({ error: { code: 'X' } }) }));
    const view = renderRoute(`/cambiar-correo#${TOKEN}`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Enlace de cambio de correo no disponible');
  });

  it('si el cambio ya se confirmó, orienta a ingresar con el nuevo correo', async () => {
    vi.stubGlobal('fetch', async () => json({ data: { email: 'persona@example.test' } }));
    const view = renderRoute(`/cambiar-correo#${TOKEN}`);
    await settle();
    click(view.querySelector('input[value="used"]'));
    expect(view.querySelector('h1')?.textContent).toBe('El cambio de correo ya fue confirmado');
    expect(view.textContent).toContain('Ingresa con tu nuevo correo.');
  });

  it('el enlace no vigente pide una nueva solicitud desde la cuenta', () => {
    const view = renderRoute(`/cambiar-correo#${TOKEN}`);
    click(view.querySelector('input[value="expired"]'));
    expect(view.textContent).toContain('ingresa a tu cuenta y solicita un nuevo cambio.');
  });
});

// R-2: otro enlace abierto en la misma pestaña (mismo path, otro #) se comprueba desde cero.
describe('Enlace nuevo en la misma pestaña', () => {
  it.each([
    ['/activar-cuenta', 'Puedes reclamar la cuenta asistida'],
    ['/cambiar-correo', 'Confirma tu nuevo correo'],
  ])('%s vuelve a mostrar el enlace válido cuando cambia el token', async (path, validTitle) => {
    let status = 410;
    vi.stubGlobal('fetch', async () => ({ ok: status < 300, status, json: async () => (status < 300 ? { data: { action: 'cambiar_email', expiresAt: '2026-12-01T00:00:00Z' } } : { error: { code: 'X' } }) }));
    const router = createMemoryRouter(routes, { initialEntries: [`${path}#${'tok_primero_sintetico_'.padEnd(45, 'x')}`] });
    const view = render(<RouterProvider router={router} />);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe(path === '/cambiar-correo' ? 'Enlace de cambio de correo no disponible' : 'Enlace usado o vencido');
    status = 200;
    await act(() => router.navigate(`${path}#${'tok_segundo_sintetico_'.padEnd(45, 'y')}`));
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe(validTitle);
  });
});
