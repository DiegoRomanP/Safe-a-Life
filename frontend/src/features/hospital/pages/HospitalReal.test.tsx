// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { click, press, settle, setupRender, type } from '../../../test/render.js';
import { registerHospitalApi } from '../../../test/hospitalApi.js';
import { renderRoute } from '../../../test/renderRoute.js';

setupRender();
const api = registerHospitalApi();

const A104 = 'a1040c3d-1e2f-4a3b-8c4d-5e6f7a8b9c01';
const SAN_BORJA = '5b0a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c21';
const button = (view: HTMLElement, text: string) => [...view.querySelectorAll('button')].find((item) => item.textContent === text) ?? null;
const alerts = (view: HTMLElement) => view.querySelector('[aria-live="assertive"]')?.textContent ?? '';
const control = (view: HTMLElement, label: string) => {
  const element = [...view.querySelectorAll('label')].find((item) => item.textContent?.startsWith(label));
  return view.querySelector(`#${CSS.escape(element?.getAttribute('for') ?? '')}`);
};
function choose(select: Element | null, value: string) {
  if (!(select instanceof HTMLSelectElement)) throw new Error('No se encontró el select.');
  act(() => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); });
}
function fillNeed(view: HTMLElement) {
  choose(control(view, 'Grupo requerido'), 'O_POS');
  type(control(view, 'Meta de intenciones'), '4');
  choose(control(view, 'Sede'), SAN_BORJA);
}

