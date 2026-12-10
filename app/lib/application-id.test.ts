import { parseApplicationId } from "./application-id";

describe("parseApplicationId", () => {
  it("accepts a whole number written as text", () => {
    expect(parseApplicationId("12")).toBe(12);
  });

  it("accepts the first id, 1", () => {
    expect(parseApplicationId("1")).toBe(1);
  });

  it("accepts the largest id that a PostgreSQL integer holds", () => {
    expect(parseApplicationId("2147483647")).toBe(2147483647);
  });

  it("rejects the first id above the largest", () => {
    expect(parseApplicationId("2147483648")).toBeNull();
  });

  it("rejects the id 0", () => {
    expect(parseApplicationId("0")).toBeNull();
  });

  it.each(["abc", "1.5", "-3", "", " 12", "1e3"])(
    "rejects the id %p",
    (value) => {
      expect(parseApplicationId(value)).toBeNull();
    },
  );

  it.each([12, null, undefined])("rejects %p, which is not text", (value) => {
    expect(parseApplicationId(value)).toBeNull();
  });
});
