/**
 * Requirements helpers.
 *
 * Iteration 1 keeps requirements as something you write or paste yourself and
 * then link tests to. The only shared helper needed is the next key number.
 */

/** Next `R<n>` key, one above the highest existing one. */
export function nextKeyNumber(keys: string[]): number {
  let max = 0
  for (const k of keys) {
    const m = /^R(\d+)$/i.exec(k.trim())
    if (m) max = Math.max(max, Number(m[1]))
  }
  return max + 1
}
