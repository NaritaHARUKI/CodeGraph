import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import neo4j, { Driver } from 'neo4j-driver'
import { execa } from 'execa'

/**
 * Integration tests for MERGE idempotency (GRPH-03).
 *
 * These tests verify that:
 * - MERGE on the same node id twice produces exactly 1 node
 * - MERGE on the same relationship twice produces exactly 1 relationship
 *
 * Requires a running Neo4j instance (from `codegraph init`).
 * Tests are skipped if Docker is not available or Neo4j is not reachable.
 */

const BOLT_URI = 'bolt://localhost:7687'

async function checkDockerAvailable(): Promise<boolean> {
  try {
    await execa('docker', ['info'], { timeout: 5000 })
    return true
  } catch {
    return false
  }
}

async function checkNeo4jReachable(): Promise<boolean> {
  const d = neo4j.driver(BOLT_URI, neo4j.auth.basic('neo4j', 'codegraph-local'))
  try {
    await d.verifyConnectivity()
    return true
  } catch {
    return false
  } finally {
    await d.close()
  }
}

const DOCKER_AVAILABLE = await checkDockerAvailable()
const NEO4J_AVAILABLE = DOCKER_AVAILABLE && await checkNeo4jReachable()

let driver: Driver | null = null

describe.skipIf(!NEO4J_AVAILABLE)('MERGE idempotency (integration)', () => {
  beforeAll(async () => {
    driver = neo4j.driver(BOLT_URI, neo4j.auth.basic('neo4j', 'codegraph-local'))
    // Clean up test nodes from previous runs
    await driver.executeQuery(
      'MATCH (n:Function) WHERE n.id STARTS WITH "test/" DETACH DELETE n'
    )
  }, 30_000)

  afterAll(async () => {
    if (!driver) return
    // Clean up test nodes
    try {
      await driver.executeQuery(
        'MATCH (n:Function) WHERE n.id STARTS WITH "test/" DETACH DELETE n'
      )
    } finally {
      await driver.close()
      driver = null
    }
  }, 30_000)

  it('MERGE same node id twice produces exactly 1 node', async () => {
    const nodeId = 'test/file.ts::myFunc'

    // MERGE the same node twice
    await driver!.executeQuery(
      'MERGE (n:Function {id: $id}) SET n.qualifiedName = $qualifiedName',
      { id: nodeId, qualifiedName: 'test/file.ts::myFunc' }
    )
    await driver!.executeQuery(
      'MERGE (n:Function {id: $id}) SET n.qualifiedName = $qualifiedName',
      { id: nodeId, qualifiedName: 'test/file.ts::myFunc' }
    )

    // Count nodes with that id — must be exactly 1
    const result = await driver!.executeQuery(
      'MATCH (n:Function {id: $id}) RETURN count(n) AS cnt',
      { id: nodeId }
    )
    const count = result.records[0].get('cnt') as bigint
    expect(Number(count)).toBe(1)
  }, 30_000)

  it('MERGE same relationship twice produces exactly 1 relationship', async () => {
    const fromId = 'test/file.ts::callerFunc'
    const toId = 'test/file.ts::calleeFunc'

    // Create two nodes
    await driver!.executeQuery(
      'MERGE (n:Function {id: $id}) SET n.qualifiedName = $id',
      { id: fromId }
    )
    await driver!.executeQuery(
      'MERGE (n:Function {id: $id}) SET n.qualifiedName = $id',
      { id: toId }
    )

    // MERGE the same relationship twice
    await driver!.executeQuery(
      `MATCH (a:Function {id: $fromId}), (b:Function {id: $toId})
       MERGE (a)-[r:CALLS]->(b)`,
      { fromId, toId }
    )
    await driver!.executeQuery(
      `MATCH (a:Function {id: $fromId}), (b:Function {id: $toId})
       MERGE (a)-[r:CALLS]->(b)`,
      { fromId, toId }
    )

    // Count relationships — must be exactly 1
    const result = await driver!.executeQuery(
      `MATCH (a:Function {id: $fromId})-[r:CALLS]->(b:Function {id: $toId})
       RETURN count(r) AS cnt`,
      { fromId, toId }
    )
    const count = result.records[0].get('cnt') as bigint
    expect(Number(count)).toBe(1)
  }, 30_000)
})
