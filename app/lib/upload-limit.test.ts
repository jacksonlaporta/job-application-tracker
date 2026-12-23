import { checkUploadFile, MAX_UPLOAD_BYTES } from "./upload-limit";

describe("checkUploadFile", () => {
  it("refuses when no file is chosen", () => {
    expect(checkUploadFile(undefined)).toEqual({
      ok: false,
      message: "Choose a CSV file.",
    });
  });

  it("refuses a file of 1,048,577 bytes", () => {
    expect(checkUploadFile({ size: 1_048_577 })).toEqual({
      ok: false,
      message: "Choose a file of 1 MB or less.",
    });
  });

  it.each([
    ["exactly 1,048,576 bytes", 1_048_576],
    ["empty", 0],
  ])("accepts a file that is %s", (_description, size) => {
    const file = { size };

    expect(checkUploadFile(file)).toEqual({ ok: true, file });
  });

  it("allows 1 MiB", () => {
    expect(MAX_UPLOAD_BYTES).toBe(1_048_576);
  });
});
