import { parseHttpUrl } from "./http-url";

describe("parseHttpUrl", () => {
  it.each(["https://example.com/jobs/123", "http://example.com/jobs/123"])(
    "accepts %s",
    (input) => {
      expect(parseHttpUrl(input)?.href).toBe(input);
    },
  );

  it("gives the host name of the address", () => {
    expect(parseHttpUrl("https://careers.example.com/jobs/1")?.hostname).toBe(
      "careers.example.com",
    );
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hello",
    "ftp://example.com/file",
    "mailto:jobs@example.com",
  ])("rejects %s, which is not http or https", (input) => {
    expect(parseHttpUrl(input)).toBeNull();
  });

  it.each(["example.com/jobs", "not a url", ""])(
    "rejects %p, which is not a full address",
    (input) => {
      expect(parseHttpUrl(input)).toBeNull();
    },
  );
});
