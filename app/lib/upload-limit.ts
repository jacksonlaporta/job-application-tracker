export const MAX_UPLOAD_BYTES = 1_048_576;

export type UploadFileCheck<T> =
  | { ok: true; file: T }
  | { ok: false; message: string };

export function checkUploadFile<T extends { size: number }>(
  file: T | undefined,
): UploadFileCheck<T> {
  if (file === undefined) {
    return { ok: false, message: "Choose a CSV file." };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, message: "Choose a file of 1 MB or less." };
  }

  return { ok: true, file };
}
