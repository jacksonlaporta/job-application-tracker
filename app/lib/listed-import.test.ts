import { ImportState } from "../generated/prisma/enums";
import { toListedImport } from "./listed-import";

const CREATED_AT = new Date("2026-12-31T14:05:00Z");
const MINUTE_MS = 60 * 1000;
const YEAR_MS = 365 * 24 * 60 * MINUTE_MS;

const IN_PROGRESS = { state: ImportState.InProgress, rowCount: null };
const REFUSED = { state: ImportState.Refused, rowCount: null };

function finished(rowCount: number) {
  return { state: ImportState.Finished, rowCount };
}

function listedAt(ageMs: number, details: { state: ImportState; rowCount: number | null }) {
  return toListedImport(
    { id: 7, createdAt: CREATED_AT, ...details },
    new Date(CREATED_AT.getTime() + ageMs),
  );
}

describe("toListedImport", () => {
  it("shows an import in progress as in progress just before 16 minutes, and as not finished at exactly 16", () => {
    expect(listedAt(0, IN_PROGRESS)).toMatchObject({ state: "In progress" });
    expect(listedAt(16 * MINUTE_MS - 1, IN_PROGRESS)).toMatchObject({ state: "In progress" });
    expect(listedAt(16 * MINUTE_MS, IN_PROGRESS)).toMatchObject({ state: "Not finished" });
    expect(listedAt(YEAR_MS, IN_PROGRESS)).toMatchObject({ state: "Not finished" });
  });

  it.each([0, 16 * MINUTE_MS, YEAR_MS])(
    "shows a finished and a refused import as they are when they are %i ms old",
    (ageMs) => {
      expect(listedAt(ageMs, finished(3))).toMatchObject({ state: "Finished" });
      expect(listedAt(ageMs, REFUSED)).toMatchObject({ state: "Refused" });
    },
  );

  it.each([
    [1, "1 application"],
    [3, "3 applications"],
    [1000, "1,000 applications"],
  ])("gives a finished import with a row count of %i the count %s", (rowCount, count) => {
    expect(listedAt(0, finished(rowCount))).toMatchObject({ count });
  });

  it("names an import by the date and time of its upload in London, and keeps its id", () => {
    expect(listedAt(0, IN_PROGRESS)).toEqual({
      id: 7,
      createdAt: "2026-12-31T14:05:00.000Z",
      name: "31 December 2026 at 14:05 GMT",
      state: "In progress",
    });
  });
});
