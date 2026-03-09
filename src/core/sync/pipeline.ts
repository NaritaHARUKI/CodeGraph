import { readFile } from 'fs/promises'
import { randomUUID } from 'node:crypto'
import fg from 'fast-glob'
import { getDriver } from '../../neo4j/client.js'
import { parseFile } from '../parser/ai-parser.js'
import { writeGraph } from '../graph/writer.js'
import { computeHash } from './file-hash.js'
import { sweepOrphans } from './sweeper.js'
import type { CodeGraphConfig } from '../../types/config.js'

export interface SyncResult {
  scanned: number
  parsed: number
  skipped: number
  deleted: number
  errors: number
}

/**
 * Full sync pipeline: discover files, hash-check for incremental skipping,
 * parse changed files via AI, write to Neo4j with syncRunId stamping,
 * and finally sweep orphan nodes from deleted files.
 *
 * @param config   CodeGraph config (exclude patterns, Neo4j connection)
 * @param onProgress  Optional callback invoked with relative file path for progress display
 */
export async function syncProject(
  config: CodeGraphConfig,
  onProgress?: (file: string) => void
): Promise<SyncResult> {
  const syncRunId = randomUUID()
  const driver = await getDriver()

  const result: SyncResult = {
    scanned: 0,
    parsed: 0,
    skipped: 0,
    deleted: 0,
    errors: 0,
  }

  // Discover files using fast-glob
  const files: string[] = await fg('**/*', {
    cwd: process.cwd(),
    ignore: config.exclude,
    absolute: true,
    onlyFiles: true,
    dot: false,
  })

  result.scanned = files.length

  // Process each file sequentially (not parallel — avoids overwhelming AI parser)
  for (const filePath of files) {
    let content: string
    try {
      content = await readFile(filePath, 'utf-8')
    } catch (err) {
      console.warn(`[sync] Failed to read ${filePath}: ${err}`)
      result.errors++
      continue
    }

    const relativePath = filePath.replace(process.cwd() + '/', '')
    const newHash = computeHash(content)
    const fileNodeId = `${relativePath}::file`
    const filePrefix = `${relativePath}::`

    // Query stored hash from Neo4j File node
    const hashResult = await driver.executeQuery(
      'MATCH (f:File {id: $id}) RETURN f.contentHash AS hash',
      { id: fileNodeId }
    )
    const storedHash: string | null = hashResult.records[0]?.get('hash') ?? null

    if (storedHash === newHash) {
      // File unchanged — stamp syncRunId so it survives the sweep
      await driver.executeQuery(
        'MATCH (f:File {id: $id}) SET f.syncRunId = $syncRunId',
        { id: fileNodeId, syncRunId }
      )
      await driver.executeQuery(
        'MATCH (n) WHERE n.id STARTS WITH $prefix SET n.syncRunId = $syncRunId',
        { prefix: filePrefix, syncRunId }
      )
      result.skipped++
      onProgress?.(relativePath)
      continue
    }

    // File is new or changed — delete old nodes for this file, then re-parse
    if (storedHash !== null) {
      await driver.executeQuery(
        'MATCH (n) WHERE n.id STARTS WITH $prefix DETACH DELETE n',
        { prefix: filePrefix }
      )
    }

    const graphData = await parseFile(relativePath, content)
    if (graphData === null) {
      console.warn(`[sync] parseFile returned null for ${relativePath}`)
      result.errors++
      onProgress?.(relativePath)
      continue
    }

    await writeGraph(graphData, { syncRunId, contentHash: newHash, filePath: relativePath })
    result.parsed++
    onProgress?.(relativePath)
  }

  // Mark-and-sweep: remove nodes from deleted files
  result.deleted = await sweepOrphans(syncRunId, driver)

  return result
}
