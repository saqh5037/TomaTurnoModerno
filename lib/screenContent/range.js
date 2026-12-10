/** Parse one inclusive HTTP byte range. Unsupported syntax is ignored. */
export function parseRange(headerValue, size) {
  const match = typeof headerValue === "string" && /^bytes=([0-9]*)-([0-9]*)$/i.exec(headerValue);
  if (!match || (!match[1] && !match[2])) return { type: "full" };

  const unsatisfiable = { type: "unsatisfiable" };
  if (size === 0) return unsatisfiable;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (suffixLength === 0) return unsatisfiable;
    return { type: "partial", start: Math.max(0, size - suffixLength), end: size - 1 };
  }

  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start >= size || start > end) return unsatisfiable;
  return { type: "partial", start, end };
}
