// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { press, settle, setupRender, type } from '../../../test/render.js';
import { registerHospitalApi } from '../../../test/hospitalApi.js';
import { renderRoute } from '../../../test/renderRoute.js';

setupRender();
const A104 = 'a1040c3d-1e2f-4a3b-8c4d-5e6f7a8b9c01';
const B087 = 'b0870e5f-3a4b-4c5d-8e6f-7a8b9c0d1e23';

function control(view: HTMLElement, label: string) {
  const element = [...view.querySelectorAll('label')].find((item) => item.textContent?.startsWith(label));
  return view.querySelector(`#${CSS.escape(element?.getAttribute('for') ?? '')}`);
}

function choose(select: Element | null, value: string) {
  if (!(select instanceof HTMLSelectElement)) throw new Error('No se encontró el select.');
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

const button = (view: HTMLElement, text: string) =>
  [...view.querySelectorAll('button')].find((item) => item.textContent === text) ?? null;

function fillNeed(view: HTMLElement) {
  choose(control(view, 'Grupo requerido'), 'O_POS');
  type(control(view, 'Meta de intenciones'), '4');
  choose(control(view, 'Sede'), '5b0a1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c21');
}

describe('HOS-02 Crear necesidad', () => {
  it('el componente es fijo y muestra los recordatorios de Penpot y la nota sobre borradores', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Crear necesidad');
    expect((control(view, 'Componente') as HTMLInputElement).readOnly).toBe(true);
    expect(view.textContent).toContain('Expresa intenciones de asistir, no unidades de sangre.');
    expect(view.textContent).toContain('Guardar borrador guarda una necesidad completa sin publicarla; no se puede editar después.');
  });

  it('valida los obligatorios y los rangos del contrato, y enfoca el primero', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    type(control(view, 'Vencimiento en horas'), '75');
    await press(button(view, 'Publicar e invitar'));
    expect(view.textContent).toContain('Selecciona el grupo requerido.');
    expect(view.textContent).toContain('Ingresa un número entero de 1 a 50 intenciones.');
    expect(view.textContent).toContain('Usa un valor de 1 a 72 horas.');
    expect(document.activeElement).toBe(control(view, 'Grupo requerido'));
  });

  it('«Guardar borrador» crea un borrador y abre su detalle con el aviso enfocado', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    await press(button(view, 'Guardar borrador'));
    expect(view.querySelector('h1')?.textContent).toMatch(/^Necesidad NEC-[0-9A-F]{4}$/);
    const live = view.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toContain('Borrador guardado');
    expect(live?.contains(document.activeElement)).toBe(true);
    expect(view.textContent).toContain('0 de 4');
  });

  it('«Publicar e invitar» la crea activa', async () => {
    const view = renderRoute('/hospital/necesidades/nueva');
    await settle();
    fillNeed(view);
    await press(button(view, 'Publicar e invitar'));
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Necesidad publicada');
    expect(button(view, 'Cancelar necesidad')).not.toBeNull();
  });
});

describe('HOS-03 Detalle de necesidad', () => {
  it('muestra el progreso y los datos de la necesidad, y enlaza a los lotes y las respuestas', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Necesidad NEC-A104');
    const bar = view.querySelector('[role="progressbar"]');
    expect(bar?.getAttribute('aria-valuenow')).toBe('2');
    expect(bar?.getAttribute('aria-valuemax')).toBe('3');
    expect(bar?.getAttribute('aria-valuetext')).toBe('2 de 3 intenciones');
    // Solo la tabla de anillos de la cobertura: no hay tabla de confirmaciones ni de respuestas en esta pantalla.
    expect(view.querySelectorAll('table')).toHaveLength(1);
    expect(view.querySelector('table caption')?.textContent).toBe('Donantes compatibles sin invitar, por distancia a la sede');
    expect(view.textContent).toContain('Lotes de invitación');
    // H-23: el componente se nombra igual en todas las vistas.
    expect(view.textContent).toContain('Glóbulos rojos (RBC)');
  });

  it('cancelar pide confirmación, mueve el foco y vuelve al botón si se desiste', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    const cancel = button(view, 'Cancelar necesidad');
    cancel?.focus();
    await press(cancel);
    expect(document.activeElement).toBe(button(view, 'Sí, cancelar necesidad'));
    await press(button(view, 'Volver'));
    expect(document.activeElement).toBe(button(view, 'Cancelar necesidad'));
  });

  it('al confirmar la cancelación cambia el estado y lo anuncia', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    await press(button(view, 'Cancelar necesidad'));
    await press(button(view, 'Sí, cancelar necesidad'));
    const live = view.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toContain('Necesidad cancelada');
    expect(live?.contains(document.activeElement)).toBe(true);
    expect(button(view, 'Cancelar necesidad')).toBeNull();
  });
});

