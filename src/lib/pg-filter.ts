/**
 * Escapes a user-supplied value for use inside a PostgREST `.or()` filter string.
 *
 * Commas and parentheses are structural in PostgREST filter syntax, so raw
 * interpolation lets a user inject extra conditions. Wrapping the value in
 * double quotes (with `"` and `\` escaped) makes it a literal.
 */
export function pgFilterValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Builds a quoted `%term%` pattern that is safe inside `.or()`. */
export function pgLikePattern(term: string): string {
  return pgFilterValue(`%${term}%`);
}
