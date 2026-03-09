import { getDriver } from '../../neo4j/client.js'
import type { GraphData } from '../../types/graph.js'

/**
 * Write graph nodes and edges to Neo4j using MERGE (never CREATE).
 * MERGE ensures idempotency: running twice with the same data produces no duplicates.
 * See GRPH-03 in CONTEXT.md.
 */
export async function writeGraph(data: GraphData): Promise<void> {
  const driver = await getDriver()
  const now = new Date().toISOString()

  // Write nodes using MERGE
  for (const node of data.nodes) {
    await driver.executeQuery(
      `MERGE (n:${node.label} {id: $id}) SET n.qualifiedName = $qualifiedName, n.updatedAt = $now`,
      { id: node.id, qualifiedName: node.qualifiedName, now }
    )
  }

  // Write edges using MERGE
  for (const edge of data.edges) {
    await driver.executeQuery(
      `MATCH (from {id: $fromId}), (to {id: $toId}) MERGE (from)-[r:${edge.type}]->(to) SET r.updatedAt = $now`,
      { fromId: edge.fromId, toId: edge.toId, now }
    )
  }
}
