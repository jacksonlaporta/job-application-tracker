import { Prisma } from "../generated/prisma/client";
import { ImportState } from "../generated/prisma/enums";
import { type CsvRowsResult, readCsvRows } from "./csv-rows";
import prisma from "./prisma";

const MISSING_FILE: CsvRowsResult = {
  ok: false,
  fileProblems: ["The file is no longer available. Upload it again."],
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

async function endImport(fileKey: string, data: Prisma.ImportUpdateInput): Promise<boolean> {
  try {
    await prisma.import.update({
      where: { fileKey, state: ImportState.InProgress },
      data,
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
  const details = finalDetails(file === null ? MISSING_FILE : readCsvRows(file));

  if (await endImport(fileKey, details)) {
    return details.state;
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
