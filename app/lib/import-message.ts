export type AnnouncedFile = { bucket: string; key: string };

export type ImportMessage = { kind: "files"; files: AnnouncedFile[] } | { kind: "test" };

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

function isFilledText(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function announcedFile(record: unknown): AnnouncedFile {
  const s3 = field(record, "s3");
  const bucket = field(field(s3, "bucket"), "name");
  const key = field(field(s3, "object"), "key");

  if (!isFilledText(bucket) || !isFilledText(key)) {
    throw new Error("A record of the S3 event does not name its bucket and its key.");
  }

  return { bucket, key: decodeURIComponent(key.replaceAll("+", " ")) };
}

export function readImportMessage(body: string): ImportMessage {
  const message: unknown = JSON.parse(body);

  if (field(message, "Event") === "s3:TestEvent") {
    return { kind: "test" };
  }

  const records = field(message, "Records");

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error("The message is neither an S3 event nor S3's test message.");
  }

  return { kind: "files", files: records.map(announcedFile) };
}
