import { getDriver } from '../../neo4j/client.js'
import type { GraphSnapshot } from './snapshot.js'

export interface BreakingChange {
  type: 'removed_node' | 'removed_edge'
  description: string
}

export interface CheckResult {
  breaking: BreakingChange[]
  baseline: GraphSnapshot
  live: GraphSnapshot
}

/**
 * Capture a snapshot of the live graph from Neo4j.
 *
 * Queries:
 * - All node IDs ordered by id
 * - All edge fingerprints in "fromId->type->toId" format ordered by fingerprint
 */
export async function captureSnapshot(): Promise<GraphSnapshot> {
  const driver = await getDriver()

  // Fetch all node IDs
  const nodesResult = await driver.executeQuery(
    'MATCH (n) WHERE n.id IS NOT NULL RETURN n.id AS id ORDER BY id'
  )
  const nodeIds = nodesResult.records.map((r) => String(r.get('id')))

  // Fetch all edge fingerprints
  const edgesResult = await driver.executeQuery(
    "MATCH (a)-[r]->(b) WHERE a.id IS NOT NULL AND b.id IS NOT NULL RETURN a.id + '->' + type(r) + '->' + b.id AS fingerprint ORDER BY fingerprint"
  )
  const edgeFingerprints = edgesResult.records.map((r) => String(r.get('fingerprint')))

  return {
    capturedAt: new Date().toISOString(),
    nodeIds,
    edgeFingerprints,
  }
}

/**
 * Compare a baseline snapshot to the live snapshot.
 *
 * Breaking changes are REMOVALS only:
 * - Nodes present in baseline but missing from live → removed_node
 * - Edges present in baseline but missing from live → removed_edge
 *
 * Additions (in live but not in baseline) are NOT breaking changes.
 */
export function diffSnapshots(
  baseline: GraphSnapshot,
  live: GraphSnapshot
): BreakingChange[] {
  const liveNodeSet = new Set(live.nodeIds)
  const liveEdgeSet = new Set(live.edgeFingerprints)
  const changes: BreakingChange[] = []

  for (const nodeId of baseline.nodeIds) {
    if (!liveNodeSet.has(nodeId)) {
      changes.push({ type: 'removed_node', description: `Node removed: ${nodeId}` })
    }
  }

  for (const fingerprint of baseline.edgeFingerprints) {
    if (!liveEdgeSet.has(fingerprint)) {
      changes.push({ type: 'removed_edge', description: `Edge removed: ${fingerprint}` })
    }
  }

  return changes
}
