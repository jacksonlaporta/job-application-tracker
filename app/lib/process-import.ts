import { Prisma } from "../generated/prisma/client";
import { ImportState } from "../generated/prisma/enums";
import { type CsvRowsResult, readCsvRows } from "./csv-rows";
import { IMPORT_DEADLINE_MINUTES, IMPORT_DEADLINE_MS } from "./import-deadline";
import prisma from "./prisma";

const MISSING_FILE: CsvRowsResult = {
  ok: false,
  fileProblems: ["The file is no longer available. Upload it again."],
};

const LATE_FILE: CsvRowsResult = {
  ok: false,
  fileProblems: [
    `The import did not finish within ${IMPORT_DEADLINE_MINUTES} minutes, so no application was saved. Upload the file again.`,
  ],
};

export type ImportOutcome = "Finished" | "Refused" | "AlreadyProcessed";

function finalDetails(result: CsvRowsResult) {
  if (result.ok) {
    return {
      state: ImportState.Finished,
      rowCount: result.rows.length,
      applications: {
        createMany: { data: result.rows.map(({ row, data }) => ({ ...data, rowNumber: row })) },
      },
    };
  }

  return "fileProblems" in result
    ? { state: ImportState.Refused, fileProblems: result.fileProblems }
    : { state: ImportState.Refused, invalidRows: result.invalidRows };
}

async function endImport(fileKey: string, result: CsvRowsResult): Promise<boolean> {
  const inTime = { createdAt: { gt: new Date(Date.now() - IMPORT_DEADLINE_MS) } };

  try {
    await prisma.import.update({
      where: { fileKey, state: ImportState.InProgress, ...(result.ok && inTime) },
      data: finalDetails(result),
      select: { id: true },
    });

    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return false;
    }

    throw error;
  }
}

export async function processImport(
  fileKey: string,
  file: Uint8Array | null,
): Promise<ImportOutcome> {
  const result = file === null ? MISSING_FILE : readCsvRows(file);

  if (await endImport(fileKey, result)) {
    return result.ok ? "Finished" : "Refused";
  }

  if (result.ok && (await endImport(fileKey, LATE_FILE))) {
    return "Refused";
  }

  const processed = await prisma.import.findUnique({
    where: { fileKey },
    select: { id: true },
  });

  if (!processed) {
    throw new Error(`No import has the file key ${fileKey}.`);
  }

  return "AlreadyProcessed";
}
