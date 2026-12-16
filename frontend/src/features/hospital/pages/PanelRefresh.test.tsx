// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PANEL_REFRESH_MS } from '../../../lib/usePolling.js';
import { settle, setupRender } from '../../../test/render.js';
import { registerHospitalApi } from '../../../test/hospitalApi.js';
import { renderRoute } from '../../../test/renderRoute.js';
import { isLiveNeed } from '../labels.js';

setupRender();
const api = registerHospitalApi();

const A104 = 'a1040c3d-1e2f-4a3b-8c4d-5e6f7a8b9c01';
const B087 = 'b0870e5f-3a4b-4c5d-8e6f-7a8b9c0d1e23';
const confirmed = { needDonorCode: 'ABCDEFGHJK', donorName: 'Persona Confirmada', declaredBloodType: 'O_POS', response: 'confirmada', responseRecordedAt: '2026-09-25T13:32:00Z' } as const;

// Solo se simulan los intervalos: los setTimeout reales siguen resolviendo las respuestas del backend en memoria.
let hidden = false;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
});
afterEach(() => {
  vi.useRealTimers();
});

async function round() {
  act(() => vi.advanceTimersByTime(PANEL_REFRESH_MS));
  await settle();
}
const count = (path: string) => api().calls.filter((call) => call === `GET ${path}`).length;
const responsesPath = (needId: string) => `/hospitals/me/needs/${needId}/responses`;
const setStatus = (needId: string, status: 'cerrada' | 'cancelada' | 'vencida') => {
  const need = api().needs.find((item) => item.needId === needId);
  if (need) need.status = status;
};

describe('H5.2: las respuestas se actualizan solas', () => {
  it('una confirmación nueva aparece en la siguiente vuelta, sin volver a «Cargando»', async () => {
    const view = renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    expect(view.textContent).toContain('0 intenciones confirmadas');
    api().responses = [confirmed];
    act(() => vi.advanceTimersByTime(PANEL_REFRESH_MS));
    expect(view.querySelector('main [role="status"]')).toBeNull();
    await settle();
    expect(view.textContent).toContain('Persona Confirmada');
    expect(view.textContent).toContain('1 intención confirmada');
  });

  it('con la pestaña oculta no pide nada, y al volver revalida enseguida', async () => {
    renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    const before = count(responsesPath(B087));
    hidden = true;
    await round();
    await round();
    expect(count(responsesPath(B087))).toBe(before);
    act(() => {
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(count(responsesPath(B087))).toBe(before + 1);
  });

  it('una necesidad terminada no se revalida', async () => {
    setStatus(B087, 'cerrada');
    renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    const before = count(responsesPath(B087));
    await round();
    await round();
    expect(count(responsesPath(B087))).toBe(before);
  });

  it('si una vuelta falla por el servidor, sigue mostrando la última lista y no un error', async () => {
    api().responses = [confirmed];
    const view = renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    api().readStatus = 503;
    await round();
    expect(view.querySelector('main [role="alert"]')).toBeNull();
    expect(view.textContent).toContain('Persona Confirmada');
  });

  it('si una vuelta responde sin permiso, ya no se muestra la lista', async () => {
    api().responses = [confirmed];
    const view = renderRoute(`/hospital/necesidades/${B087}/respuestas`);
    await settle();
    api().forbidden = true;
    await round();
    expect(view.textContent).not.toContain('Persona Confirmada');
  });
});

describe('H5.2: el Resumen (dashboard) y la lista de necesidades se actualizan solos', () => {
  const stat = (view: HTMLElement, label: string) =>
    [...view.querySelectorAll('section[aria-label="Indicadores"] > *')]
      .find((card) => card.textContent?.includes(label))
      ?.querySelector('p.text-3xl')?.textContent;

  it('el indicador «Intenciones confirmadas» del Resumen cambia en la siguiente vuelta', async () => {
    const view = renderRoute('/hospital');
    await settle();
    const before = Number(stat(view, 'Intenciones confirmadas'));
    const need = api().needs.find((item) => item.needId === A104);
    if (need) need.confirmedIntentCount += 1;
    await round();
    expect(Number(stat(view, 'Intenciones confirmadas'))).toBe(before + 1);
  });

  it('la lista de necesidades se revalida mientras alguna puede recibir respuestas', async () => {
    renderRoute('/hospital/necesidades');
    await settle();
    const before = count('/hospitals/me/needs');
    await round();
    expect(count('/hospitals/me/needs')).toBe(before + 1);
  });

  it('sin necesidades que puedan recibir respuestas, el Resumen no se revalida', async () => {
    for (const need of api().needs) if (isLiveNeed(need.status)) need.status = 'cerrada';
    renderRoute('/hospital');
    await settle();
    const before = count('/hospitals/me/needs');
    await round();
    await round();
    expect(count('/hospitals/me/needs')).toBe(before);
  });

  it('si una vuelta todavía no terminó, no se lanza otra', async () => {
    renderRoute('/hospital');
    await settle();
    // A partir de aquí la lista de necesidades queda pendiente hasta soltarla, como un backend lento.
    const stubbed = globalThis.fetch;
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).split('?')[0]!.endsWith('/hospitals/me/needs')) await held;
      return stubbed(input, init);
    });
    const before = count('/hospitals/me/needs');
    await round();
    await round();
    await round();
    release();
    await settle();
    expect(count('/hospitals/me/needs')).toBe(before + 1);
  });
});

describe('H5.2: el avance del detalle se actualiza solo', () => {
  it('el «N de M» se revalida pidiendo solo las necesidades, sin repetir sedes, altas ni la cobertura', async () => {
    const view = renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    expect(view.textContent).toContain('2 de 3');
    const sites = count('/hospitals/me/sites');
    const signups = count('/hospitals/me/assisted-signups');
    const coverage = count(`/hospitals/me/needs/${A104}/coverage`);
    const needs = count('/hospitals/me/needs');
    const need = api().needs.find((item) => item.needId === A104);
    if (need) need.confirmedIntentCount = 3;
    await round();
    expect(view.textContent).toContain('3 de 3');
    expect(count('/hospitals/me/needs')).toBe(needs + 1);
    expect(count('/hospitals/me/sites')).toBe(sites);
    expect(count('/hospitals/me/assisted-signups')).toBe(signups);
    expect(count(`/hospitals/me/needs/${A104}/coverage`)).toBe(coverage);
  });

  it('una necesidad terminada no se revalida', async () => {
    setStatus(A104, 'cancelada');
    renderRoute(`/hospital/necesidades/${A104}`);
    await settle();
    const before = count('/hospitals/me/needs');
    await round();
    await round();
    expect(count('/hospitals/me/needs')).toBe(before);
  });
});
