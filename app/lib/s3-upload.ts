import type { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { MAX_UPLOAD_BYTES } from "./upload-limit";

const SIGNATURE_LIFETIME_SECONDS = 5 * 60;

export function importsBucket(): string | null {
  return process.env.IMPORTS_BUCKET || null;
}

export function signUpload(client: S3Client, bucket: string, key: string) {
  return createPresignedPost(client, {
    Bucket: bucket,
    Key: key,
    Conditions: [["content-length-range", 0, MAX_UPLOAD_BYTES]],
    Expires: SIGNATURE_LIFETIME_SECONDS,
  });
}
