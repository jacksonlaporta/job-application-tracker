import { z } from "zod";
import { Stage } from "../generated/prisma/enums";
import { parseHttpUrl } from "./http-url";
import { NOTES_MAX_LENGTH } from "./notes-limit";

function requiredText(message: string) {
  return z.string({ error: message }).trim().min(1, { error: message });
}

const optionalHttpUrl = z
  .string()
  .trim()
  .catch("")
  .transform((text, context) => {
    if (text === "") {
      return null;
    }

    const parsed = parseHttpUrl(text);

    if (!parsed) {
      context.addIssue({
        code: "custom",
        message:
          "Enter a URL that starts with http:// or https://, such as https://example.com/jobs/123",
      });
      return z.NEVER;
    }

    return parsed.href;
  });

const optionalApplicationDay = z
  .string()
  .trim()
  .catch("")
  .transform((text, context) => {
    if (text === "") {
      return null;
    }

    if (!z.iso.date().safeParse(text).success || text.startsWith("0000-")) {
      context.addIssue({ code: "custom", message: "Enter a valid date" });
      return z.NEVER;
    }

    return new Date(text);
  });

const optionalNotes = z
  .string()
  .catch("")
  .transform((text, context) => {
    const notes = text.replaceAll("\r\n", "\n").trim();

    if (notes === "") {
      return null;
    }

    if (notes.length > NOTES_MAX_LENGTH) {
      context.addIssue({
        code: "custom",
        message: "Use 5,000 characters or fewer",
      });
      return z.NEVER;
    }

    return notes;
  });

const newApplicationSchema = z.object({
  title: requiredText("Enter the job title"),
  company: requiredText("Enter the company's name"),
  url: optionalHttpUrl,
  appliedOn: optionalApplicationDay,
  notes: optionalNotes,
});

const applicationEditSchema = newApplicationSchema.extend({
  stage: z.enum(Stage, { error: "Choose one of the stages in the list" }),
});

export type NewApplication = z.infer<typeof newApplicationSchema>;

export type ApplicationEdit = z.infer<typeof applicationEditSchema>;

type FieldErrors<Data> = Partial<Record<keyof Data, string>>;

type ValidationResult<Data> =
  | { ok: true; data: Data }
  | { ok: false; errors: FieldErrors<Data> };

export type ApplicationEditErrors = FieldErrors<ApplicationEdit>;

function validate<Data>(
  schema: z.ZodType<Data>,
  raw: Record<keyof Data, unknown>,
): ValidationResult<Data> {
  const result = schema.safeParse(raw);

  if (result.success) {
    return { ok: true, data: result.data };
  }

  const errors: FieldErrors<Data> = {};

  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof Data;
    errors[field] ??= issue.message;
  }

  return { ok: false, errors };
}

export function validateApplicationInput(
  raw: Record<keyof NewApplication, unknown>,
) {
  return validate(newApplicationSchema, raw);
}

export function validateApplicationEdit(
  raw: Record<keyof ApplicationEdit, unknown>,
) {
  return validate(applicationEditSchema, raw);
}
