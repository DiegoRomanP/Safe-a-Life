// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { click, settle, setupRender, type } from '../../../test/render.js';
import { renderRoute } from '../../../test/renderRoute.js';

setupRender();

const TOKEN = 'tok_sintetico_'.padEnd(45, 'x');

describe('AUTH-03 Reclamar cuenta asistida', () => {
  it('sin token muestra la guía informativa y salidas reales sin «Enlace no disponible»', () => {
    const view = renderRoute('/activar-cuenta');
    expect(view.querySelector('h1')?.textContent).toBe('Activa tu cuenta con el enlace del hospital');
    expect(view.textContent).toContain('Activación por correo');
    expect(view.querySelector('.bg-danger-soft')).toBeNull();
    expect(view.textContent).not.toContain('Enlace no disponible');
    expect(view.textContent).toContain('24 horas');
    expect(view.textContent).toContain('una sola vez');
    expect(view.textContent).toContain('hospital');
    expect(view.querySelector('main a[href="/ingresar"]')?.textContent).toBe('Ya activé mi cuenta: Ingresar');
    expect(view.querySelector('main a[href="/"]')?.textContent).toBe('Volver a inicio');
  });

  it('con fragmento malformado muestra el estado inválido propio', () => {
    const view = renderRoute('/activar-cuenta#invalido');
    expect(view.querySelector('h1')?.textContent).toBe('Enlace no disponible');
    expect(view.textContent).toContain('Revisa que hayas abierto el enlace completo del correo o pide uno nuevo al hospital.');
    expect(view.querySelector('main a[href="/"]')?.textContent).toBe('Volver a inicio');
  });

  it('con token muestra la invitación válida con plazo de 24 h y nunca pinta el token', () => {
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    expect(view.querySelector('h1')?.textContent).toBe('Puedes reclamar la cuenta asistida');
    expect(view.textContent).toContain('Este enlace vence en 24 h y sirve una sola vez.');
    expect(view.innerHTML).not.toContain(TOKEN);
  });

  it('«Continuar y crear contraseña» lleva al formulario y enfoca su título', () => {
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    const next = [...view.querySelectorAll('button')].find((b) => b.textContent === 'Continuar y crear contraseña');
    click(next ?? null);
    const heading = view.querySelector('h1');
    expect(heading?.textContent).toBe('Crea tu contraseña');
    expect(document.activeElement).toBe(heading);
    expect(view.querySelector('input[type="password"]')?.getAttribute('autocomplete')).toBe('new-password');
  });

  function stubClaim(status: number, requests: Array<{ url: string; init?: RequestInit }> = []) {
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      return { ok: status < 300, status, json: async () => (status < 300 ? { data: { status: 'reclamada_incompleta', emailVerified: true } } : { error: { code: 'X' } }) };
    });
    return requests;
  }

  function openPasswordStep(view: Element) {
    click([...view.querySelectorAll('button')].find((b) => b.textContent === 'Continuar y crear contraseña') ?? null);
    return view.querySelector('input[type="password"]');
  }

  it('valida la contraseña antes de enviar', () => {
    const requests = stubClaim(201);
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    type(openPasswordStep(view), 'corta');
    click(view.querySelector('button[type="submit"]'));
    expect(view.textContent).toContain('al menos 12 caracteres');
    expect(requests.filter(({ init }) => init?.method === 'POST')).toEqual([]);
  });

  it('reclama la cuenta con un POST al enlace (sin pintar el token) y lleva a ingresar', async () => {
    const requests = stubClaim(201);
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    type(openPasswordStep(view), 'clave-de-demo-larga');
    click(view.querySelector('button[type="submit"]'));
    await settle();

    // La vista previa (GET) no consume el enlace; el único POST es el reclamo.
    const posts = requests.filter(({ init }) => init?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url).toBe(`/api/v1/assisted-activation-actions/${TOKEN}/claim`);
    expect(JSON.parse(String(posts[0]?.init?.body))).toEqual({ password: 'clave-de-demo-larga' });
    expect(view.querySelector('h1')?.textContent).toBe('Cuenta activada');
    expect(view.querySelector('a[href="/ingresar"]')).not.toBeNull();
    expect(view.innerHTML).not.toContain(TOKEN);
  });

  it.each([
    [410, 'Enlace vencido', 'cada enlace vence en 24 horas'],
    [404, 'Enlace no disponible', 'Revisa que hayas abierto el enlace completo del correo o pide uno nuevo al hospital.'],
  ])('un %i muestra «%s»', async (status, title, detail) => {
    stubClaim(status);
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    type(openPasswordStep(view), 'clave-de-demo-larga');
    click(view.querySelector('button[type="submit"]'));
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe(title);
    expect(view.textContent).toContain(detail);
  });

  // H-09: un enlace ya usado se detecta al abrirlo (getAssistedActivationPreview), no al reclamar.
  it('la vista previa (GET) de un enlace usado o vencido lo muestra sin pulsar nada', async () => {
    const requests = stubClaim(410);
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    await settle();
    expect(requests.map(({ url, init }) => [url, init?.method ?? 'GET'])).toEqual([[`/api/v1/assisted-activation-actions/${TOKEN}`, 'GET']]);
    expect(view.querySelector('h1')?.textContent).toBe('Enlace vencido');
    expect(view.textContent).toContain('cada enlace vence en 24 horas');
  });

  it('una contraseña rechazada (422) pide otra y conserva el formulario', async () => {
    stubClaim(422);
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    type(openPasswordStep(view), 'clave-de-demo-larga');
    click(view.querySelector('button[type="submit"]'));
    await settle();
    expect(view.textContent).toContain('Elige otra contraseña');
    expect(view.querySelector('h1')?.textContent).toBe('Crea tu contraseña');
  });

  it('en desarrollo, el selector permite ver los demás estados', () => {
    const view = renderRoute(`/activar-cuenta#${TOKEN}`);
    click(view.querySelector('input[value="expired"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Enlace vencido');
    expect(view.textContent).toContain('cada enlace vence en 24 horas');

    click(view.querySelector('input[value="used"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Enlace ya utilizado');
    expect(view.textContent).toContain('pide al hospital un enlace nuevo');
    expect(view.querySelector('a[href="/ingresar"]')).not.toBeNull();

    click(view.querySelector('input[value="invalid"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Enlace no disponible');
    expect(view.textContent).toContain('Revisa que hayas abierto el enlace completo del correo o pide uno nuevo al hospital.');
  });

  it('en desarrollo sin token, el selector empieza sin estado marcado y permite previsualizar estados', () => {
    const view = renderRoute('/activar-cuenta');
    expect(view.querySelector('input[name="estado-enlace"]:checked')).toBeNull();
    expect(view.querySelector('h1')?.textContent).toBe('Activa tu cuenta con el enlace del hospital');
    click(view.querySelector('input[value="used"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Enlace ya utilizado');
  });
});
