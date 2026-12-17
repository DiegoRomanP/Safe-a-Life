import type { ChangeEvent, ClipboardEvent } from 'react';

export function normalizeTotpCode(value: string): string {
  return value.replace(/\s/g, '');
}

export function pasteTotpCode(
  event: ClipboardEvent<HTMLInputElement>,
  apply: (next: string) => void,
): void {
  const pasted = event.clipboardData?.getData('text') || event.clipboardData?.getData('text/plain');
  if (!pasted) return;
  event.preventDefault();
  const input = event.currentTarget;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  apply(normalizeTotpCode(`${input.value.slice(0, start)}${pasted}${input.value.slice(end)}`));
}

export function totpInputHandlers(apply: (next: string) => void) {
  return {
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      apply(normalizeTotpCode(event.target.value));
    },
    onPaste: (event: ClipboardEvent<HTMLInputElement>) => {
      pasteTotpCode(event, apply);
    },
  };
}
