import { CsvError, parse, type Options } from "csv-parse/sync";
import { Stage } from "../generated/prisma/enums";
import { type ApplicationEdit, validateApplicationEdit } from "./validation";

const CSV_MAX_ROWS = 1000;

const MAX_NAMES_LISTED = 20;

const MAX_NAME_LENGTH = 50;

const COLUMNS = ["title", "company", "url", "stage", "applied_on", "notes"] as const;

export type CsvColumn = (typeof COLUMNS)[number];

const COLUMN_NAMES: ReadonlySet<string> = new Set(COLUMNS);

const REQUIRED_COLUMNS: CsvColumn[] = ["title", "company"];

const FIELDS = {
  title: "title",
  company: "company",
  url: "url",
  stage: "stage",
  applied_on: "appliedOn",
  notes: "notes",
} as const satisfies Record<CsvColumn, keyof ApplicationEdit>;

const CSV_OPTIONS = {
  record_delimiter: ["\r\n", "\n"],
  relax_column_count: true,
} satisfies Options;

function list(items: readonly string[], type: Intl.ListFormatType) {
  return new Intl.ListFormat("en-GB", { type }).format(items);
}

const ALLOWED_COLUMNS = `The only columns are ${list(COLUMNS, "conjunction")}, written exactly like that.`;

const NOT_UTF8 =
  'The file is not in UTF-8. Save it as UTF-8, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const NUL_CHARACTER =
  'The file has a character that cannot be saved (code 0), which usually means that it was not saved as UTF-8. Save it as UTF-8, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const SEMICOLONS =
  'The columns are separated by semicolons. Save the file with commas between the columns, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const NO_ROWS =
  "The file has no rows. Write the column names in row 1, and one application in each row below it.";

const FILE_REASONS: Partial<Record<CsvColumn, string>> = {
  stage: `Use ${list(Object.values(Stage), "disjunction")}, written exactly like that, or leave the cell empty for ${Stage.Saved}`,
  applied_on: "Write the date as YYYY-MM-DD, such as 2026-12-19, for a day that exists",
};

const utf8 = new TextDecoder("utf-8", { fatal: true });

export type CsvRow = { row: number; data: ApplicationEdit };

export type CsvRowReason = { column: CsvColumn | null; reason: string };

export type InvalidCsvRow = { row: number; reasons: CsvRowReason[] };

export type CsvRowsResult =
  | { ok: true; rows: CsvRow[] }
  | { ok: false; fileProblems: string[] }
  | { ok: false; invalidRows: InvalidCsvRow[] };

type RowResult =
  | { ok: true; data: ApplicationEdit }
  | { ok: false; reasons: CsvRowReason[] };

type CsvRecord = { row: number; cells: string[] };

type ReadResult =
  | { ok: true; header: string[]; rows: CsvRecord[]; rowCount: number }
  | { ok: false; problem: string };

function isColumn(name: string): name is CsvColumn {
  return COLUMN_NAMES.has(name);
}

function isBlank(cells: string[]) {
  return cells.every((cell) => cell.trim() === "");
}

function decode(bytes: Uint8Array): string | null {
  try {
    return utf8.decode(bytes);
  } catch {
    return null;
  }
}

function quoteProblem(error: unknown): string {
  if (
    error instanceof CsvError &&
    typeof error.records === "number" &&
    typeof error.empty_lines === "number"
  ) {
    const row = error.records + error.empty_lines + 1;

    if (error.code === "CSV_QUOTE_NOT_CLOSED") {
      return `The quoted cell that begins on row ${row} is never closed. Add the double quote that ends it.`;
    }

    if (error.code === "INVALID_OPENING_QUOTE" || error.code === "CSV_INVALID_CLOSING_QUOTE") {
      return `Row ${row} has a double quote inside a cell. Put the whole cell in double quotes, and write each double quote inside it twice, as in "Dev 5"" screen".`;
    }
  }

  throw error;
}

function readRecords(text: string): ReadResult {
  try {
    const header = parse(text, { ...CSV_OPTIONS, skip_empty_lines: false, to: 1 })[0] ?? [];

    if (header.length === 1 && header[0].includes(";")) {
      return { ok: false, problem: SEMICOLONS };
    }

    const rows: CsvRecord[] = [];
    let rowCount = 0;

    parse(text, {
      ...CSV_OPTIONS,
      skip_empty_lines: true,
      on_record: (cells, { records, empty_lines }) => {
        const row = records + empty_lines;

        if (row > 1 && !isBlank(cells)) {
          rowCount += 1;

          if (rowCount <= CSV_MAX_ROWS) {
            rows.push({ row, cells });
          }
        }

        return null;
      },
    });

    return { ok: true, header, rows, rowCount };
  } catch (error) {
    return { ok: false, problem: quoteProblem(error) };
  }
}

