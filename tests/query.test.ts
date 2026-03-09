import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * Tests for NL query: prompt building, mutation guard, mock execution.
 */

// Mock execa before importing nl-query
const mockExeca = vi.fn()
vi.mock('execa', () => ({
  execa: mockExeca,
}))

// Mock getDriver before importing nl-query
const mockExecuteQuery = vi.fn()
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn().mockResolvedValue({
    executeQuery: mockExecuteQuery,
  }),
  closeDriver: vi.fn().mockResolvedValue(undefined),
}))

describe('buildNLQueryPrompt', () => {
  it('includes NODE_LABELS (Service, Module, Endpoint) and EDGE_TYPES (CALLS, RETURNS) in the prompt string', async () => {
    const { buildNLQueryPrompt } = await import('../src/core/query/nl-query.js')
    const prompt = buildNLQueryPrompt('show endpoints')

    // NODE_LABELS checks
    expect(prompt).toContain('Service')
    expect(prompt).toContain('Module')
    expect(prompt).toContain('Endpoint')
    expect(prompt).toContain('Function')
    expect(prompt).toContain('DBTable')

    // EDGE_TYPES checks
    expect(prompt).toContain('CALLS')
    expect(prompt).toContain('RETURNS')
    expect(prompt).toContain('READS')
    expect(prompt).toContain('WRITES')
  })

  it('includes the user question in the prompt string', async () => {
    const { buildNLQueryPrompt } = await import('../src/core/query/nl-query.js')
    const question = 'which endpoints use the users table'
    const prompt = buildNLQueryPrompt(question)

    expect(prompt).toContain(question)
  })
})

describe('nlQuery mutation guard', () => {
  beforeEach(() => {
    mockExecuteQuery.mockReset()
    mockExeca.mockReset()
  })

  it('rejects Cypher containing MERGE keyword', async () => {
    const { nlQuery } = await import('../src/core/query/nl-query.js')

    // Mock empty graph check (returns count > 0 so we don't get early exit)
    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (_k: string) => 5 }], // total = 5 nodes
    })

    // Claude returns MERGE-containing Cypher
    mockExeca.mockResolvedValueOnce({
      stdout: 'MATCH (n) MERGE (n)-[:CALLS]->(m)',
    })

    const result = await nlQuery('do something unsafe')

    expect(result.error).toBeDefined()
    expect(result.error).toContain('mutations')
    expect(result.records).toHaveLength(0)
  })

  it('rejects CREATE', async () => {
    const { nlQuery } = await import('../src/core/query/nl-query.js')

    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (_k: string) => 5 }],
    })
    mockExeca.mockResolvedValueOnce({ stdout: 'CREATE (n:Node {id: "test"})' })

    const result = await nlQuery('create a node')
    expect(result.error).toContain('mutations')
  })

  it('rejects DELETE', async () => {
    const { nlQuery } = await import('../src/core/query/nl-query.js')

    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (_k: string) => 5 }],
    })
    mockExeca.mockResolvedValueOnce({ stdout: 'MATCH (n) DELETE n' })

    const result = await nlQuery('delete all nodes')
    expect(result.error).toContain('mutations')
  })
})

describe('nlQuery execution', () => {
  beforeEach(() => {
    mockExecuteQuery.mockReset()
    mockExeca.mockReset()
  })

  it('returns records from Neo4j when Claude generates valid read-only Cypher', async () => {
    const { nlQuery } = await import('../src/core/query/nl-query.js')

    // Mock graph is non-empty
    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (_k: string) => 3 }],
    })

    // Claude returns valid read Cypher
    mockExeca.mockResolvedValueOnce({
      stdout: 'MATCH (n:Endpoint) RETURN n.id',
    })

    // Neo4j returns records for the Cypher query
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          keys: ['n.id'],
          get: (key: string) => {
            if (key === 'n.id') return 'src/api.ts::getUsers'
          },
        },
      ],
    })

    const result = await nlQuery('show all endpoints')

    expect(result.error).toBeUndefined()
    expect(result.cypher).toBe('MATCH (n:Endpoint) RETURN n.id')
    expect(result.records).toHaveLength(1)
    expect(result.records[0]).toEqual({ 'n.id': 'src/api.ts::getUsers' })
  })

  it('returns error field when Claude CLI subprocess fails', async () => {
    const { nlQuery } = await import('../src/core/query/nl-query.js')

    // Mock graph is non-empty
    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (_k: string) => 3 }],
    })

    // Claude CLI throws
    mockExeca.mockRejectedValueOnce(new Error('Claude CLI not available'))

    const result = await nlQuery('show endpoints')

    expect(result.error).toBeDefined()
    expect(result.records).toHaveLength(0)
  })

  it('returns error field when generated Cypher fails to execute against Neo4j', async () => {
    const { nlQuery } = await import('../src/core/query/nl-query.js')

    // Mock graph is non-empty
    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (_k: string) => 3 }],
    })

    // Claude returns valid-looking Cypher
    mockExeca.mockResolvedValueOnce({
      stdout: 'MATCH (n:Endpoint) RETURN n.id',
    })

    // Neo4j executeQuery throws for the actual query
    mockExecuteQuery.mockRejectedValueOnce(new Error('Invalid Cypher syntax'))

    const result = await nlQuery('show endpoints')

    expect(result.error).toBeDefined()
    expect(result.error).toContain('Cypher execution failed')
    expect(result.cypher).toBe('MATCH (n:Endpoint) RETURN n.id')
    expect(result.records).toHaveLength(0)
  })
})
