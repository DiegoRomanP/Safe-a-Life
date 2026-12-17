// @vitest-environment jsdom
import { useState } from 'react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { click, render, settle, setupRender } from '../../test/render.js';
import { Button } from '../ui/Button.js';
import { InlineConfirm, useInlineConfirm } from './InlineConfirm.js';

setupRender();

function Harness({
  onConfirm,
  returnFocusOnSuccess = false,
}: {
  onConfirm: () => Promise<boolean | void> | boolean | void;
  returnFocusOnSuccess?: boolean;
}) {
  const [done, setDone] = useState(false);
  const { open, pending, confirmRef, cancelRef, start, dismiss, confirm } = useInlineConfirm({
    onConfirm: async () => {
      const ok = await onConfirm();
      if (ok !== false) setDone(true);
      return ok;
    },
    returnFocusOnSuccess,
  });

  return (
    <div>
      {!open && (
        <Button ref={cancelRef} onClick={start}>
          Abrir acción
        </Button>
      )}
      {open && (
        <InlineConfirm
          title="¿Confirmar acción?"
          description="Esta acción enviará correos."
          confirmLabel="Sí, confirmar"
          pending={pending}
          confirmRef={confirmRef}
          onConfirm={confirm}
          onCancel={dismiss}
        />
      )}
      {done && <p>Hecho</p>}
    </div>
  );
}

const byText = (view: HTMLElement, text: string) =>
  [...view.querySelectorAll('button')].find((item) => item.textContent === text) ?? null;

describe('InlineConfirm y useInlineConfirm', () => {
  it('mueve el foco al botón confirmar al abrir y lo devuelve al disparador con Volver o Escape', () => {
    const onConfirm = vi.fn();
    const view = render(<Harness onConfirm={onConfirm} />);
    const trigger = byText(view, 'Abrir acción');
    trigger?.focus();

    click(trigger);
    expect(document.activeElement).toBe(byText(view, 'Sí, confirmar'));

    click(byText(view, 'Volver'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(byText(view, 'Abrir acción'));

    click(byText(view, 'Abrir acción'));
    expect(document.activeElement).toBe(byText(view, 'Sí, confirmar'));

    act(() => {
      byText(view, 'Sí, confirmar')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(byText(view, 'Abrir acción'));
  });

  it('deshabilita mientras está pendiente, evita doble disparo e ignora Escape en curso', async () => {
    let resolveConfirm!: (value: boolean) => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const view = render(<Harness onConfirm={onConfirm} />);

    click(byText(view, 'Abrir acción'));
    const confirmButton = byText(view, 'Sí, confirmar');
    const cancelButton = byText(view, 'Volver');

    click(confirmButton);
    expect(confirmButton?.getAttribute('aria-disabled')).toBe('true');
    expect(confirmButton?.getAttribute('aria-busy')).toBe('true');
    expect(cancelButton?.getAttribute('aria-disabled')).toBe('true');

    click(confirmButton);
    click(cancelButton);
    act(() => {
      confirmButton?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(byText(view, 'Sí, confirmar')).not.toBeNull();

    await act(async () => {
      resolveConfirm(true);
    });
    await settle();
    expect(view.textContent).toContain('Hecho');
    expect(byText(view, 'Sí, confirmar')).toBeNull();
    expect(document.activeElement).not.toBe(byText(view, 'Abrir acción'));
  });

  it('devuelve el foco al disparador si falla o si returnFocusOnSuccess es true', async () => {
    const failing = vi.fn(async () => false);
    const view = render(<Harness onConfirm={failing} />);
    click(byText(view, 'Abrir acción'));
    click(byText(view, 'Sí, confirmar'));
    await settle();
    expect(document.activeElement).toBe(byText(view, 'Abrir acción'));

    const succeeding = vi.fn(async () => true);
    const viewReturn = render(<Harness onConfirm={succeeding} returnFocusOnSuccess />);
    click(byText(viewReturn, 'Abrir acción'));
    click(byText(viewReturn, 'Sí, confirmar'));
    await settle();
    expect(document.activeElement).toBe(byText(viewReturn, 'Abrir acción'));
  });
});
