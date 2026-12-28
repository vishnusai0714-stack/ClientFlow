/** Helpers for HTML date inputs. Dates without a time use local day boundaries. */

export function toDateInput(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Start dates begin at 00:00 local time. */
export function dateInputToStartIso(value: string): string {
  return new Date(`${value}T00:00:00`).toISOString();
}

/** Due dates and deadlines end at 23:59:59 local time, so they expire after that day. */
export function dateInputToEndIso(value: string): string {
  return new Date(`${value}T23:59:59`).toISOString();
}

export function shiftDateInput(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateInput(date);
}
