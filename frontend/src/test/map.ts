import { act } from 'react';

/** El elemento enfocable del mapa del donante (LocationMap), el único control para marcar la zona. */
export function donorMap(view: HTMLElement): HTMLElement {
  const map = view.querySelector<HTMLElement>('[role="application"][aria-label="Mapa para marcar tu zona"]');
  if (!map) throw new Error('No se encontró el mapa del donante.');
  return map;
}

/** Marca la zona como lo haría una persona con teclado: foco en el mapa y Enter, que marca su centro. */
export function markMapCenter(view: HTMLElement) {
  const map = donorMap(view);
  act(() => {
    map.focus();
    map.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', keyCode: 13 }));
  });
}
