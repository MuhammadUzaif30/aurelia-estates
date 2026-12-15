"use client";

import { createUpload, finalizeUpload } from "@/app/admin/actions/media";
import type { UploadKind } from "@/lib/upload-policy";

export type UploadOutcome = { ok: true } | { ok: false; error: string };

/** Presign → POST straight to S3 (with progress) → server verifies the stored object. */
export async function uploadFile(
  file: File,
  kind: UploadKind,
  propertyId: string,
  onProgress?: (fraction: number) => void,
): Promise<UploadOutcome> {
  const presigned = await createUpload({ propertyId, kind, contentType: file.type, size: file.size });
  if (!presigned.ok) return presigned;

  const posted = await postToS3(presigned.url, presigned.fields, file, onProgress);
  if (!posted.ok) return posted;

  return finalizeUpload({ propertyId, key: presigned.key });
}

function postToS3(url: string, fields: Record<string, string>, file: File, onProgress?: (f: number) => void): Promise<UploadOutcome> {
  return new Promise((resolve) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.append(k, v);
    body.append("file", file); // must be the last field
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () =>
      resolve(
        xhr.status >= 200 && xhr.status < 300
          ? { ok: true }
          : { ok: false, error: xhr.status === 400 || xhr.status === 403 ? "Storage refused the file (too large or wrong type)." : `Upload failed (${xhr.status}).` },
      );
    xhr.onerror = () => resolve({ ok: false, error: "Network error while uploading." });
    xhr.send(body);
  });
}

/** Browser-side dimensions, for instant feedback only; the server re-checks the stored file. */
export async function readDimensions(file: File): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const dims = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dims;
  } catch {
    return null;
  }
}
