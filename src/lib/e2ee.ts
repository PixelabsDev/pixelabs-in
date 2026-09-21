/**
 * Browser-side end-to-end encryption for direct messages.
 *
 * Each device generates an ECDH P-256 keypair. The public key is published
 * to the server; the private key is a NON-EXTRACTABLE CryptoKey stored in
 * IndexedDB. The raw private key material is never persisted anywhere a
 * script can read it: an XSS payload (or a rogue extension) can at most
 * USE the key in-place while the tab is alive — it cannot copy or exfiltrate
 * the key itself, so past and future conversations stay safe after cleanup.
 *
 * Migration (H5): older versions kept the private key as an extractable JWK
 * in localStorage ("pixelabs.dm.identity.v1"). On first load after this
 * change it is imported as a non-extractable key into IndexedDB and the
 * localStorage copy is deleted. The public identity is unchanged, so
 * existing conversations remain readable on the device that migrated.
 *
 * Known limitation (unchanged from before): one active key per account.
 * Signing in on a new device registers a new key; messages sent after that
 * are encrypted to the newest key, and history stays readable only on the
 * device that holds the matching private key.
 */

const LEGACY_STORAGE_KEY = "pixelabs.dm.identity.v1";
const IDB_NAME = "pixelabs-dm";
const IDB_VERSION = 1;
const IDB_STORE = "identity";
const IDB_RECORD_KEY = "identity";

export type PublicKeyJwk = JsonWebKey;

interface StoredIdentity {
  publicJwk: JsonWebKey;
  privateKey: CryptoKey; // non-extractable ECDH private key
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function idbGetIdentity(): Promise<StoredIdentity | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDb();
  try {
    return await new Promise<StoredIdentity | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_RECORD_KEY);
      req.onsuccess = () => {
        const value = req.result as StoredIdentity | undefined;
        resolve(value && value.privateKey instanceof CryptoKey ? value : null);
      };
      req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

async function idbPutIdentity(identity: StoredIdentity): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(identity, IDB_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
    });
  } finally {
    db.close();
  }
}

async function idbClearIdentity(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(IDB_RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB delete aborted"));
      });
    } finally {
      db.close();
    }
  } catch {
    // best-effort
  }
}

/** Imports the legacy localStorage JWK as a non-extractable key, then destroys the JWK. */
async function migrateLegacyIdentity(): Promise<StoredIdentity | null> {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { publicJwk?: JsonWebKey; privateJwk?: JsonWebKey };
    if (!parsed?.publicJwk || !parsed?.privateJwk) return null;
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      parsed.privateJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false, // non-extractable from here on
      ["deriveKey"],
    );
    const identity: StoredIdentity = { publicJwk: parsed.publicJwk, privateKey };
    await idbPutIdentity(identity);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY); // raw key material destroyed
    return identity;
  } catch {
    return null;
  }
}

let identityPromise: Promise<StoredIdentity> | null = null;

export async function getOrCreateIdentity(): Promise<StoredIdentity> {
  identityPromise ??= (async () => {
    const stored = await idbGetIdentity();
    if (stored) return stored;

    const migrated = await migrateLegacyIdentity();
    if (migrated) return migrated;

    // Fresh identity: generate extractable, export the public half, then
    // re-import the private half as a non-extractable CryptoKey. The
    // private JWK exists only in this function's local scope, never in
    // persistent storage.
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveKey",
    ]);
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      privateJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveKey"],
    );
    const identity: StoredIdentity = { publicJwk, privateKey };
    await idbPutIdentity(identity);
    return identity;
  })();
  return identityPromise;
}

/** Destroys the device key — past messages become unreadable on this device. */
export async function resetIdentity() {
  identityPromise = null;
  sharedKeys.clear();
  await idbClearIdentity();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // best-effort
    }
  }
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
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    theirPublicJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const derived = await crypto.subtle.deriveKey(
    { name: "ECDH", public: publicKey },
    identity.privateKey,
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
