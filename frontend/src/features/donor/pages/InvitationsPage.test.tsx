// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { click, settle, setupRender } from '../../../test/render.js';
import { renderRoute } from '../../../test/renderRoute.js';
import { stubDonorApi } from '../../../test/donorApi.js';

setupRender();
// Invitaciones, respuestas y perfil son reales: un backend en memoria los sirve.
beforeEach(() => { stubDonorApi(); });

function buttonByText(view: HTMLElement, text: string) {
  return [...view.querySelectorAll('button')].find((button) => button.textContent === text) ?? null;
}

describe('DON-03 Mis invitaciones', () => {
  it('/donante lleva a invitaciones con la navegación del donante', async () => {
    const view = renderRoute('/donante');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Mis invitaciones');
    const active = view.querySelector('nav[aria-label="Cuenta del donante"] [aria-current="page"]');
    expect(active?.textContent).toBe('Invitaciones');
  });

  it('lista cada invitación con hospital, urgencia, respuesta y plazo en hora de Lima', async () => {
    const view = renderRoute('/donante/invitaciones');
    await settle();
    const rows = [...view.querySelectorAll('section[aria-label="Invitaciones"] li')];
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toContain('Hospital Nacional Central');
    expect(rows[0]?.textContent).toContain('Sede San Borja');
    expect(rows[0]?.textContent).toContain('Av. Ejemplo 120');
    expect(rows[0]?.textContent).toContain('Urgente');
    expect(rows[0]?.textContent).toContain('Sin respuesta');
    expect(rows[0]?.textContent).toContain('24 sep 2026, 18:00 · Lima, UTC−5');
    expect(view.textContent).toContain('3 activas');
    expect(view.textContent).toContain('1 respondida');
  });

  // H-12: una invitación anulada o vencida no se ve como activa, y el plazo lleva etiqueta.
  it('marca las invitaciones que ya no están vigentes y etiqueta el plazo', async () => {
    const api = stubDonorApi();
    api.invitations[1] = { ...api.invitations[1]!, validity: 'invalidada' };
    api.invitations[2] = { ...api.invitations[2]!, validity: 'vencida' };
    const view = renderRoute('/donante/invitaciones');
    await settle();
    const rows = [...view.querySelectorAll('section[aria-label="Invitaciones"] li')];
    expect(rows[0]?.textContent).toContain('Plazo: 24 sep 2026');
    expect(rows[0]?.textContent).not.toContain('Anulada');
    expect(rows[1]?.textContent).toContain('Anulada');
    expect(rows[2]?.textContent).toContain('Vencida');
    expect(view.textContent).toContain('1 activa');
  });

  // H-13: si la invitación ya no admite respuestas, el título no pregunta por la asistencia.
  it('el detalle de una invitación cerrada no pregunta por la asistencia', async () => {
    const api = stubDonorApi();
    api.invitations[0] = { ...api.invitations[0]!, validity: 'vencida' };
    const view = renderRoute(`/donante/invitaciones/${api.invitations[0]!.invitationId}`);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Invitación cerrada');
    expect(view.textContent).toContain('Esta invitación ya no admite respuestas.');
  });

  it('cada enlace «Ver invitación» tiene un nombre accesible distinto', async () => {
    const view = renderRoute('/donante/invitaciones');
    await settle();
    const names = [...view.querySelectorAll('section[aria-label="Invitaciones"] a')].map((a) => a.textContent);
    expect(new Set(names).size).toBe(3);
    expect(names[0]).toBe('Ver invitación de Hospital Nacional Central');
  });

  it.each([
    ['sin dirección pública', (item: Record<string, unknown>) => { const copy = { ...item }; delete copy.publicAddress; return copy; }],
    ['con dirección pública vacía', (item: Record<string, unknown>) => ({ ...item, publicAddress: '' })],
    ['con dirección pública en blanco', (item: Record<string, unknown>) => ({ ...item, publicAddress: '   ' })],
    ['con dirección pública mayor a 240 caracteres', (item: Record<string, unknown>) => ({ ...item, publicAddress: 'a'.repeat(241) })],
  ])('rechaza una respuesta de lista %s y no pinta datos a medias', async (_label, mutate) => {
    const api = stubDonorApi();
    api.invitations[0] = mutate(api.invitations[0] as unknown as Record<string, unknown>) as typeof api.invitations[number];
    const view = renderRoute('/donante/invitaciones');
    await settle();
    expect(view.querySelector('main [role="alert"]')?.textContent).toContain('No pudimos cargar la información');
    expect(view.textContent).not.toContain('Hospital Nacional Central');
  });
});

