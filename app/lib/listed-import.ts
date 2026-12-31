import { ImportState } from "../generated/prisma/enums";
import { IMPORT_DEADLINE_MS } from "./import-deadline";
import { formatImportTime } from "./import-time";

const NOT_FINISHED_AFTER_MS = IMPORT_DEADLINE_MS + 60 * 1000;

export type ListedImport = { id: number; createdAt: string; name: string } & (
  | { state: "In progress" | "Refused" | "Not finished" }
  | { state: "Finished"; count: string }
);

type StoredImport = {
  id: number;
  state: ImportState;
  rowCount: number | null;
  createdAt: Date;
};

function applicationCount(count: number) {
  return count === 1 ? "1 application" : `${count.toLocaleString("en-GB")} applications`;
}

export function toListedImport(
  { id, state, rowCount, createdAt }: StoredImport,
  now: Date,
): ListedImport {
  const listed = { id, createdAt: createdAt.toISOString(), name: formatImportTime(createdAt) };

  if (state === ImportState.Finished) {
    return { ...listed, state, count: applicationCount(rowCount ?? 0) };
  }

  if (state === ImportState.Refused) {
    return { ...listed, state };
  }

  const ageMs = now.getTime() - createdAt.getTime();

  return { ...listed, state: ageMs < NOT_FINISHED_AFTER_MS ? "In progress" : "Not finished" };
}
