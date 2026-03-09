import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { existsSync, rmSync } from 'fs'
import { join } from 'path'
import { execa } from 'execa'
import neo4j from 'neo4j-driver'

/**
 * Integration tests for `codegraph init`.
 *
 * These tests require Docker to be running.
 * They start the real Neo4j container and verify the full init flow.
 */

const CONFIG_PATH = join(process.cwd(), '.codegraph.json')
const BOLT_URI = 'bolt://localhost:7687'

async function checkDockerAvailable(): Promise<boolean> {
  try {
    await execa('docker', ['info'], { timeout: 5000 })
    return true
  } catch {
    return false
  }
}

const DOCKER_AVAILABLE = await checkDockerAvailable()

describe.skipIf(!DOCKER_AVAILABLE)('codegraph init (integration)', () => {
  beforeAll(async () => {
    // Clean up any existing config from a previous test run
    if (existsSync(CONFIG_PATH)) {
      rmSync(CONFIG_PATH)
    }
  })

  afterAll(async () => {
    // Clean up config created by init
    if (existsSync(CONFIG_PATH)) {
      rmSync(CONFIG_PATH)
    }
  })

  it('creates .codegraph.json in current directory', async () => {
    await execa('node', ['dist/index.js', 'init'], {
      cwd: process.cwd(),
      timeout: 120_000,
    })

    expect(existsSync(CONFIG_PATH)).toBe(true)

    const { default: fs } = await import('fs/promises')
    const content = await fs.readFile(CONFIG_PATH, 'utf-8')
    const config = JSON.parse(content)

    expect(config.version).toBe('1')
    expect(config.neo4j.uri).toBe('bolt://localhost:7687')
    expect(config.neo4j.user).toBe('neo4j')
  }, 120_000)

  it('Neo4j has uniqueness constraints for all 10 node labels', async () => {
    const driver = neo4j.driver(BOLT_URI, neo4j.auth.basic('neo4j', 'codegraph-local'))

    try {
      const result = await driver.executeQuery('SHOW CONSTRAINTS')
      const constraints = result.records

      // Verify we have at least 10 uniqueness constraints (one per node label)
      // Neo4j 5 reports type as "NODE_PROPERTY_UNIQUENESS"
      const uniquenessConstraints = constraints.filter((r) => {
        const type = r.get('type') as string
        return (
          type === 'UNIQUENESS' ||
          type === 'NODE_UNIQUENESS' ||
          type === 'NODE_KEY' ||
          type === 'NODE_PROPERTY_UNIQUENESS'
        )
      })

      expect(uniquenessConstraints.length).toBeGreaterThanOrEqual(10)
    } finally {
      await driver.close()
    }
  }, 30_000)
})
