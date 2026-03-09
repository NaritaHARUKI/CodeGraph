import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computeHash } from '../src/core/sync/file-hash.js'

// ---- computeHash unit tests ----

describe('computeHash', () => {
  it('returns a 64-character hex string', () => {
    const hash = computeHash('hello')
    expect(hash).toHaveLength(64)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is deterministic — same input always yields same hash', () => {
    const hash1 = computeHash('hello')
    const hash2 = computeHash('hello')
    expect(hash1).toBe(hash2)
  })

  it('produces distinct hashes for distinct inputs', () => {
    const hash1 = computeHash('hello')
    const hash2 = computeHash('world')
    expect(hash1).not.toBe(hash2)
  })

  it('handles empty string without error', () => {
    const hash = computeHash('')
    expect(hash).toHaveLength(64)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })
})

// ---- writeGraph with syncRunId unit tests ----

// Mock getDriver before importing writeGraph
const mockExecuteQuery = vi.fn().mockResolvedValue({ records: [] })
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn().mockResolvedValue({
    executeQuery: mockExecuteQuery,
  }),
}))

describe('writeGraph with syncRunId', () => {
  beforeEach(() => {
    mockExecuteQuery.mockClear()
  })

  it('stamps syncRunId on all MERGE node queries when provided', async () => {
    const { writeGraph } = await import('../src/core/graph/writer.js')
    const data = {
      nodes: [{ id: 'src/foo.ts::myFunc', label: 'Function' as const, qualifiedName: 'myFunc' }],
      edges: [],
    }

    await writeGraph(data, { syncRunId: 'run-abc' })

    // At least one call should include the syncRunId param
    const calls = mockExecuteQuery.mock.calls
    const hasSyncRunId = calls.some(([_query, params]: [string, Record<string, unknown>]) =>
      params && params.syncRunId === 'run-abc'
    )
    expect(hasSyncRunId).toBe(true)
  })

  it('writes a File node with contentHash when filePath and contentHash are provided', async () => {
    const { writeGraph } = await import('../src/core/graph/writer.js')
    const data = { nodes: [], edges: [] }

    await writeGraph(data, {
      syncRunId: 'run-abc',
      contentHash: 'deadbeef',
      filePath: 'src/foo.ts',
    })

    // Should have made a call that includes contentHash and a File node
    const calls = mockExecuteQuery.mock.calls
    const hasFileNode = calls.some(([_query, params]: [string, Record<string, unknown>]) =>
      params && params.contentHash === 'deadbeef'
    )
    expect(hasFileNode).toBe(true)
  })

  it('is backward compatible — works without options (no syncRunId in queries)', async () => {
    const { writeGraph } = await import('../src/core/graph/writer.js')
    const data = {
      nodes: [{ id: 'src/bar.ts::myFn', label: 'Function' as const, qualifiedName: 'myFn' }],
      edges: [],
    }

    await expect(writeGraph(data)).resolves.toBeUndefined()
    // Should still call executeQuery (no crash)
    expect(mockExecuteQuery).toHaveBeenCalled()
  })
})

// ---- sweepOrphans unit tests ----

describe('sweepOrphans', () => {
  it('queries for nodes where syncRunId does not match or is null', async () => {
    const mockDriver = {
      executeQuery: vi.fn()
        .mockResolvedValueOnce({
          // First call: count query
          records: [{ get: (_key: string) => BigInt(5) }],
        })
        .mockResolvedValueOnce({ records: [] }), // Second call: delete query
    }

    const { sweepOrphans } = await import('../src/core/sync/sweeper.js')
    const count = await sweepOrphans('current-run-id', mockDriver as never)

    expect(count).toBe(5)

    // First call should be a count query involving syncRunId
    const firstCall = mockDriver.executeQuery.mock.calls[0]
    expect(firstCall[0]).toContain('syncRunId')
    expect(firstCall[1]).toEqual(expect.objectContaining({ syncRunId: 'current-run-id' }))
  })

  it('does not run delete query when count is 0', async () => {
    const mockDriver = {
      executeQuery: vi.fn().mockResolvedValueOnce({
        records: [{ get: (_key: string) => BigInt(0) }],
      }),
    }

    const { sweepOrphans } = await import('../src/core/sync/sweeper.js')
    const count = await sweepOrphans('current-run-id', mockDriver as never)

    expect(count).toBe(0)
    // Only 1 call (count), no delete
    expect(mockDriver.executeQuery).toHaveBeenCalledTimes(1)
  })

  it('returns 0 and does not crash when all nodes match syncRunId', async () => {
    const mockDriver = {
      executeQuery: vi.fn().mockResolvedValueOnce({
        records: [{ get: (_key: string) => BigInt(0) }],
      }),
    }

    const { sweepOrphans } = await import('../src/core/sync/sweeper.js')
    const count = await sweepOrphans('matching-run-id', mockDriver as never)

    expect(count).toBe(0)
  })
})
