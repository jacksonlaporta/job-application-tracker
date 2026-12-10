"use server";

import { refresh } from "next/cache";
import {
  validateApplicationInput,
  type ApplicationInputErrors,
} from "./validation";
import {
  removeApplication,
  saveApplication,
  setApplicationStage,
} from "./applications";
import { INVALID_ID_MESSAGE, parseApplicationId } from "./application-id";
import { validateStageChange } from "./stage-input";
import { logger } from "./logger";
import { readSession } from "./session";

export type ApplicationFormState = {
  errors: ApplicationInputErrors;
  message: string | null;
  values: { title: string; company: string; url: string };
};

export type StageFormState = {
  message: string | null;
};

export type DeleteFormState = {
  message: string | null;
};

function textOf(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value : "";
}

export async function createApplication(
  previousState: ApplicationFormState,
  formData: FormData,
): Promise<ApplicationFormState> {
  const raw = {
    title: formData.get("title"),
    company: formData.get("company"),
    url: formData.get("url"),
  };
  const values = {
    title: textOf(raw.title),
    company: textOf(raw.company),
    url: textOf(raw.url),
  };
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

  refresh();

  return {
    errors: {},
    message: null,
    values: { title: "", company: "", url: "" },
  };
}

export async function changeApplicationStage(
  previousState: StageFormState,
  formData: FormData,
): Promise<StageFormState> {
  let found: boolean;

  const result = validateStageChange({
    id: formData.get("id"),
    stage: formData.get("stage"),
  });

  if (!result.ok) {
    return { message: result.errors.stage ?? result.errors.id ?? null };
  }

  const { id, stage } = result.data;

  try {
    const session = await readSession();

    if (!session) {
      return {
        message: "Your session has ended. Please sign in again.",
      };
    }

    found = await setApplicationStage(id, stage, session.id);
  } catch (error) {
    logger.error("application.stage.failed", { error, applicationId: id });
    return { message: "The stage could not be saved. Please try again." };
  }

  if (!found) {
    return {
      message: "This application could not be found. It may have been removed.",
    };
  }

  refresh();

  return { message: null };
}

export async function deleteApplication(
  previousState: DeleteFormState,
  formData: FormData,
): Promise<DeleteFormState> {
  let found: boolean;

  const id = parseApplicationId(formData.get("id"));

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
