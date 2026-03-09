import neo4j, { Driver } from 'neo4j-driver'
import { readConfig } from '../core/config.js'

let _driver: Driver | null = null

/**
 * Get or create the Neo4j driver singleton.
 * Reads connection config from .codegraph.json.
 * Password is fixed to 'codegraph-local' in v1 (not stored in config).
 */
export async function getDriver(): Promise<Driver> {
  if (_driver === null) {
    const config = await readConfig()
    _driver = neo4j.driver(
      config.neo4j.uri,
      neo4j.auth.basic(config.neo4j.user, 'codegraph-local')
    )
  }
  return _driver
}

/**
 * Close the Neo4j driver if open and reset the singleton.
 */
export async function closeDriver(): Promise<void> {
  if (_driver !== null) {
    await _driver.close()
    _driver = null
  }
}
