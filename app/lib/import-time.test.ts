import { formatImportTime } from "./import-time";

describe("formatImportTime", () => {
  it.each([
    ["2026-12-31T14:05:00Z", "31 December 2026 at 14:05 GMT"],
    ["2027-01-01T00:05:00Z", "1 January 2027 at 00:05 GMT"],
  ])("writes a winter time, %s, as %s", (time, expected) => {
    expect(formatImportTime(new Date(time))).toBe(expected);
  });

  it.each([
    ["2026-07-01T14:05:00Z", "1 July 2026 at 15:05 BST"],
    ["2026-06-30T23:30:00Z", "1 July 2026 at 00:30 BST"],
  ])("writes a summer time, %s, one hour ahead of UTC, as %s", (time, expected) => {
    expect(formatImportTime(new Date(time))).toBe(expected);
  });

  it("tells apart the two times that a clock in London shows twice when summer time ends", () => {
    expect(formatImportTime(new Date("2026-10-25T00:30:00Z"))).toBe("25 October 2026 at 01:30 BST");
    expect(formatImportTime(new Date("2026-10-25T01:30:00Z"))).toBe("25 October 2026 at 01:30 GMT");
  });
});
