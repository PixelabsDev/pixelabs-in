/**
 * Compare two secrets in time that does not depend on where they differ.
 *
 * Deliberately does not hash: SHA-256 on a secret is what CodeQL reports as an
 * "insufficient password hash", and nothing here stores a password — this is a
 * comparison, not a hash. Comparing over the longer length and folding in the
 * length difference keeps the loop count independent of the input.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}
