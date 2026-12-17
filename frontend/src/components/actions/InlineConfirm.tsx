import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Alert, type AlertTone } from '../ui/Alert.js';
import { Button, type ButtonVariant } from '../ui/Button.js';

export type UseInlineConfirmOptions = {
  onConfirm: () => Promise<boolean | void> | boolean | void;
  returnFocusOnSuccess?: boolean;
};

export type InlineConfirmController = {
  open: boolean;
  pending: boolean;
  confirmRef: RefObject<HTMLButtonElement>;
  cancelRef: RefObject<HTMLButtonElement>;
  returnFocusRef: RefObject<boolean>;
  start: () => void;
  dismiss: () => void;
  reset: () => void;
  confirm: () => Promise<void>;
};

export function useInlineConfirm({
  onConfirm,
  returnFocusOnSuccess = false,
}: UseInlineConfirmOptions): InlineConfirmController {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (open) {
      confirmRef.current?.focus();
    } else if (returnFocusRef.current) {
      returnFocusRef.current = false;
      cancelRef.current?.focus();
    }
  }, [open]);

  const start = useCallback(() => {
    if (inFlight.current) return;
    setOpen(true);
  }, []);

  const dismiss = useCallback(() => {
    if (inFlight.current) return;
    returnFocusRef.current = true;
    setOpen(false);
  }, []);

  const reset = useCallback(() => {
    if (inFlight.current) return;
    returnFocusRef.current = false;
    setOpen(false);
  }, []);

  const confirm = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      const outcome = await onConfirm();
      returnFocusRef.current = outcome === false ? true : returnFocusOnSuccess;
    } catch {
      returnFocusRef.current = true;
    } finally {
      inFlight.current = false;
      setPending(false);
      setOpen(false);
    }
  }, [onConfirm, returnFocusOnSuccess]);

  return { open, pending, confirmRef, cancelRef, returnFocusRef, start, dismiss, reset, confirm };
}

export type InlineConfirmProps = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: AlertTone;
  confirmVariant?: ButtonVariant;
  pending: boolean;
  confirmRef: RefObject<HTMLButtonElement>;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  className?: string;
};

export function InlineConfirm({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Volver',
  tone = 'warning',
  confirmVariant = 'danger',
  pending,
  confirmRef,
  onConfirm,
  onCancel,
  className,
}: InlineConfirmProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape' && !pending) {
      event.preventDefault();
      onCancel();
    }
  }

  return (
    <div role="group" aria-label={title}>
      <Alert tone={tone} title={title} className={className}>
        <p>{description}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button
            ref={confirmRef}
            variant={confirmVariant}
            aria-disabled={pending}
            aria-busy={pending}
            onClick={() => {
              if (!pending) void onConfirm();
            }}
            onKeyDown={handleKeyDown}
          >
            {confirmLabel}
          </Button>
          <Button
            variant="ghost"
            aria-disabled={pending}
            onClick={() => {
              if (!pending) onCancel();
            }}
            onKeyDown={handleKeyDown}
          >
            {cancelLabel}
          </Button>
        </div>
      </Alert>
    </div>
  );
}
