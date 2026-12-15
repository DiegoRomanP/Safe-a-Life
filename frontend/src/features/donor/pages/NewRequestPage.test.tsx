// @vitest-environment jsdom
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../../../app/routes.js';
import { click, settle, render, setupRender, type } from '../../../test/render.js';
import { renderRoute } from '../../../test/renderRoute.js';
import { stubDonorApi } from '../../../test/donorApi.js';

setupRender();
// El perfil es real: un backend en memoria responde sus tres operaciones.
beforeEach(() => { stubDonorApi(); });

function control(view: HTMLElement, label: string) {
  const element = [...view.querySelectorAll('label')].find((item) => item.textContent?.startsWith(label));
  return view.querySelector(`#${CSS.escape(element?.getAttribute('for') ?? '')}`);
}

const submit = (view: HTMLElement) => click(view.querySelector('button[type="submit"]'));

describe('DON-05 Nueva solicitud', () => {
  it('ofrece los tres tipos de Penpot como opciones', async () => {
    const view = renderRoute('/donante/solicitudes/nueva');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Nueva solicitud');
    const options = [...view.querySelectorAll('input[name="tipo-solicitud"]')] as HTMLInputElement[];
    expect(options.map((input) => input.value)).toEqual(['correccion', 'correo', 'eliminacion']);
    expect(options[0]?.checked).toBe(true);
  });

  it('una corrección sin cambios pide al menos un valor nuevo', async () => {
    const view = renderRoute('/donante/solicitudes/nueva');
    await settle();
    submit(view);
    expect(view.textContent).toContain('Indica un nombre o un grupo nuevo.');
    expect(document.activeElement).toBe(control(view, 'Nombre nuevo'));
  });

  it('el cambio de correo valida el correo nuevo', async () => {
    const view = renderRoute('/donante/solicitudes/nueva');
    await settle();
    click(view.querySelector('input[value="correo"]'));
    await settle();
    type(control(view, 'Correo nuevo'), 'sin-arroba');
    submit(view);
    expect(view.textContent).toContain('Ingresa un correo válido.');
  });

  it('la eliminación exige confirmar antes de enviar', async () => {
    const view = renderRoute('/donante/solicitudes/nueva');
    await settle();
    click(view.querySelector('input[value="eliminacion"]'));
    await settle();
    submit(view);
    const checkbox = view.querySelector('input[type="checkbox"]');
    expect(checkbox?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(checkbox);
  });

  it('al enviar vuelve a Mis solicitudes, enfoca el aviso y lista la nueva solicitud primero', async () => {
    const view = renderRoute('/donante/solicitudes/nueva');
    await settle();
    type(control(view, 'Nombre nuevo'), 'Persona Demo');
    submit(view);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Mis solicitudes');
    const live = view.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toMatch(/Solicitud SOL-[0-9A-F]{4} enviada/);
    expect(live?.contains(document.activeElement)).toBe(true);
    const first = view.querySelector('tbody tr');
    expect(first?.textContent).toContain('Corrección de nombre');
    expect(first?.textContent).toContain('Pendiente');
  });

  // H-14 (texto): el único 409 de createOwnCorrectionRequest es «ya hay una solicitud abierta de ese tipo».
  it('un 409 explica que ya hay una solicitud abierta de este tipo, no un conflicto concurrente', async () => {
    stubDonorApi().writeStatus = 409;
    const view = renderRoute('/donante/solicitudes/nueva');
    await settle();
    type(control(view, 'Nombre nuevo'), 'Persona Demo');
    submit(view);
    await settle();
    expect(view.textContent).toContain('Ya tienes una solicitud abierta de este tipo');
    expect(view.textContent).not.toContain('Conflicto concurrente');
    expect(view.querySelector('[role="alert"] a')?.getAttribute('href')).toBe('/donante/solicitudes');
  });

  it('un tipo desconocido en el estado de navegación vuelve a la corrección', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: [{ pathname: '/donante/solicitudes/nueva', state: { kind: 'otro' } }],
    });
    const view = render(<RouterProvider router={router} />);
    await settle();
    expect((view.querySelector('input[value="correccion"]') as HTMLInputElement).checked).toBe(true);
  });

  it('el perfil abre la solicitud con el tipo ya elegido', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    const link = [...view.querySelectorAll('main a')].find((a) => a.textContent?.includes('eliminar mis datos'));
    click(link ?? null);
    await settle();
    expect((view.querySelector('input[value="eliminacion"]') as HTMLInputElement).checked).toBe(true);
  });
});
