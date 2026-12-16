import "server-only";
import {
  DeleteObjectTaggingCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { env } from "@/lib/env";

// S3 access. Locally AWS_ENDPOINT_URL points at LocalStack (path-style URLs);
// on AWS it is unset and the task role supplies credentials.

const globalForS3 = globalThis as unknown as { s3?: S3Client };

function createClient() {
  const config: S3ClientConfig = { region: env.AWS_REGION };
  if (env.AWS_ENDPOINT_URL) {
    config.endpoint = env.AWS_ENDPOINT_URL;
    config.forcePathStyle = true;
  }
  return new S3Client(config);
}

export const s3 = globalForS3.s3 ?? createClient();
if (env.NODE_ENV !== "production") globalForS3.s3 = s3;

export function mediaConfigured(): boolean {
  return Boolean(env.S3_PUBLIC_URL);
}

/** Public URL for an object: the LocalStack bucket URL locally, CloudFront on AWS. */
export function publicUrl(key: string): string {
  if (!env.S3_PUBLIC_URL) throw new Error("S3_PUBLIC_URL is not set");
  return `${env.S3_PUBLIC_URL.replace(/\/+$/, "")}/${key}`;
}

/** Tag set on every upload until the server has verified it; a lifecycle rule expires tagged objects. */
export const PENDING_TAGGING = "<Tagging><TagSet><Tag><Key>upload</Key><Value>pending</Value></Tag></TagSet></Tagging>";

/**
 * A browser-direct upload limited to one key, one Content-Type, a byte range and the
 * pending tag, valid for 5 minutes.
 */
export function presignUpload(key: string, contentType: string, maxBytes: number) {
  return createPresignedPost(s3, {
    Bucket: env.S3_BUCKET,
    Key: key,
    Conditions: [
      ["content-length-range", 1, maxBytes],
      ["eq", "$Content-Type", contentType],
      ["eq", "$tagging", PENDING_TAGGING],
    ],
    Fields: { "Content-Type": contentType, tagging: PENDING_TAGGING },
    Expires: 300,
  });
}

/** Marks a verified upload as kept, so the unfinished-upload lifecycle rule leaves it alone. */
export async function markUploadKept(key: string) {
  await s3.send(new DeleteObjectTaggingCommand({ Bucket: env.S3_BUCKET, Key: key }));
}

/** Stored size, or null if the object doesn't exist. */
export async function objectSize(key: string): Promise<number | null> {
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return head.ContentLength ?? 0;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || (e as Error).name === "NotFound") return null;
    throw e;
  }
}

/** The first `bytes` bytes of an object (ranged GET). */
export async function readObjectHead(key: string, bytes: number): Promise<Uint8Array> {
  const res = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Range: `bytes=0-${bytes - 1}` }));
  return res.Body ? await res.Body.transformToByteArray() : new Uint8Array();
}

/** The whole object. */
export async function readObject(key: string): Promise<Buffer> {
  const res = await s3.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  return Buffer.from(res.Body ? await res.Body.transformToByteArray() : new Uint8Array());
}

/**
 * Replaces an object with processed bytes. No tagging: the new object is not "pending",
 * so it is kept. If this fails the original stays tagged and the lifecycle rule expires it.
 * No Cache-Control either, like the browser upload: a long-cached copy fetched without
 * CORS (an admin preview) would then be reused for the 360° viewer's CORS request and fail.
 */
export async function replaceObject(key: string, body: Buffer, contentType: string) {
  await s3.send(
    new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: body, ContentType: contentType }),
  );
}

export async function deleteObjects(keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    const res = await s3.send(
      new DeleteObjectsCommand({ Bucket: env.S3_BUCKET, Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true } }),
    );
    if (res.Errors?.length) throw new Error(`S3 refused to delete ${res.Errors.length} object(s): ${res.Errors[0].Code}`);
  }
}
