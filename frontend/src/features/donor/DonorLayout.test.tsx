// @vitest-environment jsdom
import { vi, describe, expect, it } from 'vitest';
import { settle, setupRender } from '../../test/render.js';
import { TEST_DONOR_SESSION, renderRoute } from '../../test/renderRoute.js';
import { stubDonorApi } from '../../test/donorApi.js';

setupRender();

const navOf = (view: HTMLElement) => view.querySelector('nav[aria-label="Cuenta del donante"]');

// RF-IAM-01: sin perfil completo el donante solo ve el onboarding.
describe('DonorLayout: perfil obligatorio antes de explorar', () => {
  it.each(['/donante', '/donante/invitaciones', '/donante/perfil', '/donante/historial', '/donante/solicitudes'])(
    'sin perfil, %s lleva a la pantalla única de bienvenida, sin navegación', async (path) => {
      stubDonorApi(null);
      const view = renderRoute(path);
      await settle();
      expect(view.querySelector('h1')?.textContent).toBe('Te damos la bienvenida');
      expect(navOf(view)).toBeNull();
    },
  );

  it('con perfil, muestra la navegación completa y la bienvenida ya no aplica', async () => {
    stubDonorApi();
    const view = renderRoute('/donante/bienvenida');
    await settle();
    expect(navOf(view)?.querySelectorAll('a')).toHaveLength(4);
    expect(view.querySelector('main h1')?.textContent).toBe('Mis invitaciones');
    // H-11: quien ya tenía el perfil no acaba de completarlo; no hay aviso de éxito.
    expect(view.textContent).not.toContain('Perfil completo');
  });

  // H-17: la cabecera muestra el nombre de la sesión, no un texto fijo.
  it('sin nombre en el perfil, la cabecera usa el de la sesión', async () => {
    const api = stubDonorApi();
    api.profile = { ...api.profile!, name: '' };
    const view = renderRoute('/donante/invitaciones', { ...TEST_DONOR_SESSION, displayName: 'Ana Sintética' });
    await settle();
    const header = view.querySelector('header')?.textContent;
    expect(header).toContain('Ana Sintética');
    expect(header).toContain('AS');
  });

  // R-3: el nombre de la sesión queda viejo tras el onboarding o una corrección; manda el del perfil cargado.
  it('la cabecera prefiere el nombre del perfil cargado al de la sesión', async () => {
    const api = stubDonorApi();
    api.profile = { ...api.profile!, name: 'Bea Sintética Nueva' };
    const view = renderRoute('/donante/invitaciones', { ...TEST_DONOR_SESSION, displayName: 'Ana Sintética' });
    await settle();
    const header = view.querySelector('header')?.textContent;
    expect(header).toContain('Bea Sintética Nueva');
    expect(header).not.toContain('Ana Sintética');
    expect(header).toContain('BS');
  });

  it('si no se puede consultar el perfil, el área no se abre y ofrece reintentar', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, json: async () => ({ error: { code: 'X' } }) }));
    const view = renderRoute('/donante/historial');
    await settle();
    expect(view.textContent).toContain('No pudimos cargar la información');
    expect(navOf(view)).toBeNull();
  });
});
