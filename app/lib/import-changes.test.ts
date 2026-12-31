import { describeChanges } from "./import-changes";
import type { ListedImport } from "./listed-import";

const FIRST = {
  id: 1,
  createdAt: "2026-12-31T14:05:00.000Z",
  name: "31 December 2026 at 14:05 GMT",
};

const SECOND = {
  id: 2,
  createdAt: "2026-12-31T14:07:00.000Z",
  name: "31 December 2026 at 14:07 GMT",
};

const IN_PROGRESS = { state: "In progress" } as const;
const FINISHED = { state: "Finished", count: "3 applications" } as const;
const REFUSED = { state: "Refused" } as const;
const NOT_FINISHED = { state: "Not finished" } as const;

describe("describeChanges", () => {
  it.each<[string, ListedImport, string]>([
    [
      "Finished",
      { ...FIRST, ...FINISHED },
      "The import of 31 December 2026 at 14:05 GMT is finished: 3 applications.",
    ],
    [
      "Refused",
      { ...FIRST, ...REFUSED },
      "The import of 31 December 2026 at 14:05 GMT was refused. The list links to its reasons.",
    ],
    [
      "Not finished",
      { ...FIRST, ...NOT_FINISHED },
      "The import of 31 December 2026 at 14:05 GMT did not finish. Upload the file again.",
    ],
  ])("names an import in progress that has changed to %s", (_state, changed, text) => {
    expect(describeChanges([{ ...FIRST, ...IN_PROGRESS }], [changed])).toBe(text);
  });

  it("names an import shown as not finished that ends after all", () => {
    expect(
      describeChanges([{ ...FIRST, ...NOT_FINISHED }], [{ ...FIRST, ...REFUSED }]),
    ).toBe(
      "The import of 31 December 2026 at 14:05 GMT was refused. The list links to its reasons.",
    );
  });

  it("names every import that has changed, in the order of the list", () => {
    expect(
      describeChanges(
        [
          { ...SECOND, ...IN_PROGRESS },
          { ...FIRST, ...IN_PROGRESS },
        ],
        [
          { ...SECOND, ...REFUSED },
          { ...FIRST, ...FINISHED },
        ],
      ),
    ).toBe(
      "The import of 31 December 2026 at 14:07 GMT was refused. The list links to its reasons. The import of 31 December 2026 at 14:05 GMT is finished: 3 applications.",
    );
  });

  it("leaves out an import that keeps its state", () => {
    expect(
      describeChanges(
        [
          { ...SECOND, ...IN_PROGRESS },
          { ...FIRST, ...REFUSED },
        ],
        [
          { ...SECOND, ...FINISHED },
          { ...FIRST, ...REFUSED },
        ],
      ),
    ).toBe("The import of 31 December 2026 at 14:07 GMT is finished: 3 applications.");
  });

  it("says nothing when no import has changed", () => {
    const imports: ListedImport[] = [
      { ...SECOND, ...IN_PROGRESS },
      { ...FIRST, ...FINISHED },
    ];

    expect(describeChanges(imports, structuredClone(imports))).toBe("");
  });

  it("says nothing of a new import that is in progress", () => {
    expect(describeChanges([], [{ ...FIRST, ...IN_PROGRESS }])).toBe("");
  });

  it("names a new import that had already ended when it was first read", () => {
    expect(describeChanges([], [{ ...FIRST, ...FINISHED }])).toBe(
      "The import of 31 December 2026 at 14:05 GMT is finished: 3 applications.",
    );
  });
});
