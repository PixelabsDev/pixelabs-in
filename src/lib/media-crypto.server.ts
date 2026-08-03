/**
 * Server-side encryption for media stored on Google Drive.
 *
 * Files that are not already end-to-end encrypted in the browser (post images,
 * covers, avatars) are encrypted here with AES-256-GCM before they ever leave
 * the server, so the bytes sitting in Drive are unreadable on their own.
 */

const IV_BYTES = 12;

async function importKey(envName: string, usages: KeyUsage[], algorithm: "AES-GCM" | "HMAC") {
  const raw = process.env[envName];
  if (!raw) throw new Error(`${envName} is not set`);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return crypto.subtle.importKey(
    "raw",
    digest,
    algorithm === "AES-GCM" ? { name: "AES-GCM" } : { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

/** Encrypts bytes with the server media key. IV is prefixed to the ciphertext. */
export async function encryptMedia(plain: Uint8Array): Promise<Uint8Array> {
  const key = await importKey("DRIVE_MEDIA_KEY", ["encrypt"], "AES-GCM");
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain as unknown as BufferSource),
  );
  const out = new Uint8Array(iv.byteLength + cipher.byteLength);
  out.set(iv, 0);
  out.set(cipher, iv.byteLength);
  return out;
}

/** Reverses {@link encryptMedia}. */
export async function decryptMedia(stored: Uint8Array): Promise<Uint8Array> {
  const key = await importKey("DRIVE_MEDIA_KEY", ["decrypt"], "AES-GCM");
  const iv = new Uint8Array(stored.subarray(0, IV_BYTES));
  const cipher = new Uint8Array(stored.subarray(IV_BYTES));
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher as unknown as BufferSource),
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Signs a short-lived access token for a private media object. */
export async function signMediaToken(mediaId: string, expiresAt: number): Promise<string> {
  const key = await importKey("MEDIA_URL_SECRET", ["sign"], "HMAC");
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${mediaId}.${expiresAt}`)),
  );
  return toBase64Url(sig);
}

/** Verifies a token produced by {@link signMediaToken}. */
export async function verifyMediaToken(
  mediaId: string,
  expiresAt: number,
  token: string,
): Promise<boolean> {
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 < Date.now()) return false;
  const expected = await signMediaToken(mediaId, expiresAt);
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}
