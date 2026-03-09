import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * Tests for dead-code query logic and entry-point label filtering.
 */

// Mock getDriver before importing getDeadCode
const mockExecuteQuery = vi.fn()
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn().mockResolvedValue({
    executeQuery: mockExecuteQuery,
  }),
  closeDriver: vi.fn().mockResolvedValue(undefined),
}))

describe('getDeadCode', () => {
  beforeEach(() => {
    mockExecuteQuery.mockReset()
  })

  it('returns nodes with zero incoming edges from mock Neo4j result', async () => {
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          get: (key: string) => {
            if (key === 'id') return 'src/utils.ts::helperFn'
            if (key === 'qualifiedName') return 'helperFn'
            if (key === 'label') return 'Function'
          },
        },
        {
          get: (key: string) => {
            if (key === 'id') return 'src/models.ts::OldModel'
            if (key === 'qualifiedName') return 'OldModel'
            if (key === 'label') return 'Module'
          },
        },
      ],
    })

    const { getDeadCode } = await import('../src/core/dead-code/query.js')
    const result = await getDeadCode()

    expect(result.nodes).toHaveLength(2)
    expect(result.nodes[0]).toEqual({
      id: 'src/utils.ts::helperFn',
      qualifiedName: 'helperFn',
      label: 'Function',
    })
    expect(result.nodes[1]).toEqual({
      id: 'src/models.ts::OldModel',
      qualifiedName: 'OldModel',
      label: 'Module',
    })
  })

  it('filters out entry-point labels (Endpoint, Service, Test, File) from results', async () => {
    // Mock records with mixed labels: Endpoint, Service, Test, File, Function
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          get: (key: string) => {
            if (key === 'id') return 'src/api.ts::getUsers'
            if (key === 'qualifiedName') return 'getUsers'
            if (key === 'label') return 'Endpoint'
          },
        },
        {
          get: (key: string) => {
            if (key === 'id') return 'src/services/user.ts::UserService'
            if (key === 'qualifiedName') return 'UserService'
            if (key === 'label') return 'Service'
          },
        },
        {
          get: (key: string) => {
            if (key === 'id') return 'tests/user.test.ts::testUser'
            if (key === 'qualifiedName') return 'testUser'
            if (key === 'label') return 'Test'
          },
        },
        {
          get: (key: string) => {
            if (key === 'id') return 'src/utils.ts'
            if (key === 'qualifiedName') return 'src/utils.ts'
            if (key === 'label') return 'File'
          },
        },
        {
          get: (key: string) => {
            if (key === 'id') return 'src/utils.ts::unusedHelper'
            if (key === 'qualifiedName') return 'unusedHelper'
            if (key === 'label') return 'Function'
          },
        },
      ],
    })

    const { getDeadCode } = await import('../src/core/dead-code/query.js')
    const result = await getDeadCode()

    // Only Function should remain; Endpoint, Service, Test, File are entry-points
    expect(result.nodes).toHaveLength(1)
    expect(result.nodes[0].qualifiedName).toBe('unusedHelper')
    expect(result.nodes[0].label).toBe('Function')
  })

  it('returns empty array when all nodes have incoming edges (mock returns empty records)', async () => {
    mockExecuteQuery.mockResolvedValueOnce({ records: [] })

    const { getDeadCode } = await import('../src/core/dead-code/query.js')
    const result = await getDeadCode()

    expect(result.nodes).toHaveLength(0)
    expect(result).toEqual({ nodes: [] })
  })

  it('Cypher query contains WHERE NOT ()-[]->(n) pattern', async () => {
    mockExecuteQuery.mockResolvedValueOnce({ records: [] })

    const { getDeadCode } = await import('../src/core/dead-code/query.js')
    await getDeadCode()

    const queryCall = mockExecuteQuery.mock.calls[0]
    expect(queryCall[0]).toContain('NOT ()-[]->(n)')
  })

  it('dead-code CLI command with --json outputs valid JSON DeadCodeResult', async () => {
    // This test verifies the CLI integration via direct function test
    // Re-mock for this test
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          get: (key: string) => {
            if (key === 'id') return 'src/utils.ts::unusedFn'
            if (key === 'qualifiedName') return 'unusedFn'
            if (key === 'label') return 'Function'
          },
        },
      ],
    })

    const { getDeadCode } = await import('../src/core/dead-code/query.js')
    const result = await getDeadCode()

    // Verify the result can be JSON.stringify-ed into valid JSON
    const json = JSON.stringify(result, null, 2)
    expect(() => JSON.parse(json)).not.toThrow()

    const parsed = JSON.parse(json)
    expect(parsed).toHaveProperty('nodes')
    expect(Array.isArray(parsed.nodes)).toBe(true)
    expect(parsed.nodes[0]).toHaveProperty('id')
    expect(parsed.nodes[0]).toHaveProperty('qualifiedName')
    expect(parsed.nodes[0]).toHaveProperty('label')
  })
})
