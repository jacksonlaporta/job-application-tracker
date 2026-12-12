import { validateApplicationEdit, validateApplicationInput } from "./validation";

describe("validateApplicationInput", () => {
  it("accepts a company and a job title and returns them trimmed", () => {
    const raw = {
      title: "  Software Engineer ",
      company: " Google  ",
      url: null,
    };

    const result = validateApplicationInput(raw);

    expect(result).toEqual({
      ok: true,
      data: { title: "Software Engineer", company: "Google", url: null },
    });
  });

  it("rejects an empty company", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "",
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: { company: expect.any(String) },
    });
  });

  it("rejects a null company", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: null,
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: { company: expect.any(String) },
    });
  });

  it("rejects a company made only of spaces", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "   ",
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: { company: expect.any(String) },
    });
  });

  it("rejects an empty job title", () => {
    const result = validateApplicationInput({
      title: "",
      company: "Google",
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: { title: expect.any(String) },
    });
  });

  it("rejects a null job title", () => {
    const result = validateApplicationInput({
      title: null,
      company: "Google",
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: { title: expect.any(String) },
    });
  });

  it("rejects a job title made only of spaces", () => {
    const result = validateApplicationInput({
      title: "   ",
      company: "Google",
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: { title: expect.any(String) },
    });
  });

  it("accepts a submission with no URL", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "Google",
      url: "",
    });

    expect(result).toEqual({
      ok: true,
      data: {
        title: "Software Engineer",
        company: "Google",
        url: null,
      },
    });
  });

  it("reports every field that is wrong", () => {
    const result = validateApplicationInput({
      title: "",
      company: "",
      url: null,
    });

    expect(result).toEqual({
      ok: false,
      errors: {
        title: expect.any(String),
        company: expect.any(String),
      },
    });
  });

  it("accepts an http URL", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "Google",
      url: " http://www.google.co.uk ",
    });

    expect(result).toEqual({
      ok: true,
      data: {
        title: "Software Engineer",
        company: "Google",
        url: "http://www.google.co.uk/",
      },
    });
  });

  it("accepts an https URL", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "Google",
      url: " https://www.google.co.uk ",
    });

    expect(result).toEqual({
      ok: true,
      data: {
        title: "Software Engineer",
        company: "Google",
        url: "https://www.google.co.uk/",
      },
    });
  });

  it("rejects a URL with any other scheme", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "Google",
      url: " ftp://google.co.uk ",
    });

    expect(result).toEqual({
      ok: false,
      errors: { url: expect.any(String) },
    });
  });

  it("rejects text that is not a URL", () => {
    const result = validateApplicationInput({
      title: "Software Engineer",
      company: "Google",
      url: "google.co.uk",
    });

    expect(result).toEqual({
      ok: false,
      errors: { url: expect.any(String) },
    });
  });
});

describe("validateApplicationEdit", () => {
  const details = {
    title: " Software Engineer ",
    company: "Google",
    url: "https://example.com/jobs/1",
  };

  it.each(["Saved", "Applied", "Interview", "Closed"])(
    "accepts the stage %s, with the other fields trimmed",
    (stage) => {
      expect(validateApplicationEdit({ ...details, stage })).toEqual({
        ok: true,
        data: {
          title: "Software Engineer",
          company: "Google",
          url: "https://example.com/jobs/1",
          stage,
        },
      });
    },
  );

  it.each(["Archived", "applied", "", "toString", null, 1])(
    "rejects the stage %p",
    (stage) => {
      expect(validateApplicationEdit({ ...details, stage })).toEqual({
        ok: false,
        errors: { stage: expect.any(String) },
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
        stage: "Archived",
      }),
    ).toEqual({
      ok: false,
      errors: {
        title: expect.any(String),
        company: expect.any(String),
        url: expect.any(String),
        stage: expect.any(String),
      },
    });
  });
});
