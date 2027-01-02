/** Calendar days as "YYYY-MM-DD" in Pakistan time, for reports. */
export const pkDay = (at = Date.now()) => new Date(at + 5 * 3_600_000).toISOString().slice(0, 10);

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, n: number) =>
  new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) =>
  Math.round((utc(to) - utc(from)) / 86_400_000);

/** A real date, so "2026-02-31" is refused. */
export const isDay = (value: string | null | undefined): boolean =>
  !!value && /^20\d\d-\d\d-\d\d$/.test(value) && !Number.isNaN(utc(value)) && addDays(value, 0) === value;
