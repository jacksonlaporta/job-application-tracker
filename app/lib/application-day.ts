const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDay(day: Date): string {
  return dayFormat.format(day);
}

export function toDayInputValue(day: Date | null): string {
  return day === null ? "" : day.toISOString().slice(0, 10);
}
