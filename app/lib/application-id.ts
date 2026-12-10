const MAX_ID = 2147483647;

export const INVALID_ID_MESSAGE =
  "This application could not be identified. Reload the page and try again";

export function parseApplicationId(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return id >= 1 && id <= MAX_ID ? id : null;
}
