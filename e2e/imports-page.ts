import type { Page } from "@playwright/test";

export const NEXT_READING = { timeout: 10_000 };

export function importRows(page: Page) {
  return page.getByRole("region", { name: "Recent imports" }).getByRole("listitem");
}

export function reasonsOf(page: Page) {
  return page.getByRole("region", { name: "Reasons" });
}

export function announcement(page: Page) {
  return page.locator('p.sr-only[aria-live="polite"]');
}
