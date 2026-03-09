import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock getDriver before importing getImpact
const mockExecuteQuery = vi.fn()
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn().mockResolvedValue({
    executeQuery: mockExecuteQuery,
  }),
}))

describe('getImpact', () => {
  beforeEach(() => {
    mockExecuteQuery.mockReset()
  })

  it('returns startNodeFound=false and empty affected when symbol not found', async () => {
    // First call (find start node) returns no records
    mockExecuteQuery.mockResolvedValueOnce({ records: [] })

    const { getImpact } = await import('../src/core/impact/query.js')
    const result = await getImpact('nonexistent')

    expect(result.startNodeFound).toBe(false)
    expect(result.affected).toEqual([])
    expect(result.symbol).toBe('nonexistent')
  })

  it('returns startNodeFound=true with affected nodes when symbol exists', async () => {
    // First call: find start node
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          get: (key: string) => {
            if (key === 'id') return 'src/db.ts::users.email'
            if (key === 'name') return 'users.email'
          },
        },
      ],
    })
    // Second call: impact traversal
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          get: (key: string) => {
            if (key === 'id') return 'src/api.ts::getUserEndpoint'
            if (key === 'qualifiedName') return 'getUserEndpoint'
            if (key === 'label') return 'Endpoint'
            if (key === 'depth') return BigInt(1)
          },
        },
        {
          get: (key: string) => {
            if (key === 'id') return 'tests/api.test.ts::testGetUser'
            if (key === 'qualifiedName') return 'testGetUser'
            if (key === 'label') return 'Test'
            if (key === 'depth') return BigInt(2)
          },
        },
      ],
    })

    const { getImpact } = await import('../src/core/impact/query.js')
    const result = await getImpact('users.email')

    expect(result.startNodeFound).toBe(true)
    expect(result.symbol).toBe('users.email')
    expect(result.affected).toHaveLength(2)
    expect(result.affected[0]).toEqual({
      id: 'src/api.ts::getUserEndpoint',
      qualifiedName: 'getUserEndpoint',
      label: 'Endpoint',
      depth: 1,
    })
    expect(result.affected[1]).toEqual({
      id: 'tests/api.test.ts::testGetUser',
      qualifiedName: 'testGetUser',
      label: 'Test',
      depth: 2,
    })
  })

  it('uses variable-length [*1..10] traversal in the Cypher query', async () => {
    // First call: find start node
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        {
          get: (key: string) => {
            if (key === 'id') return 'src/db.ts::users.email'
            if (key === 'name') return 'users.email'
          },
        },
      ],
    })
    // Second call: impact traversal
    mockExecuteQuery.mockResolvedValueOnce({ records: [] })

    const { getImpact } = await import('../src/core/impact/query.js')
    await getImpact('users.email')

    // The second call (impact query) should contain [*1..10]
    const impactQueryCall = mockExecuteQuery.mock.calls[1]
    expect(impactQueryCall[0]).toContain('[*1..10]')
  })

  it('uses CONTAINS for partial symbol name matching', async () => {
    // First call returns empty to stop early
    mockExecuteQuery.mockResolvedValueOnce({ records: [] })

    const { getImpact } = await import('../src/core/impact/query.js')
    await getImpact('email')

    // The first call (find start node) should contain CONTAINS
    const findNodeCall = mockExecuteQuery.mock.calls[0]
    expect(findNodeCall[0]).toContain('CONTAINS')
  })
})
