import { getDriver } from './client.js'
import { NODE_LABELS } from '../core/parser/schema.js'

/**
 * Initialize Neo4j graph schema by creating uniqueness constraints and indexes
 * for all 10 node labels defined in the graph schema.
 *
 * Constraints ensure MERGE operations on node id are idempotent (GRPH-03).
 */
export async function initSchema(): Promise<void> {
  const driver = await getDriver()

  for (const label of NODE_LABELS) {
    // Uniqueness constraint on id (backs MERGE idempotency)
    await driver.executeQuery(
      `CREATE CONSTRAINT IF NOT EXISTS FOR (n:${label}) REQUIRE n.id IS UNIQUE`
    )

    // Index on qualifiedName for lookup performance
    await driver.executeQuery(
      `CREATE INDEX IF NOT EXISTS FOR (n:${label}) ON (n.qualifiedName)`
    )
  }
}
