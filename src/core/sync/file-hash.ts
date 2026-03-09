import { createHash } from 'node:crypto'

/**
 * Compute a SHA-256 hash of the given string content.
 * Returns a 64-character lowercase hex string.
 * Pure function — no side effects, deterministic.
 */
export function computeHash(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex')
}
