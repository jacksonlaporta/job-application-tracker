const MAX_ID = 2147483647;

export function parseRecordId(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return id >= 1 && id <= MAX_ID ? id : null;
}
