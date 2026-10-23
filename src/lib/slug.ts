import { customAlphabet } from "nanoid";

const generateStamp = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 5);

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}

export function uniqueSlug(base: string): string {
  // Use cryptographically secure random values instead of Math.random
  // which can be predictable
  const stamp = generateStamp();
  return `${slugify(base) || "post"}-${stamp}`;
}
