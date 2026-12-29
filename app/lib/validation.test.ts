import { validateApplicationEdit, validateApplicationInput } from "./validation";

const raw = {
  title: "Software Engineer",
  company: "Google",
  url: "",
  appliedOn: "",
  notes: "",
};

const data = {
  title: "Software Engineer",
  company: "Google",
  url: null,
  appliedOn: null,
  notes: null,
};

describe("validateApplicationInput", () => {
  it("accepts a company and a job title and returns them trimmed", () => {
    const result = validateApplicationInput({
      ...raw,
      title: "  Software Engineer ",
      company: " Google  ",
    });

    expect(result).toEqual({ ok: true, data });
  });

  it.each(["", null, "   "])("rejects the company %p", (company) => {
    expect(validateApplicationInput({ ...raw, company })).toEqual({
      ok: false,
      errors: { company: expect.any(String) },
    });
  });

  it.each(["", null, "   "])("rejects the job title %p", (title) => {
    expect(validateApplicationInput({ ...raw, title })).toEqual({
      ok: false,
      errors: { title: expect.any(String) },
    });
  });

  it("reports every field that is wrong", () => {
    const result = validateApplicationInput({
      title: "",
      company: "",
      url: "example.com",
      appliedOn: "2026-02-30",
      notes: "a".repeat(5001),
    });

    expect(result).toEqual({
      ok: false,
      errors: {
        title: expect.any(String),
        company: expect.any(String),
        url: expect.any(String),
        appliedOn: expect.any(String),
        notes: expect.any(String),
      },
    });
  });

  describe("the URL", () => {
    it.each(["", null])("turns %p into null", (url) => {
      expect(validateApplicationInput({ ...raw, url })).toEqual({
        ok: true,
        data: { ...data, url: null },
      });
    });

    it.each([
      [" http://www.google.co.uk ", "http://www.google.co.uk/"],
      [" https://www.google.co.uk ", "https://www.google.co.uk/"],
    ])("accepts %p", (url, expected) => {
      expect(validateApplicationInput({ ...raw, url })).toEqual({
        ok: true,
        data: { ...data, url: expected },
      });
    });

    it.each([" ftp://google.co.uk ", "google.co.uk"])("rejects %p", (url) => {
      expect(validateApplicationInput({ ...raw, url })).toEqual({
        ok: false,
        errors: { url: expect.any(String) },
      });
    });
  });

  describe("the application date", () => {
    it.each(["", null])("turns %p into null", (appliedOn) => {
      expect(validateApplicationInput({ ...raw, appliedOn })).toEqual({
        ok: true,
        data: { ...data, appliedOn: null },
      });
    });

    it.each([
      ["2026-12-19", "2026-12-19T00:00:00.000Z"],
      ["2028-02-29", "2028-02-29T00:00:00.000Z"],
      ["0001-01-01", "0001-01-01T00:00:00.000Z"],
    ])("turns %p into that day at midnight UTC", (appliedOn, expected) => {
      expect(validateApplicationInput({ ...raw, appliedOn })).toEqual({
        ok: true,
        data: { ...data, appliedOn: new Date(expected) },
      });
    });

    it.each([
      "2026-02-30",
      "2027-02-29",
      "19/12/2026",
      "2026-12-19T10:00",
      "yesterday",
    ])("rejects %p", (appliedOn) => {
      expect(validateApplicationInput({ ...raw, appliedOn })).toEqual({
        ok: false,
        errors: { appliedOn: expect.any(String) },
      });
    });

    it.each(["0000-01-01", "0000-12-31"])(
      "rejects %p, a day in the year 0000, with the message for a wrong date",
      (appliedOn) => {
        expect(validateApplicationInput({ ...raw, appliedOn })).toEqual({
          ok: false,
          errors: { appliedOn: "Enter a valid date" },
        });
      },
    );
  });

  describe("the notes", () => {
    it.each(["", "   ", " \r\n\t\n ", null])("turns %p into null", (notes) => {
      expect(validateApplicationInput({ ...raw, notes })).toEqual({
        ok: true,
        data: { ...data, notes: null },
      });
    });

    it("trims the notes and keeps the line breaks inside them", () => {
      const result = validateApplicationInput({
        ...raw,
        notes: "  First call.\n\nAsked about testing.\n ",
      });

      expect(result).toEqual({
        ok: true,
        data: { ...data, notes: "First call.\n\nAsked about testing." },
      });
    });

    it("turns the line breaks that a browser sends into single characters", () => {
      const result = validateApplicationInput({
        ...raw,
        notes: "First call.\r\nSecond call.",
      });

      expect(result).toEqual({
        ok: true,
        data: { ...data, notes: "First call.\nSecond call." },
      });
    });

    it("accepts 5,000 characters", () => {
      const notes = "a".repeat(5000);

      expect(validateApplicationInput({ ...raw, notes })).toEqual({
        ok: true,
        data: { ...data, notes },
      });
    });

    it("rejects 5,001 characters", () => {
      const notes = "a".repeat(5001);

      expect(validateApplicationInput({ ...raw, notes })).toEqual({
        ok: false,
        errors: { notes: expect.any(String) },
      });
    });

    it("leaves the surrounding white space out of the count", () => {
      const notes = "a".repeat(5000);

      expect(
        validateApplicationInput({ ...raw, notes: `  ${notes}\r\n` }),
      ).toEqual({
        ok: true,
        data: { ...data, notes },
      });
    });

    it("counts each line break as one character", () => {
      const result = validateApplicationInput({
        ...raw,
        notes: `${"a\r\n".repeat(2499)}aa`,
      });

      expect(result).toEqual({
        ok: true,
        data: { ...data, notes: `${"a\n".repeat(2499)}aa` },
      });
    });
  });
});

