import { readImportMessage } from "./import-message";

const TEST_MESSAGE = JSON.stringify({
  Service: "Amazon S3",
  Event: "s3:TestEvent",
  Time: "2026-12-29T09:00:00.000Z",
  Bucket: "imports-bucket",
  RequestId: "TEST-REQUEST-ID",
  HostId: "test-host-id",
});

const NEITHER = "The message is neither an S3 event nor S3's test message.";
const INCOMPLETE = "A record of the S3 event does not name its bucket and its key.";

function record(key?: unknown, bucket: unknown = "imports-bucket") {
  return {
    eventSource: "aws:s3",
    eventName: "ObjectCreated:Post",
    s3: { bucket: { name: bucket }, object: { key, size: 52 } },
  };
}

function eventWith(...records: unknown[]) {
  return JSON.stringify({ Records: records });
}

describe("readImportMessage", () => {
  it("gives the bucket and the key of the file that S3 announces", () => {
    expect(readImportMessage(eventWith(record("42/file", "another-bucket")))).toEqual({
      kind: "files",
      files: [{ bucket: "another-bucket", key: "42/file" }],
    });
  });

  it.each([
    ["42/a+file%C3%A9", "42/a fileé"],
    ["42/1%2B1", "42/1+1"],
  ])("reads the key %s, encoded as in a URL, as %s", (encoded, key) => {
    expect(readImportMessage(eventWith(record(encoded)))).toEqual({
      kind: "files",
      files: [{ bucket: "imports-bucket", key }],
    });
  });

  it("gives both files of an event with two records, in order", () => {
    expect(readImportMessage(eventWith(record("42/second"), record("42/first")))).toEqual({
      kind: "files",
      files: [
        { bucket: "imports-bucket", key: "42/second" },
        { bucket: "imports-bucket", key: "42/first" },
      ],
    });
  });

  it("recognises S3's test message", () => {
    expect(readImportMessage(TEST_MESSAGE)).toEqual({ kind: "test" });
  });

  it.each([
    ["text that is not JSON", "not json", "is not valid JSON"],
    ["an empty text", "", "JSON"],
    ["JSON that is neither of the two", JSON.stringify({ hello: "world" }), NEITHER],
    ["another event of S3", JSON.stringify({ Event: "s3:AnotherEvent" }), NEITHER],
    ["null", "null", NEITHER],
    ["records that are not a list", JSON.stringify({ Records: record("42/file") }), NEITHER],
    ["an event with no records", eventWith(), NEITHER],
    ["a record with no key", eventWith(record()), INCOMPLETE],
    ["a record with an empty key", eventWith(record("")), INCOMPLETE],
    ["a record with no bucket", eventWith(record("42/file", null)), INCOMPLETE],
    ["a record that is null", eventWith(null), INCOMPLETE],
    ["a second record with no key", eventWith(record("42/file"), record()), INCOMPLETE],
    ["a key that is badly encoded", eventWith(record("42/%E9")), "URI malformed"],
  ])("fails for %s", (_name, body, message) => {
    expect(() => readImportMessage(body)).toThrow(message);
  });
});
