// @vitest-environment jsdom
import { act, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, setupRender, type } from '../test/render.js';
import { normalizeTotpCode, totpInputHandlers } from './totpCode.js';

setupRender();

function TotpHarness({ initial = '' }: { initial?: string }) {
  const [code, setCode] = useState(initial);
  return <input maxLength={6} value={code} {...totpInputHandlers(setCode)} />;
}

function dispatchPaste(input: HTMLInputElement, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (mime: string) => (mime === 'text' || mime === 'text/plain' ? text : '') },
  });
  act(() => {
    input.dispatchEvent(event);
  });
  return event;
}

describe('totpCode', () => {
  it('elimina espacios al escribir sin perder capacidad', () => {
    const view = render(<TotpHarness />);
    const input = view.querySelector('input') as HTMLInputElement;
    type(input, '12 34');
    expect(input.value).toBe('1234');
    expect(normalizeTotpCode(' 123\t456\n')).toBe('123456');
  });

  it('inserta texto pegado con espacios en la selección actual', () => {
    const view = render(<TotpHarness initial="1256" />);
    const input = view.querySelector('input') as HTMLInputElement;
    input.setSelectionRange(2, 2);
    const event = dispatchPaste(input, '3 4');
    expect(event.defaultPrevented).toBe(true);
    expect(input.value).toBe('123456');
  });

  it('reemplaza el rango seleccionado al pegar', () => {
    const view = render(<TotpHarness initial="1996" />);
    const input = view.querySelector('input') as HTMLInputElement;
    input.setSelectionRange(1, 3);
    dispatchPaste(input, '23 45');
    expect(input.value).toBe('123456');
  });

  it('pegar texto sin espacios de 7 dígitos conserva el exceso sin truncar', () => {
    const view = render(<TotpHarness />);
    const input = view.querySelector('input') as HTMLInputElement;
    const event = dispatchPaste(input, '1234567');
    expect(event.defaultPrevented).toBe(true);
    expect(input.value).toBe('1234567');
  });

  it('pegar texto vacío no previene el evento ni altera el valor', () => {
    const view = render(<TotpHarness initial="123" />);
    const input = view.querySelector('input') as HTMLInputElement;
    const event = dispatchPaste(input, '');
    expect(event.defaultPrevented).toBe(false);
    expect(input.value).toBe('123');
  });
});