describe("validateApplicationEdit", () => {
  const details = {
    title: " Software Engineer ",
    company: "Google",
    url: "https://example.com/jobs/1",
    appliedOn: "2026-12-19",
    notes: " Spoke to the recruiter. ",
  };

  it.each(["Saved", "Applied", "Interview", "Closed"])(
    "accepts the stage %s, with the other fields validated",
    (stage) => {
      expect(validateApplicationEdit({ ...details, stage })).toEqual({
        ok: true,
        data: {
          title: "Software Engineer",
          company: "Google",
          url: "https://example.com/jobs/1",
          appliedOn: new Date("2026-12-19T00:00:00.000Z"),
          notes: "Spoke to the recruiter.",
          stage,
        },
      });
    },
  );

  it("turns the optional fields into null when they are emptied", () => {
    expect(validateApplicationEdit({ ...raw, stage: "Applied" })).toEqual({
      ok: true,
      data: { ...data, stage: "Applied" },
    });
  });

  it.each(["Archived", "applied", "", "toString", null, 1])(
    "rejects the stage %p",
    (stage) => {
      expect(validateApplicationEdit({ ...details, stage })).toEqual({
        ok: false,
        errors: { stage: expect.any(String) },
      });
    },
  );

  it.each(["0000-01-01", "0000-12-31"])(
    "rejects %p, a day in the year 0000, with the message for a wrong date",
    (appliedOn) => {
      expect(validateApplicationEdit({ ...details, stage: "Applied", appliedOn })).toEqual({
        ok: false,
        errors: { appliedOn: "Enter a valid date" },
      });
    },
  );

  it("rejects a wrong field when the stage is valid", () => {
    expect(
      validateApplicationEdit({ ...details, title: "", stage: "Applied" }),
    ).toEqual({
      ok: false,
      errors: { title: expect.any(String) },
    });
  });

  it("reports a wrong stage together with the other wrong fields", () => {
    expect(
      validateApplicationEdit({
        title: "",
        company: "",
        url: "example.com",
        appliedOn: "19/12/2026",
        notes: "a".repeat(5001),
        stage: "Archived",
      }),
    ).toEqual({
      ok: false,
      errors: {
        title: expect.any(String),
        company: expect.any(String),
        url: expect.any(String),
        appliedOn: expect.any(String),
        notes: expect.any(String),
        stage: expect.any(String),
      },
    });
  });
});
