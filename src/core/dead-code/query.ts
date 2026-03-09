import { getDriver } from '../../neo4j/client.js'

/**
 * Represents a node in the dead-code analysis result.
 */
export interface DeadCodeNode {
  id: string
  qualifiedName: string
  label: string
}

/**
 * The result of a dead-code analysis query.
 */
export interface DeadCodeResult {
  nodes: DeadCodeNode[]
}

/**
 * Labels that represent entry points — these are expected to have no
 * incoming edges by design, so they should be excluded from dead-code results.
 */
const ENTRY_POINT_LABELS = new Set(['Endpoint', 'Service', 'Test', 'File'])

/**
 * Find all nodes with zero incoming edges in the graph.
 *
 * Entry-point labels (Endpoint, Service, Test, File) are excluded from
 * results because they are expected starting points with no callers.
 *
 * Results are ordered by label then qualifiedName for deterministic output.
 */
export async function getDeadCode(): Promise<DeadCodeResult> {
  const driver = await getDriver()

  const queryResult = await driver.executeQuery(
    `MATCH (n)
     WHERE NOT ()-[]->(n) AND n.qualifiedName IS NOT NULL
     RETURN n.id AS id, n.qualifiedName AS qualifiedName, labels(n)[0] AS label
     ORDER BY label, qualifiedName`
  )

  const nodes: DeadCodeNode[] = queryResult.records
    .map((record) => ({
      id: record.get('id') as string,
      qualifiedName: record.get('qualifiedName') as string,
      label: record.get('label') as string,
    }))
    .filter((node) => !ENTRY_POINT_LABELS.has(node.label))

  return { nodes }
}
