import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'

export interface GraphSnapshot {
  capturedAt: string
  nodeIds: string[]
  edgeFingerprints: string[]
}

/**
 * Write the current graph snapshot to .codegraph-baseline.json in the given directory.
 * The edgeFingerprints format is "fromId->type->toId".
 */
export async function saveSnapshot(
  snapshot: GraphSnapshot,
  dir = process.cwd()
): Promise<void> {
  const filePath = join(dir, '.codegraph-baseline.json')
  await writeFile(filePath, JSON.stringify(snapshot, null, 2), 'utf-8')
}

/**
 * Read and parse .codegraph-baseline.json from the given directory.
 * Returns null if the file does not exist or cannot be parsed.
 */
export async function loadSnapshot(dir = process.cwd()): Promise<GraphSnapshot | null> {
  const filePath = join(dir, '.codegraph-baseline.json')
  try {
    const content = await readFile(filePath, 'utf-8')
    return JSON.parse(content) as GraphSnapshot
  } catch {
    return null
  }
}
