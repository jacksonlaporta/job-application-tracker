import { Stage } from "../generated/prisma/enums";
import { INVALID_ID_MESSAGE, parseApplicationId } from "./application-id";

export type StageChange = {
  id: number;
  stage: Stage;
};

export type StageChangeErrors = {
  id?: string;
  stage?: string;
};

export type StageChangeResult =
  | { ok: true; data: StageChange }
  | { ok: false; errors: StageChangeErrors };

export type RawStageChange = {
  id: unknown;
  stage: unknown;
};

const stages: readonly string[] = Object.values(Stage);

function isApplicationStage(value: unknown): value is Stage {
  return typeof value === "string" && stages.includes(value);
}

export function validateStageChange(raw: RawStageChange): StageChangeResult {
  const errors: StageChangeErrors = {};
  const id = parseApplicationId(raw.id);

  if (id === null) {
    errors.id = INVALID_ID_MESSAGE;
  }

  if (!isApplicationStage(raw.stage)) {
    errors.stage = "Choose one of the stages in the list";
  }

  if (id === null || !isApplicationStage(raw.stage)) {
    return { ok: false, errors };
  }

  return { ok: true, data: { id, stage: raw.stage } };
}
