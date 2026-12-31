import { parseRecordId } from "./record-id";

describe("parseRecordId", () => {
  it("accepts a whole number written as text", () => {
    expect(parseRecordId("12")).toBe(12);
  });

  it("accepts the first id, 1", () => {
    expect(parseRecordId("1")).toBe(1);
  });

  it("accepts the largest id that a PostgreSQL integer holds", () => {
    expect(parseRecordId("2147483647")).toBe(2147483647);
  });

  it("rejects the first id above the largest", () => {
    expect(parseRecordId("2147483648")).toBeNull();
  });

  it("rejects the id 0", () => {
    expect(parseRecordId("0")).toBeNull();
  });

  it.each(["abc", "1.5", "-3", "", " 12", "1e3"])(
    "rejects the id %p",
    (value) => {
      expect(parseRecordId(value)).toBeNull();
    },
  );

  it.each([12, null, undefined])("rejects %p, which is not text", (value) => {
    expect(parseRecordId(value)).toBeNull();
  });
});
