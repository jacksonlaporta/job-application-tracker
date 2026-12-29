import { readCsvRows } from "./csv-rows";

function csv(text: string) {
  return new TextEncoder().encode(text);
}

function utf16(text: string) {
  return new Uint8Array(Buffer.from(text, "utf16le"));
}

function application(
  row: number,
  title: string,
  company: string,
  details: Record<string, unknown> = {},
) {
  return {
    row,
    data: {
      title,
      company,
      url: null,
      stage: "Saved",
      appliedOn: null,
      notes: null,
      ...details,
    },
  };
}

const ALLOWED_COLUMNS =
  "The only columns are title, company, url, stage, applied_on and notes, written exactly like that.";

const NO_ROWS =
  "The file has no rows. Write the column names in row 1, and one application in each row below it.";

const NOT_UTF8 =
  'The file is not in UTF-8. Save it as UTF-8, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const NUL_CHARACTER =
  'The file has a character that cannot be saved (code 0), which usually means that it was not saved as UTF-8. Save it as UTF-8, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const SEMICOLONS =
  'The columns are separated by semicolons. Save the file with commas between the columns, such as "CSV UTF-8 (Comma delimited)" in Excel.';

const STAGE_REASON =
  "Use Saved, Applied, Interview or Closed, written exactly like that, or leave the cell empty for Saved";

const DATE_REASON =
  "Write the date as YYYY-MM-DD, such as 2026-12-19, for a day that exists";

function rowsOf(count: number) {
  return Array.from({ length: count }, (_, index) => `Engineer ${index + 1},Google`);
}

