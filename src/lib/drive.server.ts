/**
 * Google Drive storage backend (server-only).
 *
 * DM attachments are uploaded to the connected Google Drive account. Files are
 * uploaded through the Lovable connector gateway with the `drive.file` scope,
 * so the app can only ever see the files it created itself.
 */

const GATEWAY = "https://connector-gateway.lovable.dev/google_drive";
const FOLDER_NAME = "Pixelabs Media";
const FOLDER_MIME = "application/vnd.google-apps.folder";
/** Google Drive per-account upload limit: 750 GB in any rolling 24-hour window. */
const DAILY_UPLOAD_LIMIT_BYTES = 750 * 1024 * 1024 * 1024;

let cachedFolderId: string | null = null;

export class DriveQuotaExceededError extends Error {
  constructor(message = "Daily Drive upload quota exceeded (750 GB/24h).") {
    super(message);
    this.name = "DriveQuotaExceededError";
  }
}


function authHeaders(): Record<string, string> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["GOOGLE_DRIVE_API_KEY"];
  if (!lovableKey || !connectionKey) {
    throw new Error("Google Drive storage is not configured.");
  }
  return {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": connectionKey,
  };
}

async function driveFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${GATEWAY}${path}`, {
    ...init,
    headers: { ...authHeaders(), ...(init.headers as Record<string, string> | undefined) },
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`Drive request failed [${res.status}] ${path}: ${body}`);
    throw new Error(`Drive request failed [${res.status}]: ${body.slice(0, 300)}`);
  }
  return res;
}

/** Finds (or creates) the folder that holds every file this app uploads. */
export async function ensureMediaFolder(): Promise<string> {
  if (cachedFolderId) return cachedFolderId;

  const query = encodeURIComponent(
    `name = '${FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
  );
  const found = await driveFetch(`/drive/v3/files?q=${query}&fields=files(id,name)&pageSize=1`);
  const list = (await found.json()) as { files?: Array<{ id: string }> };
  if (list.files?.length) {
    cachedFolderId = list.files[0].id;
    return cachedFolderId;
  }

  const created = await driveFetch("/drive/v3/files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME }),
  });
  const folder = (await created.json()) as { id: string };
  cachedFolderId = folder.id;
  return folder.id;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

/** Uploads raw bytes to Drive and returns the Drive file id. */
export async function driveUpload(
  bytes: Uint8Array,
  name: string,
  mime = "application/octet-stream",
): Promise<string> {
  const parents = [await ensureMediaFolder()];
  const boundary = `pxl${crypto.randomUUID().replace(/-/g, "")}`;
  const encoder = new TextEncoder();

  const head = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify({ name, parents })}\r\n` +
      `--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const body = concatBytes([head, bytes, tail]);

  const res = await driveFetch("/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body: body as unknown as BodyInit,
  });
  const file = (await res.json()) as { id: string };
  return file.id;
}

/** Downloads the raw bytes of a Drive file. */
export async function driveDownload(fileId: string): Promise<Uint8Array> {
  const res = await driveFetch(`/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Permanently removes a Drive file. Never throws — deletion is best effort. */
export async function driveDelete(fileId: string): Promise<void> {
  try {
    await driveFetch(`/drive/v3/files/${encodeURIComponent(fileId)}`, { method: "DELETE" });
  } catch (err) {
    console.error("Drive delete failed", err);
  }
}

/** Reports how much of the Drive quota is used. */
export async function driveQuota(): Promise<{ limit: number; usage: number }> {
  const res = await driveFetch("/drive/v3/about?fields=storageQuota");
  const about = (await res.json()) as { storageQuota?: { limit?: string; usage?: string } };
  return {
    limit: Number(about.storageQuota?.limit ?? 0),
    usage: Number(about.storageQuota?.usage ?? 0),
  };
}
