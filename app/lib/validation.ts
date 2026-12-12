import { Stage } from "../generated/prisma/enums";
import { parseHttpUrl } from "./http-url";

export type NewApplication = {
  title: string;
  company: string;
  url: string | null;
};

export type ApplicationInputErrors = {
  title?: string;
  company?: string;
  url?: string;
};

export type ApplicationInputResult =
  | { ok: true; data: NewApplication }
  | { ok: false; errors: ApplicationInputErrors };

export type RawApplicationInput = {
  title: unknown;
  company: unknown;
  url: unknown;
};

export type ApplicationEdit = NewApplication & { stage: Stage };

export type ApplicationEditErrors = ApplicationInputErrors & {
  stage?: string;
};

export type ApplicationEditResult =
  | { ok: true; data: ApplicationEdit }
  | { ok: false; errors: ApplicationEditErrors };

export type RawApplicationEdit = RawApplicationInput & { stage: unknown };

const stages: readonly string[] = Object.values(Stage);

function isStage(value: unknown): value is Stage {
  return typeof value === "string" && stages.includes(value);
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function validateApplicationInput(
  raw: RawApplicationInput,
): ApplicationInputResult {
  const errors: ApplicationInputErrors = {};
  const title = cleanText(raw.title);
  const company = cleanText(raw.company);
  const urlText = cleanText(raw.url);
  let url: string | null = null;

  if (title === null) {
    errors.title = "Enter the job title";
  }

  if (company === null) {
    errors.company = "Enter the company's name";
  }

  if (urlText !== null) {
    const parsed = parseHttpUrl(urlText);

    if (parsed) {
      url = parsed.href;
    } else {
      errors.url =
        "Enter a URL that starts with http:// or https://, such as https://example.com/jobs/123";
    }
  }

  if (title === null || company === null || errors.url !== undefined) {
    return { ok: false, errors };
  }

  return { ok: true, data: { title, company, url } };
}

export function validateApplicationEdit(
  raw: RawApplicationEdit,
): ApplicationEditResult {
  const input = validateApplicationInput(raw);

  if (!isStage(raw.stage)) {
    return {
      ok: false,
      errors: {
        ...(input.ok ? {} : input.errors),
        stage: "Choose one of the stages in the list",
      },
    };
  }

  return input.ok
    ? { ok: true, data: { ...input.data, stage: raw.stage } }
    : input;
}
