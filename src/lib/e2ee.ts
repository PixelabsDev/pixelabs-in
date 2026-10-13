/**
 * Browser-side end-to-end encryption for direct messages.
 *
 * Each account on this device generates an ECDH P-256 keypair. The public key
 * is published to the server; the private key is a NON-EXTRACTABLE CryptoKey stored in
 * IndexedDB under the account id. The raw private key material is never persisted anywhere a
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
 * Each account still has one active public key. New ciphertexts include both
 * public-key snapshots so peer key rotation does not break existing messages.
 * A lost local private key cannot be recovered from the server.
 */

const LEGACY_STORAGE_KEY = "pixelabs.dm.identity.v1";
const IDB_NAME = "pixelabs-dm";
const IDB_VERSION = 2;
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

async function idbGetIdentity(key: string): Promise<StoredIdentity | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDb();
  try {
    return await new Promise<StoredIdentity | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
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

async function idbPutIdentity(key: string, identity: StoredIdentity): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(identity, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
    });
  } finally {
    db.close();
  }
}

async function idbClearIdentity(key: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(key);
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
function samePublicKey(a: JsonWebKey | null | undefined, b: JsonWebKey | null | undefined) {
  return !!a && !!b && a.kty === b.kty && a.crv === b.crv && a.x === b.x && a.y === b.y;
}

export function publicKeysMatch(
  a: JsonWebKey | null | undefined,
  b: JsonWebKey | null | undefined,
) {
  return samePublicKey(a, b);
}

async function migrateLegacyIdentity(
  accountId: string,
  expectedPublicKey: JsonWebKey | null,
): Promise<StoredIdentity | null> {
  if (typeof window === "undefined") return null;
  const oldIndexedDb = await idbGetIdentity(IDB_RECORD_KEY);
  if (oldIndexedDb && samePublicKey(oldIndexedDb.publicJwk, expectedPublicKey)) {
    await idbPutIdentity(accountId, oldIndexedDb);
    await idbClearIdentity(IDB_RECORD_KEY);
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // The migrated IndexedDB key remains usable if localStorage is blocked.
    }
    return oldIndexedDb;
  }
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { publicJwk?: JsonWebKey; privateJwk?: JsonWebKey };
    if (
      !parsed?.publicJwk ||
      !parsed?.privateJwk ||
      !samePublicKey(parsed.publicJwk, expectedPublicKey)
    )
      return null;
    const privateKey = await crypto.subtle.importKey(
      "jwk",
      parsed.privateJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false, // non-extractable from here on
      ["deriveKey"],
    );
    const identity: StoredIdentity = { publicJwk: parsed.publicJwk, privateKey };
    await idbPutIdentity(accountId, identity);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY); // raw key material destroyed
    return identity;
  } catch {
    return null;
  }
}

const identityPromises = new Map<string, Promise<StoredIdentity>>();

export async function getOrCreateIdentity(
  accountId: string,
  expectedPublicKey: JsonWebKey | null = null,
): Promise<StoredIdentity> {
  if (!accountId) throw new Error("Sign in to use encrypted messaging.");
  const existing = identityPromises.get(accountId);
  if (existing) return existing;
  const pending = (async () => {
    const stored = await idbGetIdentity(accountId);
    if (stored) return stored;

    const migrated = await migrateLegacyIdentity(accountId, expectedPublicKey);
    if (migrated) return migrated;
    if (expectedPublicKey) {
      throw new Error(
        "This account's messaging key belongs to another device. Use the device where messaging was set up; secure key transfer is not currently supported.",
      );
    }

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
    await idbPutIdentity(accountId, identity);
    return identity;
  })();
  identityPromises.set(accountId, pending);
  try {
    return await pending;
  } catch (error) {
    identityPromises.delete(accountId);
    throw error;
  }
}

/** Destroys the device key — past messages become unreadable on this device. */
export async function resetIdentity(accountId: string) {
  identityPromises.delete(accountId);
  for (const key of sharedKeys.keys()) if (key.startsWith(`${accountId}:`)) sharedKeys.delete(key);
  await idbClearIdentity(accountId);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // best-effort
    }
  }
}

export async function exportPublicKey(
  accountId: string,
  expectedPublicKey: JsonWebKey | null = null,
): Promise<JsonWebKey> {
  return (await getOrCreateIdentity(accountId, expectedPublicKey)).publicJwk;
}

