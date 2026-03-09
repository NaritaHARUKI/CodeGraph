import type { Driver } from 'neo4j-driver'

/**
 * Delete all nodes whose syncRunId does not match the current run (or is NULL).
 * Uses a count-then-delete pattern to avoid unnecessary write transactions.
 *
 * Returns the number of orphan nodes deleted.
 */
export async function sweepOrphans(syncRunId: string, driver: Driver): Promise<number> {
  // First, count nodes that are stale
  const countResult = await driver.executeQuery(
    'MATCH (n) WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL RETURN count(n) AS cnt',
    { syncRunId }
  )

  const count = Number(countResult.records[0].get('cnt') as bigint)

  if (count === 0) {
    return 0
  }

  // Delete stale nodes. Try batched transactions first; fall back to simple delete.
  try {
    await driver.executeQuery(
      `MATCH (n) WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL
       CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 1000 ROWS`,
      { syncRunId }
    )
  } catch {
    // Fallback for Neo4j versions that don't support CALL {} IN TRANSACTIONS via executeQuery
    await driver.executeQuery(
      'MATCH (n) WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL DETACH DELETE n',
      { syncRunId }
    )
  }

  return count
}
