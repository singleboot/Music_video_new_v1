/**
 * Safe deep clone that strips non-cloneable values (File, Blob, Function, etc.)
 * before passing to `structuredClone`, preventing runtime errors in undo/redo
 * snapshots where node data may contain `File` objects from audio uploads.
 */

// Keys known to store File objects in node data
const FILE_KEYS = new Set(['fileObject']);

/**
 * Recursively strip non-cloneable values from a value tree.
 * Replaces File/Blob instances with `null` and removes functions.
 */
function stripNonCloneable(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  // Files and Blobs are not cloneable → replace with descriptive null
  if (value instanceof File || value instanceof Blob) {
    return null;
  }

  // Functions are not cloneable → remove
  if (typeof value === 'function') {
    return undefined;
  }

  // Date is cloneable but we preserve it
  if (value instanceof Date) {
    return value;
  }

  // RegExp is cloneable
  if (value instanceof RegExp) {
    return value;
  }

  // ArrayBuffer and TypedArrays are cloneable
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value as ArrayBuffer)) {
    return value;
  }

  // Plain objects – recurse
  if (typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(obj)) {
      const cleaned = FILE_KEYS.has(key) ? null : stripNonCloneable(obj[key]);
      if (cleaned !== undefined) {
        result[key] = cleaned;
      }
    }
    return result;
  }

  // Arrays – recurse
  if (Array.isArray(value)) {
    return value.map(stripNonCloneable).filter((v) => v !== undefined);
  }

  // Primitives (string, number, boolean, bigint, symbol) – return as-is
  return value;
}

/**
 * Safely deep-clone a value using `structuredClone` after stripping
 * non-cloneable objects.
 *
 * If `structuredClone` throws (e.g. on unexpected non-cloneable types),
 * falls back to JSON round-trip (which loses functions, Maps, Sets, etc.)
 */
export function safeClone<T>(value: T): T {
  const cleaned = stripNonCloneable(value as unknown);

  try {
    return structuredClone(cleaned) as T;
  } catch {
    // Final fallback: JSON round-trip
    try {
      return JSON.parse(JSON.stringify(cleaned)) as T;
    } catch {
      // Ultimate fallback: return the cleaned value as-is (shallow)
      return cleaned as T;
    }
  }
}
