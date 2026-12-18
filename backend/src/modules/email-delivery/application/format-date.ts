const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;

export const LIMA_ZONE_LABEL = 'Lima, UTC−5';

const LIMA_DATE_TIME = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatDeadline(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) throw new RangeError('Fecha de plazo no válida.');
  const values = Object.fromEntries(LIMA_DATE_TIME.formatToParts(date).map((part) => [part.type, part.value]));
  const month = MONTHS[Number(values.month) - 1];
  return `${Number(values.day)} ${month} ${values.year}, ${values.hour}:${values.minute} · ${LIMA_ZONE_LABEL}`;
}