describe('Detalle de invitación', () => {
  it('muestra la invitación sin datos de otras personas', async () => {
    const view = renderRoute('/donante/invitaciones/7f21c3a0-1b2c-4d5e-8f90-0a1b2c3d4e51');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('¿Deseas registrar tu intención de asistir?');
    expect(view.textContent).toContain('Sede San Borja');
    expect(view.textContent).toContain('Av. Ejemplo 120');
    expect([...view.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual(['Dirección', 'Plazo', 'Componente', 'Instrucciones']);
    // Sin el recuadro «Antes de responder»: solo la frase clínica corta junto a la respuesta.
    expect(view.textContent).not.toContain('Antes de responder');
    expect(view.textContent).not.toContain('Abrir esta invitación no registra una respuesta.');
    expect(view.textContent).toContain('Confirmar es solo tu intención de asistir: el hospital verificará tu identidad, grupo y elegibilidad antes de cualquier donación.');
  });

  it.each([
    ['sin dirección pública', (item: Record<string, unknown>) => { const copy = { ...item }; delete copy.publicAddress; return copy; }],
    ['con dirección pública vacía', (item: Record<string, unknown>) => ({ ...item, publicAddress: '' })],
    ['con dirección pública en blanco', (item: Record<string, unknown>) => ({ ...item, publicAddress: '   ' })],
    ['con dirección pública mayor a 240 caracteres', (item: Record<string, unknown>) => ({ ...item, publicAddress: 'a'.repeat(241) })],
  ])('rechaza un detalle de invitación %s y no pinta datos a medias', async (_label, mutate) => {
    const api = stubDonorApi();
    const targetId = api.invitations[0]!.invitationId;
    api.invitations[0] = mutate(api.invitations[0] as unknown as Record<string, unknown>) as typeof api.invitations[number];
    const view = renderRoute(`/donante/invitaciones/${targetId}`);
    await settle();
    expect(view.querySelector('main [role="alert"]')?.textContent).toContain('No pudimos cargar la información');
    expect(view.textContent).not.toContain('Hospital Nacional Central');
  });

  it('una invitación sin respuesta puede responderse directamente desde la cuenta', async () => {
    const view = renderRoute('/donante/invitaciones/7f21c3a0-1b2c-4d5e-8f90-0a1b2c3d4e51');
    await settle();
    const confirm = buttonByText(view, 'Confirmar intención de asistir');
    const reject = buttonByText(view, 'No podré asistir');
    expect(confirm).toBeTruthy();
    expect(reject).toBeTruthy();
    click(confirm);
    await settle();
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Confirmaste tu intención de asistir.');
    expect(view.textContent).toContain('Tu respuesta: Intención confirmada');
    click(view.querySelector('a[href="/donante/invitaciones"]'));
    await settle();
    expect(view.textContent).toContain('Intención confirmada');
  });

  it('cambiar una respuesta ya registrada lo anuncia y la refleja en la lista', async () => {
    const view = renderRoute('/donante/invitaciones/2a09d4b1-2c3d-4e5f-9a01-1b2c3d4e5f62');
    await settle();
    const reject = buttonByText(view, 'No podré asistir');
    reject?.focus();
    click(reject);
    await settle();
    expect(view.querySelector('[aria-live="polite"]')?.textContent).toContain('Indicaste que no podrás asistir.');
    expect(view.querySelector('[aria-live="polite"] [role]')).toBeNull();
    expect(view.textContent).toContain('Tu respuesta: No podrá asistir');
    // El botón de la respuesta vigente sigue enfocable: no se pierde el foco.
    expect(reject?.getAttribute('aria-disabled')).toBe('true');
    expect(reject?.disabled).toBe(false);
    expect(document.activeElement).toBe(reject);
    click(view.querySelector('a[href="/donante/invitaciones"]'));
    await settle();
    expect(view.textContent).toContain('No podrá asistir');
  });

  it('los avisos de la respuesta van debajo de los botones, para que no se muevan al aparecer', async () => {
    const view = renderRoute('/donante/invitaciones/2a09d4b1-2c3d-4e5f-9a01-1b2c3d4e5f62');
    await settle();
    const reject = buttonByText(view, 'No podré asistir');
    const live = view.querySelector('main [aria-live="polite"].live-slot');
    expect(reject && live && Boolean(reject.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    click(reject);
    await settle();
    expect(live?.textContent).toContain('Indicaste que no podrás asistir.');
  });

  it('al cambiar otra vez, la zona del aviso no se achica: el aviso anterior sigue mientras se guarda', async () => {
    const view = renderRoute('/donante/invitaciones/2a09d4b1-2c3d-4e5f-9a01-1b2c3d4e5f62');
    await settle();
    click(buttonByText(view, 'No podré asistir'));
    await settle();
    const live = () => view.querySelector('main [aria-live="polite"].live-slot')?.textContent ?? '';
    click(buttonByText(view, 'Confirmar intención de asistir'));
    // Si el aviso se quitara mientras se guarda, la página se acortaría y, con el scroll al fondo, se movería entera.
    expect(live()).toContain('Indicaste que no podrás asistir.');
    expect(live()).toContain('Guardando tu respuesta…');
    await settle();
    expect(live()).toContain('Confirmaste tu intención de asistir.');
    expect(live()).not.toContain('Guardando tu respuesta…');
    expect(view.querySelector('main [data-saving-status]')).not.toBeNull();
  });

  it('si un segundo cambio falla, no queda el aviso de éxito anterior junto al error', async () => {
    const api = stubDonorApi();
    const view = renderRoute('/donante/invitaciones/2a09d4b1-2c3d-4e5f-9a01-1b2c3d4e5f62');
    await settle();
    click(buttonByText(view, 'No podré asistir'));
    await settle();
    const live = () => view.querySelector('main [aria-live="polite"].live-slot')?.textContent ?? '';
    expect(live()).toContain('Indicaste que no podrás asistir.');
    api.writeStatus = 503;
    click(buttonByText(view, 'Confirmar intención de asistir'));
    await settle();
    expect(live()).toBe('');
    expect(view.querySelector('main [role="alert"]')).not.toBeNull();
  });

  it('una invitación inexistente muestra un mensaje neutral', async () => {
    const view = renderRoute('/donante/invitaciones/no-existe');
    await settle();
    // Mismo mensaje neutro que un 403 (SYS-01): no revela si la invitación existe.
    expect(view.querySelector('main')?.textContent).toContain('No pudimos abrir este recurso');
    expect(view.querySelector('main')?.textContent).toContain('Por seguridad no mostramos más información.');
    expect(view.textContent).not.toContain('no-existe');
  });

  it('con perfil activo y sin invitaciones, no ofrece completar el perfil', async () => {
    stubDonorApi().invitations = [];
    const view = renderRoute('/donante/invitaciones');
    await settle();
    expect(view.textContent).toContain('Aún no tienes invitaciones');
    expect(view.textContent).toContain('Cuando un hospital te envíe una invitación, aparecerá aquí.');
    expect([...view.querySelectorAll('a')].some((a) => a.textContent === 'Completar perfil')).toBe(false);
  });
});