describe('Hospital contra el backend', () => {
  it('pide sedes, necesidades y altas al backend', async () => {
    renderRoute('/hospital');
    await settle();
    expect(api().calls).toEqual(expect.arrayContaining(['GET /hospitals/me/sites', 'GET /hospitals/me/needs', 'GET /hospitals/me/assisted-signups']));
  });

  it('un 403 en toda el área (membresía no activa) se trata como «sin acceso», no como lista vacía', async () => {
    api().forbidden = true;
    const view = renderRoute('/hospital/necesidades');
    await settle();
    expect(view.textContent).toContain('Sin acceso');
    expect(view.querySelector('table')).toBeNull();
    expect(view.textContent).not.toContain('Necesidades activas');
  });

  it('si el backend falla al cargar muestra el error con reintento y no pinta datos a medias', async () => {
    api().readStatus = 503;
    const view = renderRoute('/hospital/necesidades');
    await settle();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('No pudimos cargar la información');
    api().readStatus = null;
    await press(button(view, 'Reintentar'));
    expect(view.querySelector('h1')?.textContent).toBe('Necesidades');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(api().needs.length);
  });

  it('crear envía un cuerpo cerrado: sin hospital, estado ni propietario, con Idempotency-Key', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    await press(button(view, 'Guardar borrador'));
    const [body] = api().bodies['POST /hospitals/me/needs']!;
    expect(Object.keys(body as object).sort()).toEqual(['component', 'expiresInHours', 'radiusKm', 'requiredBloodType', 'siteId', 'targetConfirmations', 'urgency']);
    expect(api().needs[0]?.status).toBe('borrador');
  });

  it('«Publicar e invitar» hace POST, PATCH y POST del lote, cada uno con su petición, y cuenta las invitaciones', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    await press(button(view, 'Publicar e invitar'));
    const id = api().needs[0]!.needId;
    const writes = api().calls.filter((call) => !call.startsWith('GET'));
    expect(writes.slice(0, 3)).toEqual(['POST /hospitals/me/needs', `PATCH /hospitals/me/needs/${id}`, `POST /hospitals/me/needs/${id}/invitation-batches`]);
    expect(api().needs[0]?.status).toBe('activa');
    expect(api().batches).toHaveLength(1);
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('2 invitaciones creadas y 2 correos en cola de envío.');
  });

  it('un solo envío usa singular en la necesidad y en el correo en cola', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    api().nextBatchSize = 1;
    await press(button(view, 'Publicar e invitar'));
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('1 invitación creada y 1 correo en cola de envío.');
  });

  it('si el lote falla, la necesidad queda activa, no se anuncia ningún envío y se explica cómo pedirlo', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    api().batchStatus = 409;
    await press(button(view, 'Publicar e invitar'));
    expect(api().needs[0]?.status).toBe('activa');
    expect(api().batches).toHaveLength(0);
    expect(alerts(view)).toContain('se activó, pero no se pudo solicitar el lote de invitaciones');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('No se pudo solicitar el lote de invitaciones');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).not.toMatch(/correos en cola/);
  });

  it('sin donantes compatibles lo dice y no promete correos', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    api().nextBatchSize = 0;
    await press(button(view, 'Publicar e invitar'));
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('No había donantes compatibles disponibles: no se envió ningún correo.');
  });

  it('publicar desde el detalle de un borrador pide confirmación, no publica sin confirmar y activa al confirmar', async () => {
    const draft = api().needs.find((need) => need.status === 'borrador')!;
    const view = renderRoute(`/hospital/necesidades/${draft.needId}`);
    await settle();
    await press(button(view, 'Publicar e invitar'));
    expect(document.activeElement).toBe(button(view, 'Sí, publicar e invitar'));
    expect(view.textContent).toContain('correos');
    expect(api().calls.some((call) => !call.startsWith('GET'))).toBe(false);

    await press(button(view, 'Volver'));
    expect(document.activeElement).toBe(button(view, 'Publicar e invitar'));
    expect(api().calls.some((call) => !call.startsWith('GET'))).toBe(false);

    await press(button(view, 'Publicar e invitar'));
    await press(button(view, 'Sí, publicar e invitar'));
    expect(api().calls).toContain(`PATCH /hospitals/me/needs/${draft.needId}`);
    expect(api().calls).toContain(`POST /hospitals/me/needs/${draft.needId}/invitation-batches`);
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Necesidad publicada');
  });

  it('permite cancelar un borrador activo desde su detalle', async () => {
    const draft = api().needs.find((need) => need.status === 'borrador')!;
    const view = renderRoute(`/hospital/necesidades/${draft.needId}`);
    await settle();
    await press(button(view, 'Cancelar necesidad'));
    expect(document.activeElement).toBe(button(view, 'Sí, cancelar necesidad'));
    await press(button(view, 'Sí, cancelar necesidad'));
    expect(api().calls).toContain(`PATCH /hospitals/me/needs/${draft.needId}`);
    expect(api().needs.find((need) => need.needId === draft.needId)?.status).toBe('cancelada');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Necesidad cancelada');
    expect(button(view, 'Cancelar necesidad')).toBeNull();
    expect(button(view, 'Publicar e invitar')).toBeNull();
  });

  it('permite cancelar un borrador vencido desde su detalle y no permite publicarlo', async () => {
    const draft = api().needs.find((need) => need.status === 'borrador')!;
    draft.status = 'vencida';
    const view = renderRoute(`/hospital/necesidades/${draft.needId}`);
    await settle();
    expect(button(view, 'Publicar e invitar')).toBeNull();
    await press(button(view, 'Cancelar necesidad'));
    expect(document.activeElement).toBe(button(view, 'Sí, cancelar necesidad'));
    await press(button(view, 'Sí, cancelar necesidad'));
    expect(api().calls).toContain(`PATCH /hospitals/me/needs/${draft.needId}`);
    expect(api().needs.find((need) => need.needId === draft.needId)?.status).toBe('cancelada');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Necesidad cancelada');
    expect(button(view, 'Cancelar necesidad')).toBeNull();
  });

  it('si una necesidad vencida devuelve 409 al cancelar muestra el aviso de error sin pasar a cancelada', async () => {
    const need = api().needs.find((item) => item.needId === A104)!;
    need.status = 'vencida';
    api().transitionStatus = 409;
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    await press(button(view, 'Cancelar necesidad'));
    await press(button(view, 'Sí, cancelar necesidad'));
    expect(alerts(view)).toContain('El servidor no pudo aplicar el cambio');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).not.toContain('Necesidad cancelada');
    expect(api().needs.find((item) => item.needId === A104)?.status).toBe('vencida');
  });

  it('mientras la confirmación de publicar está pendiente deshabilita botones y evita doble envío', async () => {
    const draft = api().needs.find((need) => need.status === 'borrador')!;
    const view = renderRoute(`/hospital/necesidades/${draft.needId}`);
    await settle();

    const baseFetch = globalThis.fetch;
    let patchRequests = 0;
    let releasePatch!: () => void;
    const patchGate = new Promise<void>((resolve) => {
      releasePatch = resolve;
    });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'PATCH') {
        patchRequests += 1;
        await patchGate;
      }
      return baseFetch(input, init);
    });

    await press(button(view, 'Publicar e invitar'));
    const confirmBtn = button(view, 'Sí, publicar e invitar');
    const cancelBtn = button(view, 'Volver');
    click(confirmBtn);
    expect(confirmBtn?.getAttribute('aria-disabled')).toBe('true');
    expect(confirmBtn?.getAttribute('aria-busy')).toBe('true');
    expect(cancelBtn?.getAttribute('aria-disabled')).toBe('true');
    click(confirmBtn);
    expect(patchRequests).toBe(1);

    await act(async () => {
      releasePatch();
    });
    await settle();
    expect(api().calls.filter((call) => call === `PATCH /hospitals/me/needs/${draft.needId}`)).toHaveLength(1);
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Necesidad publicada');
  });

  it('«Guardar borrador» no pide ningún lote', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    await press(button(view, 'Guardar borrador'));
    expect(api().calls.some((call) => call.startsWith('POST') && call.endsWith('/invitation-batches'))).toBe(false);
  });

  it('si la activación falla, el borrador queda creado, se abre su detalle y se explica qué pasó', async () => {
    api().transitionStatus = 409;
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    await press(button(view, 'Publicar e invitar'));
    expect(api().needs[0]?.status).toBe('borrador');
    expect(api().batches).toHaveLength(0);
    expect(view.querySelector('h1')?.textContent).toMatch(/^Necesidad NEC-/);
    expect(alerts(view)).toContain('se creó como borrador, pero no se pudo activar');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Borrador guardado');
  });

  it('un error de una pantalla no reaparece en otra al navegar', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    api().needs.find((need) => need.needId === A104)!.status = 'cerrada';
    await press(button(view, 'Cancelar necesidad'));
    await press(button(view, 'Sí, cancelar necesidad'));
    expect(alerts(view)).toContain('El servidor no pudo aplicar el cambio');
    await press(view.querySelector('nav a[href="/hospital/altas"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Altas asistidas');
    expect(alerts(view)).toBe('');
  });

  it('una sede rechazada por el servidor (422) se anuncia y no navega', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    api().sites = [];
    await press(button(view, 'Guardar borrador'));
    expect(alerts(view)).toContain('El servidor rechazó los datos');
    expect(view.querySelector('h1')?.textContent).toBe('Crear necesidad');
  });

  it('un conflicto al cancelar (409) lo dice, no anuncia éxito y refresca el estado', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    // Otro dispositivo la cerró antes: cancelar una cerrada es 409.
    api().needs.find((need) => need.needId === A104)!.status = 'cerrada';
    await press(button(view, 'Cancelar necesidad'));
    await press(button(view, 'Sí, cancelar necesidad'));
    expect(alerts(view)).toContain('El servidor no pudo aplicar el cambio');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).not.toContain('Necesidad cancelada');
    expect(button(view, 'Cancelar necesidad')).toBeNull();
  });

  it('reenviar un enlace recarga la lista (el backend responde 202 neutro sin el alta)', async () => {
    const view = renderRoute('/hospital/altas');
    await settle();
    const before = api().calls.filter((call) => call === 'GET /hospitals/me/assisted-signups').length;
    await press([...view.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Reenviar enlace')) ?? null);
    expect(api().calls.some((call) => call.endsWith('/activation-links'))).toBe(true);
    expect(api().calls.filter((call) => call === 'GET /hospitals/me/assisted-signups').length).toBe(before + 1);
  });
});
