// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { press, settle, setupRender, type } from '../../../test/render.js';
import { registerSuperadminApi } from '../../../test/superadminApi.js';
import { renderRoute } from '../../../test/renderRoute.js';

setupRender();
const api = registerSuperadminApi();

const CORRECTION = '7f21a8b3-4e5f-4a71-9c23-3d4e5f6a7b84';
const DELETION = '91a2c3d4-5e6f-4a7b-8c9d-0e1f2a3b4c01';
const COMPLETED = '2a09b9c4-5f6a-4b82-8d34-4e5f6a7b8c95';

function control(view: HTMLElement, label: string) {
  const element = [...view.querySelectorAll('label')].find((item) => item.textContent?.startsWith(label));
  return view.querySelector(`#${CSS.escape(element?.getAttribute('for') ?? '')}`);
}

const button = (view: HTMLElement, text: string) =>
  [...view.querySelectorAll('button')].find((item) => item.textContent === text) ?? null;

const choice = (view: HTMLElement, value: 'aprobada' | 'rechazada') =>
  view.querySelector(`input[type="radio"][name="decision"][value="${value}"]`);

async function stepUp(view: HTMLElement) {
  type(control(view, 'Código de 6 dígitos'), '123456');
  await press(button(view, 'Verificar y continuar'));
}

const live = (view: HTMLElement) => view.querySelector('[aria-live="polite"]')?.textContent ?? '';

