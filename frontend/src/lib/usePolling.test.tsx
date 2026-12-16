// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, setupRender } from '../test/render.js';
import { usePolling } from './usePolling.js';

setupRender();

function Probe({ tick, enabled }: { tick: () => void; enabled: boolean }) {
  usePolling(tick, 1_000, enabled);
  return null;
}

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const setHidden = (value: boolean) => act(() => {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
});

describe('usePolling', () => {
  it('llama en cada vuelta mientras está activo', () => {
    const tick = vi.fn();
    render(<Probe tick={tick} enabled />);
    advance(999);
    expect(tick).not.toHaveBeenCalled();
    advance(1);
    expect(tick).toHaveBeenCalledTimes(1);
    advance(2_000);
    expect(tick).toHaveBeenCalledTimes(3);
  });

  it('no llama si está desactivado', () => {
    const tick = vi.fn();
    render(<Probe tick={tick} enabled={false} />);
    advance(5_000);
    expect(tick).not.toHaveBeenCalled();
  });

  it('con la pestaña oculta no llama, y al volver llama una vez enseguida', () => {
    const tick = vi.fn();
    render(<Probe tick={tick} enabled />);
    setHidden(true);
    advance(5_000);
    expect(tick).not.toHaveBeenCalled();
    setHidden(false);
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('al desactivarse deja de llamar', () => {
    const tick = vi.fn();
    render(<Probe tick={tick} enabled />);
    advance(1_000);
    render(<Probe tick={tick} enabled={false} />);
    advance(5_000);
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('usa siempre la última función recibida', () => {
    const first = vi.fn();
    const second = vi.fn();
    render(<Probe tick={first} enabled />);
    render(<Probe tick={second} enabled />);
    advance(1_000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
