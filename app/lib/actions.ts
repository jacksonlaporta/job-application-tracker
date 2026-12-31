"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  validateApplicationEdit,
  validateApplicationInput,
  type ApplicationEditErrors,
} from "./validation";
import {
  removeApplication,
  saveApplication,
  setApplicationDetails,
} from "./applications";
import { logger } from "./logger";
import { parseRecordId } from "./record-id";
import { readSession } from "./session";

const INVALID_ID_MESSAGE =
  "This application could not be identified. Reload the page and try again";

export type ApplicationFormValues = {
  title: string;
  company: string;
  url: string;
  appliedOn: string;
  notes: string;
  stage?: string;
};

export type ApplicationFormState = {
  errors: ApplicationEditErrors;
  message: string | null;
  values: ApplicationFormValues | null;
};

export type DeleteFormState = {
  message: string | null;
};

function textOf(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

function readApplicationFields(formData: FormData) {
  const raw = {
    title: formData.get("title"),
    company: formData.get("company"),
    url: formData.get("url"),
    appliedOn: formData.get("appliedOn"),
    notes: formData.get("notes"),
  };
  const values: ApplicationFormValues = {
    title: textOf(raw.title),
    company: textOf(raw.company),
    url: textOf(raw.url),
    appliedOn: textOf(raw.appliedOn),
    notes: textOf(raw.notes),
  };

  return { raw, values };
}

export async function createApplication(
  previousState: ApplicationFormState,
  formData: FormData,
): Promise<ApplicationFormState> {
  const { raw, values } = readApplicationFields(formData);

  try {
    const session = await readSession();

    if (!session) {
      return {
        errors: {},
        message: "Your session has ended. Please sign in again.",
        values,
      };
    }

    const result = validateApplicationInput(raw);

    if (!result.ok) {
      return { errors: result.errors, message: null, values };
    }

    await saveApplication(result.data, session.id);
  } catch (error) {
    logger.error("application.create.failed", { error });
    return {
      errors: {},
      message: "The application could not be saved. Please try again.",
      values,
    };
  }

  redirect("/", "replace");
}

export async function editApplication(
  previousState: ApplicationFormState,
  formData: FormData,
): Promise<ApplicationFormState> {
  let found: boolean;

  const { raw, values: details } = readApplicationFields(formData);
  const stage = formData.get("stage");
  const values: ApplicationFormValues = { ...details, stage: textOf(stage) };
  const id = parseRecordId(formData.get("id"));

  if (id === null) {
    return { errors: {}, message: INVALID_ID_MESSAGE, values };
  }

  try {
    const session = await readSession();

    if (!session) {
      return {
        errors: {},
        message: "Your session has ended. Please sign in again.",
        values,
      };
    }

    const result = validateApplicationEdit({ ...raw, stage });

    if (!result.ok) {
      return { errors: result.errors, message: null, values };
    }

    found = await setApplicationDetails(id, result.data, session.id);
  } catch (error) {
    logger.error("application.edit.failed", { error, applicationId: id });
    return {
      errors: {},
      message: "The changes could not be saved. Please try again.",
      values,
    };
  }

  if (!found) {
    return {
      errors: {},
      message: "This application could not be found. It may have been removed.",
      values,
    };
  }

  redirect("/", "replace");
}

export async function deleteApplication(
  previousState: DeleteFormState,
  formData: FormData,
): Promise<DeleteFormState> {
  let found: boolean;

  const id = parseRecordId(formData.get("id"));

  if (id === null) {
    return { message: INVALID_ID_MESSAGE };
  }

  try {
    const session = await readSession();

    if (!session) {
      return {
        message: "Your session has ended. Please sign in again.",
      };
    }

    found = await removeApplication(id, session.id);
  } catch (error) {
    logger.error("application.delete.failed", { error, applicationId: id });
    return {
      message: "The application could not be deleted. Please try again.",
    };
  }

  if (!found) {
    return {
      message: "This application could not be found. It may have been removed.",
    };
  }

  refresh();

  return { message: null };
}
