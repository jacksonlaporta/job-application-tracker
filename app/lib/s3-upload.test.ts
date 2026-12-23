import { S3Client } from "@aws-sdk/client-s3";
import { importsBucket, signUpload } from "./s3-upload";

const client = new S3Client({
  region: "eu-west-2",
  credentials: {
    accessKeyId: "unit-test-access-key-id",
    secretAccessKey: "unit-test-secret-access-key",
  },
});

const SIGNED_AT = Date.parse("2026-12-23T10:00:00.000Z");

function policyOf(fields: Record<string, string>) {
  return JSON.parse(Buffer.from(fields.Policy, "base64").toString("utf8"));
}

describe("signUpload", () => {
  beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(SIGNED_AT);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("signs a form for the bucket's address", async () => {
    const { url, fields } = await signUpload(client, "unit-test-bucket", "42/a-key");

    expect(url).toBe("https://unit-test-bucket.s3.eu-west-2.amazonaws.com/");
    expect(fields).toMatchObject({
      bucket: "unit-test-bucket",
      key: "42/a-key",
      "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
      "X-Amz-Credential":
        "unit-test-access-key-id/20261223/eu-west-2/s3/aws4_request",
      "X-Amz-Date": "20261223T100000Z",
    });
  });

  it("allows from 0 to 1,048,576 bytes, for the bucket and the exact key, for 5 minutes", async () => {
    const { fields } = await signUpload(client, "unit-test-bucket", "42/a-key");
    const policy = policyOf(fields);

    expect(policy.expiration).toBe("2026-12-23T10:05:00Z");
    expect(policy.conditions).toContainEqual(["content-length-range", 0, 1_048_576]);
    expect(policy.conditions).toContainEqual({ bucket: "unit-test-bucket" });
    expect(policy.conditions).toContainEqual({ key: "42/a-key" });
    expect(JSON.stringify(policy.conditions)).not.toContain("starts-with");
  });
});

describe("importsBucket", () => {
  const original = process.env.IMPORTS_BUCKET;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.IMPORTS_BUCKET;
    } else {
      process.env.IMPORTS_BUCKET = original;
    }
  });

  it("reads the bucket's name from IMPORTS_BUCKET", () => {
    process.env.IMPORTS_BUCKET = "unit-test-bucket";

    expect(importsBucket()).toBe("unit-test-bucket");
  });

  it("is missing when IMPORTS_BUCKET is missing", () => {
    delete process.env.IMPORTS_BUCKET;

    expect(importsBucket()).toBeNull();
  });

  it("is missing when IMPORTS_BUCKET is empty", () => {
    process.env.IMPORTS_BUCKET = "";

    expect(importsBucket()).toBeNull();
  });
});
