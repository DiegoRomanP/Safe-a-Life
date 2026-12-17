// @vitest-environment jsdom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { click, press, render, settle, setupRender, type } from '../../../test/render.js';
import { TEST_SUPERADMIN_SESSION } from '../../../test/renderRoute.js';
import { registerSuperadminApi } from '../../../test/superadminApi.js';
import { setAuthSession } from '../../auth/session/session.js';
import { SuperadminProvider } from '../SuperadminContext.js';
import { StepUpPanel } from './StepUpPanel.js';

setupRender();
const api = registerSuperadminApi();

async function renderPanel(onVerified = vi.fn(), onCancel = vi.fn()) {
  setAuthSession(TEST_SUPERADMIN_SESSION);
  const view = render(
    <MemoryRouter>
      <SuperadminProvider>
        <StepUpPanel purpose="autorizar hospital" onVerified={onVerified} onCancel={onCancel} />
      </SuperadminProvider>
    </MemoryRouter>,
  );
  await settle();
  const input = view.querySelector('input');
  const submit = view.querySelector('button[type="submit"]');
  return { view, input, submit, onVerified, onCancel };
}

function pasteText(element: Element | null, text: string): Event {
  if (!(element instanceof HTMLInputElement)) throw new Error('No se encontró el input.');
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (mime: string) => (mime === 'text' || mime === 'text/plain' ? text : '') },
  });
  act(() => {
    element.dispatchEvent(event);
  });
  return event;
}

describe('StepUpPanel', () => {
  it('pide un código numérico de 6 dígitos exactos sin mencionar 6 a 8 dígitos', async () => {
    const { view, input } = await renderPanel();
    expect(input?.getAttribute('inputmode')).toBe('numeric');
    expect(input?.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input?.getAttribute('maxlength')).toBe('6');
    expect(view.textContent).toContain('Código de 6 dígitos');
    expect(view.textContent).not.toContain('6 a 8 dígitos');
  });

  it.each(['12345', '12a456', '1234567', '12345678', '123456789'])('rechaza «%s» sin llamar al backend y enfoca el campo', async (code) => {
    const { view, input, submit, onVerified } = await renderPanel();
    type(input, code);
    await press(submit);
    expect(view.textContent).toContain('Ingresa el código de 6 dígitos de tu aplicación.');
    expect(view.textContent).not.toContain('6 a 8 dígitos');
    expect(document.activeElement).toBe(input);
    expect(onVerified).not.toHaveBeenCalled();
    expect(api().requests_.some((item) => item.includes('/step-up-verifications'))).toBe(false);
  });

  it('acepta 6 dígitos, verifica en el backend y llama a onVerified', async () => {
    const { input, submit, onVerified } = await renderPanel();
    type(input, '123456');
    await press(submit);
    expect(api().requests_).toContain('POST /auth/step-up-verifications');
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it('pegar «123 456» normaliza espacios sin truncar y verifica en el backend', async () => {
    const { input, submit, onVerified } = await renderPanel();
    const event = pasteText(input, '123 456');
    expect(event.defaultPrevented).toBe(true);
    expect((input as HTMLInputElement | null)?.value).toBe('123456');
    await press(submit);
    expect(api().requests_).toContain('POST /auth/step-up-verifications');
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it('pegar «123 4567» conserva los 7 dígitos para rechazar el exceso al enviar', async () => {
    const { view, input, submit, onVerified } = await renderPanel();
    pasteText(input, '123 4567');
    expect((input as HTMLInputElement | null)?.value).toBe('1234567');
    click(submit);
    expect(view.textContent).toContain('Ingresa el código de 6 dígitos de tu aplicación.');
    expect(onVerified).not.toHaveBeenCalled();
    expect(api().requests_.some((item) => item.includes('/step-up-verifications'))).toBe(false);
  });

  it('escribir un espacio en vivo lo elimina para no consumir los 6 caracteres', async () => {
    const { input } = await renderPanel();
    type(input, '123 ');
    expect((input as HTMLInputElement | null)?.value).toBe('123');
  });
});
