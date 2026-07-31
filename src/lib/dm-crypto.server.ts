/**
 * Symmetric encryption for direct messages.
 *
 * Message bodies are never stored in plaintext: they are sealed with
 * AES-256-GCM using a server-only key before they reach the database, and are
 * only unsealed inside authenticated server functions for the two
 * participants of a conversation.
 */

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

async function getKey() {
  const secret = process.env.DM_ENCRYPTION_KEY;
  if (!secret) throw new Error("Messaging encryption key is not configured.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function sealMessage(plaintext: string) {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { ciphertext: bytesToBase64(new Uint8Array(sealed)), iv: bytesToBase64(iv) };
}

export async function openMessage(ciphertext: string, iv: string) {
  try {
    const key = await getKey();
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(iv) },
      key,
      base64ToBytes(ciphertext),
    );
    return new TextDecoder().decode(opened);
  } catch {
    return "[unable to decrypt this message]";
  }
}
