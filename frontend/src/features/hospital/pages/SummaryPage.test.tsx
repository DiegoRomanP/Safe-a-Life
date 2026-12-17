// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { press, settle, setupRender } from '../../../test/render.js';
import { registerHospitalApi } from '../../../test/hospitalApi.js';
import { TEST_HOSPITAL_SESSION, renderRoute } from '../../../test/renderRoute.js';

setupRender();
registerHospitalApi();

describe('HOS-01 Resumen operativo', () => {
  it('muestra los cuatro indicadores que salen de la lista de necesidades', async () => {
    const view = renderRoute('/hospital');
    await settle();
    expect(view.querySelector('h1')?.textContent).toBe('Resumen operativo');
    const stats = [...view.querySelectorAll('section[aria-label="Indicadores"] > div')].map((card) => card.textContent);
    expect(stats).toEqual(['2Necesidades activas', '1Metas alcanzadas', '8Intenciones confirmadas', '1Borradores']);
  });

  it('la cabecera muestra el hospital y el rol sin duplicar el nombre de la persona', async () => {
    const view = renderRoute('/hospital', { ...TEST_HOSPITAL_SESSION, displayName: 'Persona Sintética', hospitalName: 'Hospital Sintético Norte' });
    await settle();
    const accountDetails = [...view.querySelectorAll('header p')].map((item) => item.textContent);
    expect(accountDetails).toEqual(['Hospital Sintético Norte', 'Hospital']);
    expect(view.querySelector('header')?.textContent).not.toContain('Persona Sintética');
    expect(view.querySelector('header')?.textContent).toContain('PS');
  });

  it('«Resumen» es la página actual solo en /hospital', async () => {
    const nav = (path: string) =>
      renderRoute(path).querySelector('nav[aria-label="Cuenta del hospital"] [aria-current="page"]')?.textContent;
    expect(nav('/hospital')).toBe('Resumen');
  });

  it('la tabla de atención lista activas y borradores con meta en intenciones', async () => {
    const view = renderRoute('/hospital');
    await settle();
    const rows = [...view.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.querySelector('th')?.textContent)).toEqual(['NEC-A104', 'NEC-B087', 'NEC-AB19']);
    expect(rows[0]?.textContent).toContain('A+');
    expect(rows[0]?.textContent).toContain('2 de 3');
    expect(rows[0]?.textContent).toContain('24 sep 2026, 18:00 · Lima, UTC−5');
  });

  it('la urgencia y el estado de la tabla se muestran como insignias con texto (M1)', async () => {
    const view = renderRoute('/hospital');
    await settle();
    const badges = [...(view.querySelector('tbody tr')?.querySelectorAll('td span.rounded-full') ?? [])];
    expect(badges).toHaveLength(2);
    expect(badges.every((badge) => badge.textContent !== '')).toBe(true);
  });

  it('las intenciones confirmadas llevan acento de éxito, no de aviso (M2)', async () => {
    const view = renderRoute('/hospital');
    await settle();
    const cards = [...view.querySelectorAll('section[aria-label="Indicadores"] > div')];
    const confirmed = cards.find((card) => card.textContent?.includes('Intenciones confirmadas'));
    expect(confirmed?.className).toContain('border-l-success');
  });

  it('Necesidades lista todas y marca su enlace como actual', async () => {
    const view = renderRoute('/hospital');
    await settle();
    await press(view.querySelector('nav a[href="/hospital/necesidades"]'));
    expect(view.querySelector('h1')?.textContent).toBe('Necesidades');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(4);
    expect(view.querySelector('nav [aria-current="page"]')?.textContent).toBe('Necesidades');
  });
});
