// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { press, settle, setupRender } from '../../../test/render.js';
import { registerSuperadminApi } from '../../../test/superadminApi.js';
import { renderRoute } from '../../../test/renderRoute.js';

setupRender();
const api = registerSuperadminApi();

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

describe('SA-07 Auditoría', () => {
  it('lista eventos con fecha en hora de Lima y solo códigos opacos', async () => {
    const view = renderRoute('/superadmin/auditoria');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Auditoría minimizada');
    const first = view.querySelector('tbody tr');
    expect(first?.textContent).toContain('24 sep 2026, 11:12 · Lima, UTC−5');
    expect(first?.textContent).toContain('ACT-81F2');
    expect(view.querySelector('tbody')?.textContent).not.toMatch(/@|example\.test/);
  });

  // H-19: lo más reciente primero (aunque el backend entregue en orden ascendente) y eventos legibles.
  it('ordena del más reciente al más antiguo y muestra el evento legible', async () => {
    api().auditEvents.reverse();
    const view = renderRoute('/superadmin/auditoria');
    await settle();
    const first = view.querySelector('tbody tr');
    expect(first?.textContent).toContain('24 sep 2026, 11:12 · Lima, UTC−5');
    expect(first?.textContent).toContain('Solicitud · consultada');
    expect(first?.textContent).not.toContain('solicitud.consultada');
  });

  it('filtra por resultado, anuncia el total y limpia los filtros', async () => {
    const view = renderRoute('/superadmin/auditoria');
    await settle();
    choose(control(view, 'Resultado'), 'denegado');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(view.querySelector('p[aria-live="polite"]')?.textContent).toBe('1 evento');
    expect(view.querySelector('tbody')?.textContent).toContain('Sin step-up reciente.');
    await press(button(view, 'Limpiar filtros'));
    expect(view.querySelectorAll('tbody tr')).toHaveLength(5);
  });

  it('las acciones del superadmin quedan auditadas sin valores', async () => {
    const view = renderRoute('/superadmin/sedes');
    await settle();
    await press([...view.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Aprobar')) ?? null);
    await press(view.querySelector('nav a[href="/superadmin/auditoria"]'));
    const first = view.querySelector('tbody tr');
    expect(first?.textContent).toContain('Sede · aprobada');
    expect(first?.textContent).toContain('SED-B4D2');
    expect(first?.textContent).not.toContain('Villa El Salvador');
  });

  it('el filtro de evento ofrece los eventos presentes', async () => {
    const view = renderRoute('/superadmin/auditoria');
    await settle();
    const options = [...(control(view, 'Evento') as HTMLSelectElement).options].map((option) => option.value);
    expect(options).toContain('lote.creado');
    choose(control(view, 'Evento'), 'lote.creado');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('muestra los eventos por páginas de 50 con «Mostrar más» (B6)', async () => {
    const base = api().auditEvents[0]!;
    api().auditEvents = Array.from({ length: 120 }, (_, index) => ({ ...base, eventId: `evt-${index}` }));
    const view = renderRoute('/superadmin/auditoria');
    await settle();
    expect(view.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(view.querySelector('p[aria-live="polite"]')?.textContent).toBe('Mostrando 50 de 120 eventos');
    await press(button(view, 'Mostrar 50 más'));
    expect(view.querySelectorAll('tbody tr')).toHaveLength(100);
    await press(button(view, 'Mostrar 20 más'));
    expect(view.querySelectorAll('tbody tr')).toHaveLength(120);
    expect(button(view, 'Mostrar 20 más')).toBeNull();
    expect(view.querySelector('p[aria-live="polite"]')?.textContent).toBe('120 eventos');
  });
});