const sharedKeys = new Map<string, CryptoKey>();

async function conversationKey(accountId: string, theirPublicJwk: JsonWebKey): Promise<CryptoKey> {
  const cacheKey = `${accountId}:${JSON.stringify(theirPublicJwk)}`;
  const cached = sharedKeys.get(cacheKey);
  if (cached) return cached;

  const identity = await getOrCreateIdentity(accountId);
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

export async function encryptForPeer(
  accountId: string,
  theirPublicJwk: JsonWebKey,
  plaintext: string,
) {
  const identity = await getOrCreateIdentity(accountId);
  const key = await conversationKey(accountId, theirPublicJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  const envelope = {
    sender: identity.publicJwk,
    recipient: theirPublicJwk,
    ciphertext: bytesToBase64(new Uint8Array(sealed)),
  };
  return {
    ciphertext: `dm2:${bytesToBase64(new TextEncoder().encode(JSON.stringify(envelope)))}`,
    iv: bytesToBase64(iv),
  };
}

function decodeEnvelope(ciphertext: string) {
  if (!ciphertext.startsWith("dm2:")) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(base64ToBytes(ciphertext.slice(4)))) as {
      sender?: JsonWebKey;
      recipient?: JsonWebKey;
      ciphertext?: string;
    };
    if (!value.sender || !value.recipient || typeof value.ciphertext !== "string") return null;
    return value as { sender: JsonWebKey; recipient: JsonWebKey; ciphertext: string };
  } catch {
    return null;
  }
}

export async function decryptFromPeer(
  accountId: string,
  theirPublicJwk: JsonWebKey | null,
  ciphertext: string,
  iv: string,
) {
  const envelope = decodeEnvelope(ciphertext);
  if (!envelope && !theirPublicJwk) return null;
  try {
    const identity = await getOrCreateIdentity(accountId);
    const ownKey = envelope
      ? samePublicKey(identity.publicJwk, envelope.sender)
        ? envelope.recipient
        : samePublicKey(identity.publicJwk, envelope.recipient)
          ? envelope.sender
          : null
      : theirPublicJwk;
    if (!ownKey) return null;
    const key = await conversationKey(accountId, ownKey);
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(iv) },
      key,
      base64ToBytes(envelope?.ciphertext ?? ciphertext),
    );
    return new TextDecoder().decode(opened);
  } catch {
    return null;
  }
}

/** Encrypts arbitrary binary data (files) for a peer using the same conversation key. */
export async function encryptBytesForPeer(
  accountId: string,
  theirPublicJwk: JsonWebKey,
  data: ArrayBuffer,
) {
  const identity = await getOrCreateIdentity(accountId);
  const key = await conversationKey(accountId, theirPublicJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  const ivEnvelope = {
    iv: bytesToBase64(iv),
    sender: identity.publicJwk,
    recipient: theirPublicJwk,
  };
  return {
    blob: new Blob([sealed], { type: "application/octet-stream" }),
    iv: `dm2:${bytesToBase64(new TextEncoder().encode(JSON.stringify(ivEnvelope)))}`,
  };
}

/** Decrypts binary data received from a peer. Returns null when the key does not match. */
export async function decryptBytesFromPeer(
  accountId: string,
  theirPublicJwk: JsonWebKey | null,
  data: ArrayBuffer,
  iv: string,
): Promise<ArrayBuffer | null> {
  try {
    let peerKey: JsonWebKey | null = theirPublicJwk;
    let actualIv = iv;
    if (iv.startsWith("dm2:")) {
      const envelope = JSON.parse(new TextDecoder().decode(base64ToBytes(iv.slice(4)))) as {
        iv?: string;
        sender?: JsonWebKey;
        recipient?: JsonWebKey;
      };
      const identity = await getOrCreateIdentity(accountId);
      peerKey = samePublicKey(identity.publicJwk, envelope.sender)
        ? (envelope.recipient ?? null)
        : samePublicKey(identity.publicJwk, envelope.recipient)
          ? (envelope.sender ?? null)
          : null;
      actualIv = envelope.iv ?? "";
    }
    if (!peerKey || !actualIv) return null;
    const key = await conversationKey(accountId, peerKey);
    return await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(actualIv) }, key, data);
  } catch {
    return null;
  }
}
