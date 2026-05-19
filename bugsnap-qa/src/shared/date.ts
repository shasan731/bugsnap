function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

function toDate(input?: string | Date): Date {
  if (!input) {
    return new Date();
  }

  const date = input instanceof Date ? input : new Date(input);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function timezoneOffset(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absMinutes = Math.abs(offsetMinutes);
  return `${sign}${pad(Math.floor(absMinutes / 60))}:${pad(absMinutes % 60)}`;
}

export function formatDateTime(input?: string | Date): string {
  const date = toDate(input);
  return [
    date.getFullYear(),
    "-",
    pad(date.getMonth() + 1),
    "-",
    pad(date.getDate()),
    " ",
    pad(date.getHours()),
    ":",
    pad(date.getMinutes()),
    ":",
    pad(date.getSeconds()),
    " ",
    `(UTC${timezoneOffset(date)})`
  ].join("");
}

export function formatIsoDateTime(input?: string | Date): string {
  return toDate(input).toISOString();
}

export function formatTimestampForFile(input?: string | Date): string {
  const date = toDate(input);
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    "-",
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join("");
}