describe('SA-05 Solicitudes', () => {
  it('la lista muestra solo metadatos y enlaza al detalle', async () => {
    const view = renderRoute('/superadmin/solicitudes');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Solicitudes');
    const first = view.querySelector('tbody tr');
    expect(first?.querySelector('a')?.textContent).toBe('SOL-91A2');
    expect(first?.textContent).toContain('Eliminación de datos');
    // H-23: el mismo nombre que ve el donante («Cambio de correo»).
    expect(view.querySelector('tbody')?.textContent).toContain('Cambio de correo');
  });

  it('ver datos exige motivo y step-up, y muestra solo los campos pedidos', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${CORRECTION}`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Solicitud SOL-7F21');
    expect(view.textContent).not.toContain('A−');
    await press(button(view, 'Ver datos de la solicitud'));
    expect(view.textContent).toContain('Indica el motivo de la consulta.');
    expect(document.activeElement).toBe(view.querySelector('#acceso-motivo'));
    expect(view.querySelector('#step-up-titulo')).toBeNull();
    type(view.querySelector('#acceso-motivo'), 'Revisar la corrección pedida.');
    await press(button(view, 'Ver datos de la solicitud'));
    const code = control(view, 'Código de 6 dígitos');
    expect(code?.getAttribute('aria-describedby')).toContain('step-up-proposito');
    await stepUp(view);
    expect([...view.querySelectorAll('tbody tr')].map((row) => row.textContent)).toEqual(['Grupo declaradoA+A−']);
    expect(live(view)).toContain('Acceso contextual concedido');
  });

  it('decidir exige motivo; ejecutar una aprobada exige motivo y step-up', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${CORRECTION}`);
    await settle();
    await press(choice(view, 'aprobada'));
    await press(button(view, 'Registrar decisión'));
    expect(view.textContent).toContain('Indica el motivo de la decisión.');
    type(control(view, 'Motivo de la decisión'), 'Corrección documentada.');
    await press(button(view, 'Registrar decisión'));
    expect(live(view)).toContain('SOL-7F21 aprobada');
    expect(view.textContent).toContain('Esta solicitud ya no requiere consultar datos personales.');
    await press(button(view, 'Ejecutar solicitud'));
    expect(view.textContent).toContain('Indica el motivo de la ejecución.');
    type(control(view, 'Motivo de la ejecución'), 'Aplicar la corrección aprobada.');
    await press(button(view, 'Ejecutar solicitud'));
    await stepUp(view);
    expect(live(view)).toContain('SOL-7F21 ejecutada');
    expect(view.querySelector('h1')?.parentElement?.textContent).toContain('Completada');
  });

  // H-15: si la ejecución sigue en curso, el aviso no dice «completada».
  it('una ejecución que sigue en curso no se anuncia como completada', async () => {
    api().executionStatus = 'en_ejecucion';
    const view = renderRoute(`/superadmin/solicitudes/${CORRECTION}`);
    await settle();
    await press(choice(view, 'aprobada'));
    type(control(view, 'Motivo de la decisión'), 'Corrección documentada.');
    await press(button(view, 'Registrar decisión'));
    type(control(view, 'Motivo de la ejecución'), 'Aplicar la corrección aprobada.');
    await press(button(view, 'Ejecutar solicitud'));
    await stepUp(view);
    expect(live(view)).not.toContain('quedó completada');
    expect(live(view)).toContain('en curso');
    expect(view.querySelector('h1')?.parentElement?.textContent).toContain('En ejecución');
  });

  // R-1: la RPC puede responder 200 con la solicitud «fallida»: se avisa como error, no como éxito ni «en ejecución».
  it('una ejecución que termina fallida se anuncia como error', async () => {
    api().executionStatus = 'fallida';
    const view = renderRoute(`/superadmin/solicitudes/${CORRECTION}`);
    await settle();
    await press(choice(view, 'aprobada'));
    type(control(view, 'Motivo de la decisión'), 'Corrección documentada.');
    await press(button(view, 'Registrar decisión'));
    type(control(view, 'Motivo de la ejecución'), 'Aplicar la corrección aprobada.');
    await press(button(view, 'Ejecutar solicitud'));
    await stepUp(view);
    expect(live(view)).not.toContain('Acción completada');
    expect(view.querySelector('main [role="alert"]')?.textContent).toContain('SOL-7F21 no se pudo ejecutar');
  });

  it('enviar el formulario sin elegir decisión no aprueba (Enter en el motivo)', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${CORRECTION}`);
    await settle();
    // Un solo botón de envío y sin valor: el envío implícito no elige nada.
    const submits = view.querySelectorAll('form button[type="submit"]');
    expect([...submits].map((item) => item.textContent)).toContain('Registrar decisión');
    expect(button(view, 'Registrar decisión')?.hasAttribute('value')).toBe(false);
    expect(button(view, 'Aprobar')).toBeNull();
    const reason = control(view, 'Motivo de la decisión');
    type(reason, 'Corrección documentada.');
    // Enter en un campo hace un envío implícito del formulario: se simula igual.
    act(() => {
      (reason as HTMLInputElement).form?.requestSubmit();
    });
    expect(view.textContent).toContain('Elige si apruebas o rechazas la solicitud.');
    expect(document.activeElement).toBe(choice(view, 'aprobada'));
    expect(choice(view, 'aprobada')?.getAttribute('aria-describedby')).toBe('decision-eleccion-error');
    expect(live(view)).not.toContain('aprobada');
    expect(view.querySelector('h1')?.parentElement?.textContent).toContain('Pendiente');
  });

  it('una corrección de grupo avisa que aprobar no verifica el grupo', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${CORRECTION}`);
    await settle();
    expect(view.textContent).toContain('no constituye verificación de grupo');
  });

  it('una solicitud terminal no ofrece consultar datos', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${COMPLETED}`);
    await settle();
    expect(view.textContent).toContain('Esta solicitud ya no requiere consultar datos personales.');
    expect(button(view, 'Ver datos de la solicitud')).toBeNull();
  });

  it('una eliminación pendiente no ofrece ver datos personales', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${DELETION}`);
    await settle();
    expect(view.textContent).toContain('Resolver una eliminación no requiere ver datos personales.');
    expect(button(view, 'Ver datos de la solicitud')).toBeNull();
  });

  it('rechazar cierra la tarea y deja el motivo en la auditoría', async () => {
    const view = renderRoute(`/superadmin/solicitudes/${DELETION}`);
    await settle();
    type(control(view, 'Motivo de la decisión'), 'Falta confirmar la identidad.');
    await press(choice(view, 'rechazada'));
    await press(button(view, 'Registrar decisión'));
    await press(view.querySelector('nav a[href="/superadmin"]'));
    expect(view.querySelector('main')?.textContent).not.toContain('SOL-91A2');
    await press(view.querySelector('nav a[href="/superadmin/auditoria"]'));
    const first = view.querySelector('tbody tr');
    expect(first?.textContent).toContain('Solicitud · rechazada');
    expect(first?.textContent).toContain('Falta confirmar la identidad.');
  });
});
