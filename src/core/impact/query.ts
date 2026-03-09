import { getDriver } from '../../neo4j/client.js'

/**
 * Represents a node in the impact traversal result.
 */
export interface ImpactNode {
  id: string
  qualifiedName: string
  label: string
  depth: number
}

/**
 * The result of an impact analysis query.
 */
export interface ImpactResult {
  symbol: string
  startNodeFound: boolean
  affected: ImpactNode[]
}

/**
 * Find all downstream nodes affected by a change to the given symbol.
 *
 * Uses CONTAINS for ergonomic partial matching so users can type "email"
 * instead of the full qualified name.
 *
 * Traversal is depth-capped at [*1..10] to avoid runaway queries on
 * deeply connected graphs.
 */
export async function getImpact(symbol: string): Promise<ImpactResult> {
  const driver = await getDriver()

  // Step 1: Find the start node using CONTAINS for partial matching
  const findResult = await driver.executeQuery(
    `MATCH (n)
     WHERE n.qualifiedName CONTAINS $symbol
     RETURN n.id AS id, n.qualifiedName AS name
     LIMIT 1`,
    { symbol }
  )

  if (findResult.records.length === 0) {
    return { symbol, startNodeFound: false, affected: [] }
  }

  const startId: string = findResult.records[0].get('id')

  // Step 2: Traverse all downstream nodes up to depth 10
  // Use path variable to compute depth directly from traversal
  const impactResult = await driver.executeQuery(
    `MATCH p = (start {id: $startId})-[*1..10]->(affected)
     WHERE affected.id <> $startId
     WITH DISTINCT affected,
          min(length(p)) AS depth
     RETURN affected.id AS id,
            affected.qualifiedName AS qualifiedName,
            labels(affected)[0] AS label,
            depth
     ORDER BY depth, label, qualifiedName`,
    { startId }
  )

  const affected: ImpactNode[] = impactResult.records.map((record) => ({
    id: record.get('id') as string,
    qualifiedName: record.get('qualifiedName') as string,
    label: record.get('label') as string,
    depth: Number(record.get('depth')),
  }))

  return { symbol, startNodeFound: true, affected }
}