const BORRADOR = 'ab190f6a-4b5c-4d6e-9f7a-8b9c0d1e2f34';
const api = registerHospitalApi();

describe('Lotes de invitación (reales)', () => {
  it('el detalle de la necesidad enlaza a lotes y respuestas', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}`);
    await settle();
    expect(view.querySelector(`a[href="/hospital/necesidades/${B087}/lotes"]`)).not.toBeNull();
    expect(view.querySelector(`a[href="/hospital/necesidades/${B087}/respuestas"]`)).not.toBeNull();
  });

  it('solicitar lote pide confirmación, no dispara POST sin confirmar y devuelve el foco al volver', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}/lotes`);
    await settle();
    await press(button(view, 'Solicitar lote'));
    expect(document.activeElement).toBe(button(view, 'Sí, solicitar lote'));
    expect(view.textContent).toContain('correos');
    expect(api().calls.some((call) => call.startsWith('POST'))).toBe(false);

    await press(button(view, 'Volver'));
    expect(document.activeElement).toBe(button(view, 'Solicitar lote'));
    expect(api().calls.some((call) => call.startsWith('POST'))).toBe(false);

    await press(button(view, 'Solicitar lote'));
    act(() => {
      button(view, 'Sí, solicitar lote')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.activeElement).toBe(button(view, 'Solicitar lote'));
    expect(api().calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('sin lotes muestra el estado vacío y permite solicitar uno al confirmar', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}/lotes`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Lotes de invitación');
    expect(view.textContent).toContain('Aún no hay lotes de invitación');
    expect(view.textContent).toContain('Todavía no hay lotes');
    await press(button(view, 'Solicitar lote'));
    await press(button(view, 'Sí, solicitar lote'));
    await settle();
    expect(api().calls).toContain(`POST /hospitals/me/needs/${B087}/invitation-batches`);
    expect(api().bodies[`POST /hospitals/me/needs/${B087}/invitation-batches`]).toBeUndefined();
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Lote creado: 2 invitaciones');
    const row = view.querySelector('tbody tr');
    expect(row?.textContent).toContain('2');
    expect([...view.querySelectorAll('[aria-label="Lotes de invitación"] thead th')].map((th) => th.textContent)).toEqual(['Creado', 'Invitaciones', 'Pendientes', 'Enviadas', 'Entregadas', 'Fallidas']);
  });

  it('un lote sin donantes disponibles lo dice y no promete correos', async () => {
    api().nextBatchSize = 0;
    const view = renderRoute(`/hospital/necesidades/${B087}/lotes`);
    await settle();
    await press(button(view, 'Solicitar lote'));
    await press(button(view, 'Sí, solicitar lote'));
    await settle();
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('No se envió ningún correo. Crea una necesidad nueva con un radio mayor o prueba más tarde.');
    // H-18: un lote vacío no es un éxito.
    expect(view.querySelector('[aria-live="polite"]')?.textContent).not.toContain('Acción completada');
  });

  it('un único correo en cola se muestra en singular al solicitar el lote', async () => {
    api().nextBatchSize = 1;
    const view = renderRoute(`/hospital/necesidades/${B087}/lotes`);
    await settle();
    await press(button(view, 'Solicitar lote'));
    await press(button(view, 'Sí, solicitar lote'));
    await settle();
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Lote creado: 1 invitación');
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('1 correo en cola de envío.');
  });

  it('una necesidad que no está activa no admite lotes', async () => {
    const view = renderRoute(`/hospital/necesidades/${BORRADOR}/lotes`);
    await settle();
    expect(view.textContent).toContain('Solo una necesidad activa admite nuevos lotes');
    await press(button(view, 'Solicitar lote'));
    expect(button(view, 'Sí, solicitar lote')).toBeNull();
    expect(api().calls.filter((call) => call.startsWith('POST'))).toEqual([]);
  });

  it('un conflicto al solicitar el lote avisa que no se guardó', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}/lotes`);
    await settle();
    api().writeStatus = 409;
    await press(button(view, 'Solicitar lote'));
    await press(button(view, 'Sí, solicitar lote'));
    await settle();
    expect(view.querySelector('main [role="alert"]')?.textContent).toContain('no se guardó');
  });
});

