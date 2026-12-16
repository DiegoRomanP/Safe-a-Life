// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearAuthSession, logout } from '../../auth/session/session.js';
import { click, settle, setupRender } from '../../../test/render.js';
import { renderRoute } from '../../../test/renderRoute.js';
import { stubDonorApi, type DonorApiStub } from '../../../test/donorApi.js';
import { donorMap, markMapCenter } from '../../../test/map.js';

setupRender();
// El perfil es real: un backend en memoria responde sus tres operaciones.
let api: DonorApiStub;
beforeEach(() => { api = stubDonorApi(); });
// Un 401 deja la sesión «expirada» en el módulo: se vuelve a reposo (logout sin sesión no llama al backend).
afterEach(async () => { clearAuthSession(); await act(async () => { await logout(); }); });

function save(view: HTMLElement) {
  click(view.querySelector('#perfil-formulario button[type="submit"]'));
}

function inputByLabel(view: HTMLElement, label: string) {
  const element = [...view.querySelectorAll('label')].find((item) => item.textContent === label);
  return view.querySelector(`#${CSS.escape(element?.getAttribute('for') ?? '')}`) as HTMLInputElement | null;
}

describe('DON-02 Mi perfil', () => {
  it('nombre, correo y grupo son de solo lectura', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Mi perfil');
    expect(inputByLabel(view, 'Nombre')?.readOnly).toBe(true);
    expect(inputByLabel(view, 'Correo')?.readOnly).toBe(true);
    expect(inputByLabel(view, 'Grupo declarado')?.value).toBe('A+');
  });

  it('la disponibilidad es un interruptor accesible', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    const toggle = view.querySelector('[role="switch"]');
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    click(toggle);
    await settle();
    expect(toggle?.getAttribute('aria-checked')).toBe('false');
    expect(toggle?.textContent).toContain('No disponible');
  });

  it('no muestra latitud ni longitud: la zona se cambia solo con el mapa', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    const labels = [...view.querySelectorAll('label')].map((label) => label.textContent ?? '');
    expect(labels.some((text) => /^(Latitud|Longitud)/.test(text))).toBe(false);
    expect(view.querySelector('input[inputmode="decimal"]')).toBeNull();
    expect(view.textContent).toContain('Ubicación aproximada marcada en el mapa');
  });

  it('una zona guardada fuera de Lima se rechaza al guardar: el error queda en el mapa y el foco va a él', async () => {
    api.profile = { ...api.profile!, approximateLocation: { latitude: -16.409, longitude: -71.537 } };
    const view = renderRoute('/donante/perfil');
    await settle();
    save(view);
    await settle();
    const map = donorMap(view);
    expect(document.activeElement).toBe(map);
    expect(map.getAttribute('aria-invalid')).toBe('true');
    expect(view.textContent).toContain('Elige un punto dentro de Lima.');
    expect(api.requests).not.toContain('PATCH /donors/me/profile');
  });

  it('guarda disponibilidad y la zona marcada en el mapa, y lo anuncia', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    click(view.querySelector('[role="switch"]'));
    await settle();
    // En jsdom el contenedor no tiene tamaño: (0, 0) es el centro (el punto guardado); 20 px más abajo es más al sur.
    act(() => { view.querySelector('.leaflet-container')?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0, clientY: 20 })); });
    save(view);
    await settle();
    expect(view.querySelector('.live-slot')?.textContent).toContain('Cambios guardados');
    // Se guardó en el backend (PATCH con CSRF) y la vista volvió a leerlo.
    // La guarda del área y la página leen el perfil; tras guardar, ambas lo vuelven a leer.
    expect(api.requests).toEqual(['GET /donors/me/profile', 'GET /donors/me/profile', 'PATCH /donors/me/profile', 'GET /donors/me/profile', 'GET /donors/me/profile']);
    const saved = api.profile!.approximateLocation;
    expect(api.profile).toMatchObject({ isAvailable: false });
    expect(saved.latitude).toBeLessThan(-12.091);
    expect(String(saved.latitude)).toMatch(/^-12\.\d{1,3}$/);
    expect(saved.longitude).toBe(-77.001);
  });

  it('un fallo al guardar no cambia la disponibilidad mostrada', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    api.writeStatus = 503;
    click(view.querySelector('[role="switch"]'));
    save(view);
    await settle();
    expect(view.querySelector('.live-slot')?.textContent).not.toContain('Cambios guardados');
    expect(view.textContent).toContain('No se guardó');
    expect(api.profile?.isAvailable).toBe(true);
  });

  it('un 422 (zona fuera de Lima) explica el rechazo en vez de un fallo de red', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    api.writeStatus = 422;
    save(view);
    await settle();
    expect(view.textContent).toContain('revisa que la ubicación aproximada esté dentro de Lima');
    expect(view.textContent).not.toContain('No pudimos conectar');
  });

  it('un 401 a mitad de uso cierra el área y lleva a /ingresar con aviso', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    api.writeStatus = 401;
    save(view);
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Iniciar sesión');
    expect(view.textContent).toContain('Tu sesión terminó');
    expect(view.textContent).not.toContain(api.profile!.name);
  });

  it('ninguna vista del donante lleva el aviso «Datos de ejemplo»: todo es real', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    expect(view.textContent).not.toContain('Datos de ejemplo');
    click(view.querySelector('nav a[href="/donante/invitaciones"]'));
    await settle();
    expect(view.textContent).not.toContain('Datos de ejemplo');
  });

  it('sin perfil activo (404) lleva al onboarding', async () => {
    api.profile = null;
    const view = renderRoute('/donante/perfil');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Te damos la bienvenida');
  });

  it('marcarse no disponible invalida las invitaciones activas sin respuesta', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    click(view.querySelector('[role="switch"]'));
    await settle();
    save(view);
    await settle();
    click(view.querySelector('nav a[href="/donante/invitaciones"]'));
    await settle();
    // Quedan activas solo las ya respondidas (una confirmada en los datos demo).
    expect(view.querySelector('main')?.textContent).toContain('1 activa');
  });

  it('el aviso de guardado desaparece al volver a editar', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    save(view);
    await settle();
    expect(view.querySelector('.live-slot')?.textContent).toContain('Cambios guardados');
    click(view.querySelector('[role="switch"]'));
    await settle();
    expect(view.querySelector('.live-slot')?.textContent).toBe('');
  });

  it('marcar con teclado (Enter) deja la zona en el centro del mapa y limpia el aviso de guardado', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    save(view);
    await settle();
    expect(view.querySelector('.live-slot')?.textContent).toContain('Cambios guardados');
    markMapCenter(view);
    expect(view.querySelector('.live-slot')?.textContent).toBe('');
    expect(view.textContent).toContain('Ubicación aproximada marcada en el mapa');
  });

  it('los enlaces «Crear solicitud» tienen nombres distintos', async () => {
    const view = renderRoute('/donante/perfil');
    await settle();
    const names = [...view.querySelectorAll('main a[href="/donante/solicitudes/nueva"]')].map((a) => a.textContent);
    expect(new Set(names).size).toBe(3);
  });
});
