import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---- Mock all I/O dependencies before importing pipeline ----

const mockExecuteQuery = vi.fn()
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn().mockResolvedValue({
    executeQuery: mockExecuteQuery,
  }),
  closeDriver: vi.fn().mockResolvedValue(undefined),
}))

const mockParseFile = vi.fn()
vi.mock('../src/core/parser/ai-parser.js', () => ({
  parseFile: mockParseFile,
}))

const mockWriteGraph = vi.fn()
vi.mock('../src/core/graph/writer.js', () => ({
  writeGraph: mockWriteGraph,
}))

const mockComputeHash = vi.fn()
vi.mock('../src/core/sync/file-hash.js', () => ({
  computeHash: mockComputeHash,
}))

const mockSweepOrphans = vi.fn()
vi.mock('../src/core/sync/sweeper.js', () => ({
  sweepOrphans: mockSweepOrphans,
}))

const mockFg = vi.fn()
vi.mock('fast-glob', () => ({
  default: mockFg,
}))

const mockReadFile = vi.fn()
vi.mock('fs/promises', () => ({
  readFile: mockReadFile,
}))

// ---- Helper data ----

const mockFiles = ['/project/src/foo.ts', '/project/src/bar.ts']
const mockConfig = {
  version: '1' as const,
  neo4j: { uri: 'bolt://localhost:7687', user: 'neo4j', database: 'neo4j' },
  exclude: ['node_modules/**'],
}

function makeGraphData(prefix: string) {
  return {
    nodes: [{ id: `${prefix}::myFunc`, label: 'Function' as const, qualifiedName: 'myFunc' }],
    edges: [],
  }
}

describe('syncProject', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    // Default: fast-glob returns 2 files
    mockFg.mockResolvedValue(mockFiles)

    // Default: readFile returns content
    mockReadFile.mockResolvedValue('file content')

    // Default: computeHash returns unique hash per call index
    mockComputeHash.mockImplementation((content: string) => 'hash-of-' + content.slice(0, 8))

    // Default: Neo4j returns null contentHash (new files)
    mockExecuteQuery.mockResolvedValue({ records: [{ get: () => null }] })

    // Default: parseFile returns graph data
    mockParseFile.mockResolvedValue(makeGraphData('src/foo.ts'))

    // Default: writeGraph resolves
    mockWriteGraph.mockResolvedValue(undefined)

    // Default: sweepOrphans returns 0 deleted
    mockSweepOrphans.mockResolvedValue(0)
  })

  it('scans all discovered files and returns correct scanned count', async () => {
    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    // Both files were discovered
    expect(result.scanned).toBe(2)
  })

  it('full sync — parses all files and calls writeGraph for each (first run)', async () => {
    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    // Both files parsed (no stored hash → new files)
    expect(mockParseFile).toHaveBeenCalledTimes(2)
    expect(mockWriteGraph).toHaveBeenCalledTimes(2)
    expect(result.parsed).toBe(2)
    expect(result.skipped).toBe(0)
  })

  it('incremental sync — skips unchanged files (storedHash === newHash)', async () => {
    // Simulate stored hash == computed hash for file 1
    mockComputeHash.mockReturnValue('SAME-HASH')
    mockExecuteQuery.mockResolvedValue({ records: [{ get: () => 'SAME-HASH' }] })

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    // parseFile NOT called for unchanged files
    expect(mockParseFile).not.toHaveBeenCalled()
    expect(result.skipped).toBe(2)
    expect(result.parsed).toBe(0)
  })

  it('re-parses changed files when hash differs', async () => {
    // File 1: stored hash matches → skip
    // File 2: stored hash differs → re-parse
    mockComputeHash.mockReturnValue('NEW-HASH')
    // First file: stored hash matches; second file: differs
    mockExecuteQuery
      .mockResolvedValueOnce({ records: [{ get: () => 'NEW-HASH' }] }) // file 1 stored = same
      .mockResolvedValueOnce({ records: [{ get: () => null }] })        // stamp syncRunId on file 1 nodes
      .mockResolvedValueOnce({ records: [{ get: () => null }] })        // stamp syncRunId on file 1 file node
      .mockResolvedValueOnce({ records: [{ get: () => 'OLD-HASH' }] }) // file 2 stored = different
      .mockResolvedValueOnce({ records: [{ get: () => null }] })        // delete old nodes for file 2

    mockParseFile.mockResolvedValueOnce(makeGraphData('src/bar.ts'))

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    expect(result.skipped).toBe(1)
    expect(result.parsed).toBe(1)
    expect(mockParseFile).toHaveBeenCalledTimes(1)
  })

  it('calls sweepOrphans after all files are processed', async () => {
    mockSweepOrphans.mockResolvedValue(3)

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    expect(mockSweepOrphans).toHaveBeenCalledTimes(1)
    expect(result.deleted).toBe(3)
  })

  it('increments errors when parseFile returns null and does not crash', async () => {
    mockParseFile.mockResolvedValue(null) // AI parse fails

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    expect(result.errors).toBe(2) // both files fail to parse
    expect(result.parsed).toBe(0)
    // Should NOT throw
  })

  it('SyncResult totals are consistent: scanned = parsed + skipped + errors', async () => {
    // 1 file parses OK, 1 file returns null
    mockParseFile
      .mockResolvedValueOnce(makeGraphData('src/foo.ts'))
      .mockResolvedValueOnce(null)

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    expect(result.scanned).toBe(result.parsed + result.skipped + result.errors)
  })

  it('increments errors when readFile throws and does not crash', async () => {
    mockReadFile.mockRejectedValue(new Error('permission denied'))

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    const result = await syncProject(mockConfig)

    expect(result.errors).toBe(2)
    expect(result.scanned).toBe(2)
  })

  it('calls onProgress callback for each file', async () => {
    const progressCalls: string[] = []

    const { syncProject } = await import('../src/core/sync/pipeline.js')
    await syncProject(mockConfig, (file) => progressCalls.push(file))

    expect(progressCalls).toHaveLength(2)
  })
})
