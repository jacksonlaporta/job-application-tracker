import { formatDay, toDayInputValue } from "./application-day";

describe("formatDay", () => {
  it.each([
    ["2026-12-19", "19 December 2026"],
    ["2026-01-01", "1 January 2026"],
    ["2026-07-01", "1 July 2026"],
  ])("writes %s as %s", (day, expected) => {
    expect(formatDay(new Date(day))).toBe(expected);
  });
});

describe("toDayInputValue", () => {
  it.each(["2026-12-19", "2026-01-01", "2026-07-01"])(
    "gives %s back to the date field unchanged",
    (day) => {
      expect(toDayInputValue(new Date(day))).toBe(day);
    },
  );

  it("leaves the date field empty when there is no date", () => {
    expect(toDayInputValue(null)).toBe("");
  });
});