function quoted(name: string) {
  const characters = [...name];

  return characters.length > MAX_NAME_LENGTH
    ? `"${characters.slice(0, MAX_NAME_LENGTH).join("")}…"`
    : `"${name}"`;
}

function unknownColumnsProblem(names: string[]): string {
  const listed = names.slice(0, MAX_NAMES_LISTED).map(quoted);
  const others = names.length - listed.length;

  if (others > 0) {
    listed.push(`${others.toLocaleString("en-GB")} more`);
  }

  const columns = names.length === 1 ? "a column" : "columns";

  return `The header has ${columns} named ${list(listed, "conjunction")}. ${ALLOWED_COLUMNS}`;
}

function headerProblems(header: string[]): string[] {
  const counts = new Map<string, number>();
  const repeated: CsvColumn[] = [];

  for (const name of header) {
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);

    if (count === 2 && isColumn(name)) {
      repeated.push(name);
    }
  }

  const unknown = [...counts.keys()].filter((name) => name !== "" && !isColumn(name));
  const problems: string[] = [];

  if (unknown.length > 0) {
    problems.push(unknownColumnsProblem(unknown));
  }

  for (const column of REQUIRED_COLUMNS) {
    if (!counts.has(column)) {
      problems.push(`The header has no "${column}" column, which every file needs.`);
    }
  }

  if (counts.has("")) {
    problems.push(`The header has a column with no name. ${ALLOWED_COLUMNS}`);
  }

  for (const column of repeated) {
    problems.push(`The header has more than one "${column}" column.`);
  }

  return problems;
}

function fileProblems(header: string[], rowCount: number): string[] {
  if (rowCount === 0 && isBlank(header)) {
    return [NO_ROWS];
  }

  const problems = headerProblems(header);

  if (rowCount === 0) {
    problems.push(NO_ROWS);
  }

  if (rowCount > CSV_MAX_ROWS) {
    problems.push(
      `The file has ${rowCount.toLocaleString("en-GB")} rows. A file can have at most ${CSV_MAX_ROWS.toLocaleString("en-GB")}.`,
    );
  }

  return problems;
}

function cellCount(count: number) {
  return count === 1 ? "1 cell" : `${count} cells`;
}

function readRow(columns: CsvColumn[], cells: string[]): RowResult {
  if (cells.length !== columns.length) {
    return {
      ok: false,
      reasons: [
        {
          column: null,
          reason: `The row has ${cellCount(cells.length)}, and the header has ${columns.length}`,
        },
      ],
    };
  }

  const cell = new Map(columns.map((column, index) => [column, cells[index]]));
  const stage = cell.get("stage") ?? "";

  const result = validateApplicationEdit({
    title: cell.get("title"),
    company: cell.get("company"),
    url: cell.get("url"),
    appliedOn: cell.get("applied_on"),
    notes: cell.get("notes"),
    stage: stage === "" ? Stage.Saved : stage,
  });

  if (result.ok) {
    return result;
  }

  return {
    ok: false,
    reasons: columns.flatMap((column) => {
      const message = result.errors[FIELDS[column]];
      return message === undefined ? [] : [{ column, reason: FILE_REASONS[column] ?? message }];
    }),
  };
}

export function readCsvRows(bytes: Uint8Array): CsvRowsResult {
  const text = decode(bytes);

  if (text === null) {
    return { ok: false, fileProblems: [NOT_UTF8] };
  }

  if (text.includes("\0")) {
    return { ok: false, fileProblems: [NUL_CHARACTER] };
  }

  const read = readRecords(text);

  if (!read.ok) {
    return { ok: false, fileProblems: [read.problem] };
  }

  const { header, rows, rowCount } = read;
  const problems = fileProblems(header, rowCount);

  if (problems.length > 0) {
    return { ok: false, fileProblems: problems };
  }

  const columns = header.filter(isColumn);
  const accepted: CsvRow[] = [];
  const invalidRows: InvalidCsvRow[] = [];

  for (const { row, cells } of rows) {
    const result = readRow(columns, cells);

    if (result.ok) {
      accepted.push({ row, data: result.data });
    } else {
      invalidRows.push({ row, reasons: result.reasons });
    }
  }

  return invalidRows.length > 0 ? { ok: false, invalidRows } : { ok: true, rows: accepted };
}
