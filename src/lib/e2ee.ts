/**
 * Browser-side end-to-end encryption for direct messages.
 *
 * Each device generates an ECDH P-256 keypair. The public key is published to
 * the server; the private key never leaves this browser (localStorage).
 * A conversation key is derived with ECDH between the two participants, so
 * both sides can decrypt the same ciphertext and the server never can.
 */

const STORAGE_KEY = "pixelabs.dm.identity.v1";

export type PublicKeyJwk = JsonWebKey;

interface Identity {
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
}

function readIdentity(): Identity | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Identity;
    if (!parsed?.publicJwk || !parsed?.privateJwk) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hasIdentity() {
  return readIdentity() !== null;
}

export async function getOrCreateIdentity(): Promise<Identity> {
  const existing = readIdentity();
  if (existing) return existing;

  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveKey",
  ]);
  const identity: Identity = {
    publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey),
    privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
  return identity;
}

/** Destroys the device key — past messages become unreadable on this device. */
export function resetIdentity() {
  if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
  sharedKeys.clear();
}

export async function exportPublicKey(): Promise<JsonWebKey> {
  return (await getOrCreateIdentity()).publicJwk;
}

const sharedKeys = new Map<string, CryptoKey>();

async function conversationKey(theirPublicJwk: JsonWebKey): Promise<CryptoKey> {
  const cacheKey = JSON.stringify(theirPublicJwk);
  const cached = sharedKeys.get(cacheKey);
  if (cached) return cached;

  const identity = await getOrCreateIdentity();
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    identity.privateJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveKey"],
  );
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    theirPublicJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const derived = await crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  sharedKeys.set(cacheKey, derived);
  return derived;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export async function encryptForPeer(theirPublicJwk: JsonWebKey, plaintext: string) {
  const key = await conversationKey(theirPublicJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { ciphertext: bytesToBase64(new Uint8Array(sealed)), iv: bytesToBase64(iv) };
}

export async function decryptFromPeer(
  theirPublicJwk: JsonWebKey | null,
  ciphertext: string,
  iv: string,
) {
  if (!theirPublicJwk) return null;
  try {
    const key = await conversationKey(theirPublicJwk);
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(iv) },
      key,
      base64ToBytes(ciphertext),
    );
    return new TextDecoder().decode(opened);
  } catch {
    return null;
  }
}

/** Encrypts arbitrary binary data (files) for a peer using the same conversation key. */
export async function encryptBytesForPeer(theirPublicJwk: JsonWebKey, data: ArrayBuffer) {
  const key = await conversationKey(theirPublicJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return { blob: new Blob([sealed], { type: "application/octet-stream" }), iv: bytesToBase64(iv) };
}

/** Decrypts binary data received from a peer. Returns null when the key does not match. */
export async function decryptBytesFromPeer(
  theirPublicJwk: JsonWebKey | null,
  data: ArrayBuffer,
  iv: string,
): Promise<ArrayBuffer | null> {
  if (!theirPublicJwk) return null;
  try {
    const key = await conversationKey(theirPublicJwk);
    return await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(iv) }, key, data);
  } catch {
    return null;
  }
}