describe("readCsvRows", () => {
  describe("the header", () => {
    it("accepts a file with only the title and company columns", () => {
      expect(readCsvRows(csv("title,company\nSoftware Engineer,Google\n"))).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google")],
      });
    });

    it("accepts the six columns in any order", () => {
      const file = [
        "notes,stage,applied_on,url,company,title",
        "First call.,Applied,2026-12-19,https://example.com/jobs/1,Google,Software Engineer",
      ].join("\n");

      expect(readCsvRows(csv(file))).toEqual({
        ok: true,
        rows: [
          application(2, "Software Engineer", "Google", {
            url: "https://example.com/jobs/1",
            stage: "Applied",
            appliedOn: new Date("2026-12-19T00:00:00.000Z"),
            notes: "First call.",
          }),
        ],
      });
    });

    it.each([
      ["title", "company\nGoogle\n"],
      ["company", "title\nSoftware Engineer\n"],
    ])("refuses a header with no %s column, and names it", (column, file) => {
      expect(readCsvRows(csv(file))).toEqual({
        ok: false,
        fileProblems: [`The header has no "${column}" column, which every file needs.`],
      });
    });

    it("refuses a column whose name is not one of the six, and names it", () => {
      expect(readCsvRows(csv("title,company,salary\nSoftware Engineer,Google,50000\n"))).toEqual({
        ok: false,
        fileProblems: [`The header has a column named "salary". ${ALLOWED_COLUMNS}`],
      });
    });

    it.each([
      ["Title,company", "Title", "title"],
      ["title, company", " company", "company"],
    ])(
      "compares the names exactly, so %p has an unknown column and lacks a required one",
      (header, unknown, missing) => {
        expect(readCsvRows(csv(`${header}\nSoftware Engineer,Google\n`))).toEqual({
          ok: false,
          fileProblems: [
            `The header has a column named "${unknown}". ${ALLOWED_COLUMNS}`,
            `The header has no "${missing}" column, which every file needs.`,
          ],
        });
      },
    );

    it("refuses a column with no name", () => {
      expect(readCsvRows(csv("title,company,\nSoftware Engineer,Google,\n"))).toEqual({
        ok: false,
        fileProblems: [`The header has a column with no name. ${ALLOWED_COLUMNS}`],
      });
    });

    it("refuses a column named twice, and names it", () => {
      expect(
        readCsvRows(csv("title,company,title\nSoftware Engineer,Google,Software Engineer\n")),
      ).toEqual({
        ok: false,
        fileProblems: ['The header has more than one "title" column.'],
      });
    });

    it("names each problem of the header once, however often its column appears", () => {
      const header = "title,company,salary,,salary,,company,company";

      expect(readCsvRows(csv(`${header}\nSoftware Engineer,Google,1,,1,,Google,Google\n`))).toEqual({
        ok: false,
        fileProblems: [
          `The header has a column named "salary". ${ALLOWED_COLUMNS}`,
          `The header has a column with no name. ${ALLOWED_COLUMNS}`,
          'The header has more than one "company" column.',
        ],
      });
    });

    it("reports every problem of the header at once", () => {
      expect(
        readCsvRows(csv("Title,company,company,salary\nSoftware Engineer,Google,Google,50000\n")),
      ).toEqual({
        ok: false,
        fileProblems: [
          `The header has a column named "Title". ${ALLOWED_COLUMNS}`,
          'The header has more than one "company" column.',
          `The header has a column named "salary". ${ALLOWED_COLUMNS}`,
          'The header has no "title" column, which every file needs.',
        ],
      });
    });

    it("refuses a file separated by semicolons, and asks for commas", () => {
      expect(
        readCsvRows(csv("title;company;notes\nSoftware Engineer;Google;First call.\n")),
      ).toEqual({ ok: false, fileProblems: [SEMICOLONS] });
    });

    it("asks for commas when a file separated by semicolons has a cell in quotes", () => {
      const file = 'title;company;notes\nSoftware Engineer;Google;"First call;\nSecond call."\n';

      expect(readCsvRows(csv(file))).toEqual({ ok: false, fileProblems: [SEMICOLONS] });
    });
  });

  describe("the text", () => {
    it("accepts a file that begins with a byte order mark, and reads its first column as title", () => {
      const file = new Uint8Array([
        0xef,
        0xbb,
        0xbf,
        ...csv("title,company\nSoftware Engineer,Google\n"),
      ]);

      expect(readCsvRows(file)).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google")],
      });
    });

    it("refuses a file that is not UTF-8, and asks for UTF-8", () => {
      const windows1252 = new Uint8Array([
        ...csv("title,company\nBarista,Caf"),
        0xe9,
        ...csv("\n"),
      ]);

      expect(readCsvRows(windows1252)).toEqual({ ok: false, fileProblems: [NOT_UTF8] });
    });

    it.each([
      ["a NUL in a cell", csv("title,company\nSoftware\0Engineer,Google\n")],
      ["a NUL in the header", csv("title\0,company\nSoftware Engineer,Google\n")],
      [
        "a UTF-16 file with no byte order mark and its header in double quotes",
        utf16('"title","company"\n"Software Engineer","Google"\n'),
      ],
      [
        "a UTF-16 file with no byte order mark and semicolons between its columns",
        utf16("title;company\nSoftware Engineer;Google\n"),
      ],
      ["a file made only of NUL characters", new Uint8Array(1024)],
    ])("refuses %s, and says that the file has a character that cannot be saved", (_, file) => {
      expect(readCsvRows(file)).toEqual({ ok: false, fileProblems: [NUL_CHARACTER] });
    });

    it("refuses a UTF-16 file with a byte order mark as not UTF-8, although it is full of NUL characters", () => {
      const file = new Uint8Array([0xff, 0xfe, ...utf16("title,company\nSoftware Engineer,Google\n")]);

      expect(readCsvRows(file)).toEqual({ ok: false, fileProblems: [NOT_UTF8] });
    });

    it.each([
      ["CRLF", "title,company\r\nSoftware Engineer,Google\r\nData Analyst,Monzo\r\n"],
      ["LF", "title,company\nSoftware Engineer,Google\nData Analyst,Monzo\n"],
      ["CRLF and LF in the same file", "title,company\r\nSoftware Engineer,Google\nData Analyst,Monzo\r\n"],
    ])("accepts rows that end in %s", (_, file) => {
      expect(readCsvRows(csv(file))).toEqual({
        ok: true,
        rows: [
          application(2, "Software Engineer", "Google"),
          application(3, "Data Analyst", "Monzo"),
        ],
      });
    });

    it("reads a cell in double quotes whole, with its commas, doubled quotes and line breaks", () => {
      const file = 'title,company,notes\nSoftware Engineer,"Google, London","Said ""yes"".\nCall back on Monday."\n';

      expect(readCsvRows(csv(file))).toEqual({
        ok: true,
        rows: [
          application(2, "Software Engineer", "Google, London", {
            notes: 'Said "yes".\nCall back on Monday.',
          }),
        ],
      });
    });

    it("refuses an unclosed double quote, and gives the row where the quoted cell begins", () => {
      const file = [
        "title,company,notes",
        'Software Engineer,Google,"First call.',
        'Second call."',
        'Data Analyst,Monzo,"Waiting for an answer.',
        "Tester,Wise,",
        "Designer,Ocado,",
      ].join("\n");

      expect(readCsvRows(csv(file))).toEqual({
        ok: false,
        fileProblems: [
          "The quoted cell that begins on row 3 is never closed. Add the double quote that ends it.",
        ],
      });
    });

    it("refuses a double quote inside a cell that is not in quotes, and gives its row", () => {
      const file = [
        "title,company,notes",
        'Software Engineer,Google,"First call.',
        'Second call."',
        'Dev 5" screen,Acme,',
      ].join("\n");

      expect(readCsvRows(csv(file))).toEqual({
        ok: false,
        fileProblems: [
          'Row 3 has a double quote inside a cell. Put the whole cell in double quotes, and write each double quote inside it twice, as in "Dev 5"" screen".',
        ],
      });
    });

    it("refuses text after the closing double quote of a cell, and gives its row", () => {
      const file = 'title,company\nData Analyst,Monzo\n"Software Engineer" (London),Google\n';

      expect(readCsvRows(csv(file))).toEqual({
        ok: false,
        fileProblems: [
          'Row 3 has a double quote inside a cell. Put the whole cell in double quotes, and write each double quote inside it twice, as in "Dev 5"" screen".',
        ],
      });
    });

    it.each([
      ["an empty file", ""],
      ["a header with no rows", "title,company"],
      ["a header with no rows and a line break", "title,company\n"],
      ["a file whose rows are all blank", "title,company\n\n,\n  ,  \n"],
    ])("refuses %s, and says that it has no rows", (_, file) => {
      expect(readCsvRows(csv(file))).toEqual({ ok: false, fileProblems: [NO_ROWS] });
    });
  });

  describe("row numbers", () => {
    it("numbers the header row 1 and the first row below it 2, as a spreadsheet does", () => {
      expect(
        readCsvRows(csv("title,company\nSoftware Engineer,Google\nData Analyst,Monzo\n")),
      ).toEqual({
        ok: true,
        rows: [
          application(2, "Software Engineer", "Google"),
          application(3, "Data Analyst", "Monzo"),
        ],
      });
    });

    it("counts a notes cell with a line break as one row", () => {
      const file = 'title,company,notes\nSoftware Engineer,Google,"First call.\nSecond call."\nData Analyst,Monzo,\n';

      expect(readCsvRows(csv(file))).toEqual({
        ok: true,
        rows: [
          application(2, "Software Engineer", "Google", { notes: "First call.\nSecond call." }),
          application(3, "Data Analyst", "Monzo"),
        ],
      });
    });

    it.each(["", ",", ",,,", "  ,  "])(
      "skips the blank row %p, and counts it in the numbering",
      (blank) => {
        const file = `title,company\nSoftware Engineer,Google\n${blank}\nData Analyst,Monzo\n`;

        expect(readCsvRows(csv(file))).toEqual({
          ok: true,
          rows: [
            application(2, "Software Engineer", "Google"),
            application(4, "Data Analyst", "Monzo"),
          ],
        });
      },
    );

    it("accepts 1,000 rows below the header", () => {
      const result = readCsvRows(csv(["title,company", ...rowsOf(1000)].join("\n")));

      expect(result.ok && result.rows.length).toBe(1000);
      expect(result.ok && result.rows.at(-1)).toEqual(application(1001, "Engineer 1000", "Google"));
    });

    it("refuses 1,001 rows below the header, and gives the limit", () => {
      expect(readCsvRows(csv(["title,company", ...rowsOf(1001)].join("\n")))).toEqual({
        ok: false,
        fileProblems: ["The file has 1,001 rows. A file can have at most 1,000."],
      });
    });

    it("leaves blank rows out of the limit", () => {
      const result = readCsvRows(csv(["title,company", ...rowsOf(1000), "", ",", ""].join("\n")));

      expect(result.ok && result.rows.length).toBe(1000);
    });

    it("gives the rows the same numbers each time it reads the same file", () => {
      const file = csv("title,company\nSoftware Engineer,Google\n\nData Analyst,Monzo\n");
      const numbers = () => {
        const result = readCsvRows(file);
        return result.ok ? result.rows.map(({ row }) => row) : [];
      };

      expect(numbers()).toEqual([2, 4]);
      expect(numbers()).toEqual([2, 4]);
    });
  });

  describe("the rules of each row", () => {
    it.each([
      ["more", "Software Engineer,Google,London", "The row has 3 cells, and the header has 2"],
      ["fewer", "Software Engineer", "The row has 1 cell, and the header has 2"],
    ])("refuses a row with %s cells than the header, and gives both numbers", (_, row, reason) => {
      expect(readCsvRows(csv(`title,company\n${row}\n`))).toEqual({
        ok: false,
        invalidRows: [{ row: 2, reasons: [{ column: null, reason }] }],
      });
    });

    it("trims the job title and the company, and turns empty optional cells into null", () => {
      const file = "title,company,url,stage,applied_on,notes\n  Software Engineer , Google ,,,,\n";

      expect(readCsvRows(csv(file))).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google")],
      });
    });

    it.each([
      ["title", " ,Google", "Enter the job title"],
      ["company", "Software Engineer,", "Enter the company's name"],
    ])("refuses an empty %s, with the form's reason", (column, row, reason) => {
      expect(readCsvRows(csv(`title,company\n${row}\n`))).toEqual({
        ok: false,
        invalidRows: [{ row: 2, reasons: [{ column, reason }] }],
      });
    });

    it("accepts an https URL, in the form the forms save it", () => {
      expect(
        readCsvRows(csv("title,company,url\nSoftware Engineer,Google,https://www.google.co.uk\n")),
      ).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google", { url: "https://www.google.co.uk/" })],
      });
    });

    it.each(["ftp://example.com/jobs/1", "example.com/jobs/1"])(
      "refuses the URL %p, with the form's reason",
      (url) => {
        expect(readCsvRows(csv(`title,company,url\nSoftware Engineer,Google,${url}\n`))).toEqual({
          ok: false,
          invalidRows: [
            {
              row: 2,
              reasons: [
                {
                  column: "url",
                  reason:
                    "Enter a URL that starts with http:// or https://, such as https://example.com/jobs/123",
                },
              ],
            },
          ],
        });
      },
    );

    it("accepts notes of 5,000 characters, counting each line break as one", () => {
      const file = `title,company,notes\r\nSoftware Engineer,Google,"${"a\r\n".repeat(2499)}aa"\r\n`;

      expect(readCsvRows(csv(file))).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google", { notes: `${"a\n".repeat(2499)}aa` })],
      });
    });

    it("refuses notes of 5,001 characters, with the form's reason", () => {
      const file = `title,company,notes\nSoftware Engineer,Google,${"a".repeat(5001)}\n`;

      expect(readCsvRows(csv(file))).toEqual({
        ok: false,
        invalidRows: [
          { row: 2, reasons: [{ column: "notes", reason: "Use 5,000 characters or fewer" }] },
        ],
      });
    });

    it.each(["Saved", "Applied", "Interview", "Closed"])("accepts the stage %s", (stage) => {
      expect(readCsvRows(csv(`title,company,stage\nSoftware Engineer,Google,${stage}\n`))).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google", { stage })],
      });
    });

    it("gives an empty stage cell the stage Saved", () => {
      expect(readCsvRows(csv("title,company,stage\nSoftware Engineer,Google,\n"))).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google", { stage: "Saved" })],
      });
    });

    it.each(["applied", "toString", "Archived", " Applied"])(
      "refuses the stage %p, and lists the four",
      (stage) => {
        expect(readCsvRows(csv(`title,company,stage\nSoftware Engineer,Google,${stage}\n`))).toEqual({
          ok: false,
          invalidRows: [{ row: 2, reasons: [{ column: "stage", reason: STAGE_REASON }] }],
        });
      },
    );

    it.each([
      ["2026-12-19", "2026-12-19T00:00:00.000Z"],
      ["0001-01-01", "0001-01-01T00:00:00.000Z"],
    ])("turns the date %p into that day at midnight UTC", (appliedOn, expected) => {
      expect(
        readCsvRows(csv(`title,company,applied_on\nSoftware Engineer,Google,${appliedOn}\n`)),
      ).toEqual({
        ok: true,
        rows: [application(2, "Software Engineer", "Google", { appliedOn: new Date(expected) })],
      });
    });

    it.each(["19/12/2026", "2026-02-30", "0000-01-01", "0000-12-31"])(
      "refuses the date %p, and shows the format with an example",
      (appliedOn) => {
        expect(
          readCsvRows(csv(`title,company,applied_on\nSoftware Engineer,Google,${appliedOn}\n`)),
        ).toEqual({
          ok: false,
          invalidRows: [{ row: 2, reasons: [{ column: "applied_on", reason: DATE_REASON }] }],
        });
      },
    );

    it("lists every invalid row in order, with each wrong column and its reason", () => {
      const file = [
        "title,company,url,stage,applied_on,notes",
        "Software Engineer,Google,,,,",
        "Data Analyst,Monzo,,,,",
        "Tester,Wise,,applied,19/12/2026,",
        "Designer,Ocado,,,,",
        "Developer,Deliveroo,,,,",
        "Product Manager,Revolut,,,,",
        "Platform Engineer,Starling,,,,",
        ",Arm,ftp://example.com/jobs/1,,,",
      ].join("\n");

      expect(readCsvRows(csv(file))).toEqual({
        ok: false,
        invalidRows: [
          {
            row: 4,
            reasons: [
              { column: "stage", reason: STAGE_REASON },
              { column: "applied_on", reason: DATE_REASON },
            ],
          },
          {
            row: 9,
            reasons: [
              { column: "title", reason: "Enter the job title" },
              {
                column: "url",
                reason:
                  "Enter a URL that starts with http:// or https://, such as https://example.com/jobs/123",
              },
            ],
          },
        ],
      });
    });

    it("does not check the rows of a file that has a problem", () => {
      expect(readCsvRows(csv("title,company,salary\n,Google,50000\n"))).toEqual({
        ok: false,
        fileProblems: [`The header has a column named "salary". ${ALLOWED_COLUMNS}`],
      });
    });
  });
});