describe('Respuestas (reales)', () => {
  it('las confirmadas muestran nombre y grupo declarado; las demás, solo código y estado', async () => {
    api().responses = [
      { needDonorCode: 'ABCDEFGHJK', donorName: 'Persona Confirmada', declaredBloodType: 'O_POS', response: 'confirmada', responseRecordedAt: '2026-09-25T13:32:00Z' },
      { needDonorCode: 'MNPQRSTVWX', validity: 'activa', delivery: 'entregada', response: 'sin_respuesta' },
      { needDonorCode: 'ZZZZZZZZZZ', validity: 'activa', delivery: 'enviada', response: 'rechazada' },
    ];
    const view = renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    const rows = [...view.querySelectorAll('main ul.divide-y > li')].map((li) => li.textContent ?? '');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Persona Confirmada');
    expect(rows[0]).toContain('Grupo declarado');
    expect(rows[0]).toContain('Intención confirmada');
    expect(rows[1]).toContain('MNPQRSTVWX');
    expect(rows[1]).toContain('Sin respuesta');
    expect(rows[1]).not.toMatch(/Grupo|@/);
    expect(rows[2]).toContain('No podrá asistir');
    expect(rows[2]).not.toMatch(/Grupo|@/);
    expect(view.textContent).toContain('1 intención confirmada');
    expect(view.textContent).toContain('no confirma aptitud');
  });

  it('sin invitaciones muestra el estado vacío', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    expect(view.textContent).toContain('Aún no hay respuestas');
    expect(view.textContent).toContain('Todavía no hay invitaciones');
  });

  it('un campo de más en una respuesta (p. ej. un correo) hace fallar la lectura: nunca se pinta', async () => {
    api().responses = [{ needDonorCode: 'ABCDEFGHJK', validity: 'activa', delivery: 'entregada', response: 'sin_respuesta', email: 'x@example.test' } as never];
    const view = renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    expect(view.textContent).not.toContain('x@example.test');
    expect(view.querySelector('main [role="alert"]')).not.toBeNull();
  });
});

describe('Cobertura agregada en la necesidad', () => {
  const GOAL_REACHED = '02210d4e-2f3a-4b4c-9d5e-6f7a8b9c0d12'; // meta_alcanzada: ya no admite lotes ni cobertura

  it('una necesidad activa pide y muestra la cobertura', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    expect(view.textContent).toContain('Cobertura de donantes compatibles');
    expect(api().calls).toContain(`GET /hospitals/me/needs/${A104}/coverage`);
    expect(view.textContent).toContain('Al menos 5 donantes compatibles sin invitar dentro de 10 km');
  });

  it('una necesidad con la meta alcanzada no la pide', async () => {
    const view = renderRoute(`/hospital/necesidades/${GOAL_REACHED}`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toMatch(/^Necesidad NEC-/);
    expect(view.textContent).not.toContain('Cobertura de donantes compatibles');
    expect(api().calls.some((call) => call.endsWith('/coverage'))).toBe(false);
  });

  it('si la respuesta de cobertura es inválida, no se pinta nada a medias y el resto de la necesidad sigue disponible', async () => {
    (api().coverage as unknown as Record<string, unknown>).donors = [];
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Necesidad NEC-A104');
    expect(view.querySelector('.leaflet-container')).toBeNull();
    expect(button(view, 'Cancelar necesidad')).not.toBeNull();
  });

  it('la pantalla de lotes de una necesidad activa muestra la cobertura bajo la lista', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}/lotes`);
    await settle();
    expect(view.textContent).toContain('Cobertura de donantes compatibles');
  });
});
