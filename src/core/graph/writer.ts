import { getDriver } from '../../neo4j/client.js'
import type { GraphData } from '../../types/graph.js'

export interface WriteGraphOptions {
  syncRunId?: string
  contentHash?: string
  filePath?: string
}

/**
 * Write graph nodes and edges to Neo4j using MERGE (never CREATE).
 * MERGE ensures idempotency: running twice with the same data produces no duplicates.
 * See GRPH-03 in CONTEXT.md.
 *
 * When options.syncRunId is provided, stamps syncRunId on all written nodes.
 * When options.filePath and options.contentHash are provided, also MERGEs a File node
 * with id = "${filePath}::file", storing contentHash and syncRunId.
 *
 * Backward compatible: calling without options behaves exactly as Phase 1.
 */
export async function writeGraph(data: GraphData, options?: WriteGraphOptions): Promise<void> {
  const driver = await getDriver()
  const now = new Date().toISOString()
  const syncRunId = options?.syncRunId
  const contentHash = options?.contentHash
  const filePath = options?.filePath

  // Write nodes using MERGE
  for (const node of data.nodes) {
    if (syncRunId) {
      await driver.executeQuery(
        `MERGE (n:${node.label} {id: $id}) SET n.qualifiedName = $qualifiedName, n.updatedAt = $now, n.syncRunId = $syncRunId`,
        { id: node.id, qualifiedName: node.qualifiedName, now, syncRunId }
      )
    } else {
      await driver.executeQuery(
        `MERGE (n:${node.label} {id: $id}) SET n.qualifiedName = $qualifiedName, n.updatedAt = $now`,
        { id: node.id, qualifiedName: node.qualifiedName, now }
      )
    }
  }

  // Write edges using MERGE
  for (const edge of data.edges) {
    await driver.executeQuery(
      `MATCH (from {id: $fromId}), (to {id: $toId}) MERGE (from)-[r:${edge.type}]->(to) SET r.updatedAt = $now`,
      { fromId: edge.fromId, toId: edge.toId, now }
    )
  }

  // Write File node when filePath and contentHash are provided
  if (filePath && contentHash && syncRunId) {
    const fileId = `${filePath}::file`
    await driver.executeQuery(
      `MERGE (f:File {id: $id})
       SET f.qualifiedName = $qualifiedName, f.contentHash = $contentHash, f.syncRunId = $syncRunId, f.updatedAt = $now`,
      { id: fileId, qualifiedName: filePath, contentHash, syncRunId, now }
    )
  }
}
