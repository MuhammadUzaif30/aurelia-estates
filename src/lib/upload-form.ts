import type { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";

// The form a browser posts to upload one file straight to S3. S3 enforces its rules; the
// local S3 (Moto) ignores them, so they're covered by tests/unit/upload-form.test.ts and,
// against real S3, by scripts/check-upload-rules.ts.

/** Tag set on every upload until the server has verified it; a lifecycle rule expires tagged objects. */
export const PENDING_TAGGING = "<Tagging><TagSet><Tag><Key>upload</Key><Value>pending</Value></Tag></TagSet></Tagging>";

export const UPLOAD_EXPIRES_SECONDS = 300;

/** An upload limited to one key, one Content-Type, a byte range and the pending tag, for a short time. */
export function createUploadForm(
  client: S3Client,
  { bucket, key, contentType, maxBytes, expiresSeconds = UPLOAD_EXPIRES_SECONDS }:
    { bucket: string; key: string; contentType: string; maxBytes: number; expiresSeconds?: number },
) {
  return createPresignedPost(client, {
    Bucket: bucket,
    Key: key,
    Conditions: [
      ["content-length-range", 1, maxBytes],
      ["eq", "$Content-Type", contentType],
      ["eq", "$tagging", PENDING_TAGGING],
    ],
    Fields: { "Content-Type": contentType, tagging: PENDING_TAGGING },
    Expires: expiresSeconds,
  });
}
