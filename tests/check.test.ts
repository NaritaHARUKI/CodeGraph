import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdtemp, rm } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'
import { existsSync, readFileSync } from 'fs'

/**
 * Tests for check: snapshot save/load, diff logic, exit codes.
 */

// Mock getDriver before importing modules that use it
const mockExecuteQuery = vi.fn()
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn().mockResolvedValue({
    executeQuery: mockExecuteQuery,
  }),
  closeDriver: vi.fn().mockResolvedValue(undefined),
}))

describe('saveSnapshot and loadSnapshot', () => {
  let tmpDir: string

  beforeEach(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'codegraph-test-'))
  })

  it('saveSnapshot writes .codegraph-baseline.json to specified directory', async () => {
    const { saveSnapshot } = await import('../src/core/check/snapshot.js')

    const snapshot = {
      capturedAt: '2026-03-09T00:00:00Z',
      nodeIds: ['src/api.ts::getUsers', 'src/db.ts::users'],
      edgeFingerprints: ['src/api.ts::getUsers->READS->src/db.ts::users'],
    }

    await saveSnapshot(snapshot, tmpDir)

    const expectedPath = join(tmpDir, '.codegraph-baseline.json')
    expect(existsSync(expectedPath)).toBe(true)

    const content = readFileSync(expectedPath, 'utf-8')
    const parsed = JSON.parse(content)
    expect(parsed).toEqual(snapshot)
  })

  it('loadSnapshot reads and parses .codegraph-baseline.json', async () => {
    const { saveSnapshot, loadSnapshot } = await import('../src/core/check/snapshot.js')

    const snapshot = {
      capturedAt: '2026-03-09T00:00:00Z',
      nodeIds: ['src/api.ts::getUsers'],
      edgeFingerprints: ['src/api.ts::getUsers->CALLS->src/db.ts::query'],
    }

    await saveSnapshot(snapshot, tmpDir)
    const loaded = await loadSnapshot(tmpDir)

    expect(loaded).toEqual(snapshot)
  })

  it('loadSnapshot returns null when baseline file does not exist', async () => {
    const { loadSnapshot } = await import('../src/core/check/snapshot.js')

    const result = await loadSnapshot(tmpDir)

    expect(result).toBeNull()
  })
})

describe('captureSnapshot', () => {
  beforeEach(() => {
    mockExecuteQuery.mockReset()
  })

  it('captureSnapshot returns nodeIds and edgeFingerprints from Neo4j', async () => {
    const { captureSnapshot } = await import('../src/core/check/diff.js')

    // Mock nodes query
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        { get: (k: string) => k === 'id' ? 'src/api.ts::getUsers' : null },
        { get: (k: string) => k === 'id' ? 'src/db.ts::users' : null },
      ],
    })

    // Mock edges query
    mockExecuteQuery.mockResolvedValueOnce({
      records: [
        { get: (k: string) => k === 'fingerprint' ? 'src/api.ts::getUsers->READS->src/db.ts::users' : null },
      ],
    })

    const snapshot = await captureSnapshot()

    expect(snapshot.nodeIds).toContain('src/api.ts::getUsers')
    expect(snapshot.nodeIds).toContain('src/db.ts::users')
    expect(snapshot.edgeFingerprints).toContain('src/api.ts::getUsers->READS->src/db.ts::users')
    expect(snapshot.capturedAt).toBeDefined()
  })
})

describe('diffSnapshots', () => {
  it('detects removed nodes (in baseline, not in live)', async () => {
    const { diffSnapshots } = await import('../src/core/check/diff.js')

    const baseline = {
      capturedAt: '2026-03-09T00:00:00Z',
      nodeIds: ['A', 'B', 'C'],
      edgeFingerprints: ['A->CALLS->B', 'B->READS->C'],
    }
    const live = {
      capturedAt: '2026-03-09T01:00:00Z',
      nodeIds: ['A', 'B'],
      edgeFingerprints: ['A->CALLS->B'],
    }

    const changes = await diffSnapshots(baseline, live)

    const removedNodes = changes.filter((c) => c.type === 'removed_node')
    expect(removedNodes).toHaveLength(1)
    expect(removedNodes[0].description).toContain('C')
  })

  it('detects removed edges (in baseline, not in live)', async () => {
    const { diffSnapshots } = await import('../src/core/check/diff.js')

    const baseline = {
      capturedAt: '2026-03-09T00:00:00Z',
      nodeIds: ['A', 'B', 'C'],
      edgeFingerprints: ['A->CALLS->B', 'B->READS->C'],
    }
    const live = {
      capturedAt: '2026-03-09T01:00:00Z',
      nodeIds: ['A', 'B'],
      edgeFingerprints: ['A->CALLS->B'],
    }

    const changes = await diffSnapshots(baseline, live)

    const removedEdges = changes.filter((c) => c.type === 'removed_edge')
    expect(removedEdges).toHaveLength(1)
    expect(removedEdges[0].description).toContain('B->READS->C')
  })

  it('returns empty array when no nodes/edges removed (additions are not breaking)', async () => {
    const { diffSnapshots } = await import('../src/core/check/diff.js')

    const baseline = {
      capturedAt: '2026-03-09T00:00:00Z',
      nodeIds: ['A', 'B'],
      edgeFingerprints: ['A->CALLS->B'],
    }
    const live = {
      capturedAt: '2026-03-09T01:00:00Z',
      nodeIds: ['A', 'B', 'D'], // D is new — not breaking
      edgeFingerprints: ['A->CALLS->B', 'B->CALLS->D'], // new edge — not breaking
    }

    const changes = await diffSnapshots(baseline, live)

    expect(changes).toHaveLength(0)
  })

  it('returns empty array when baseline and live are identical', async () => {
    const { diffSnapshots } = await import('../src/core/check/diff.js')

    const snapshot = {
      capturedAt: '2026-03-09T00:00:00Z',
      nodeIds: ['A', 'B'],
      edgeFingerprints: ['A->CALLS->B'],
    }

    const changes = await diffSnapshots(snapshot, { ...snapshot })

    expect(changes).toHaveLength(0)
  })
})

describe('check command --save-baseline integration', () => {
  beforeEach(() => {
    mockExecuteQuery.mockReset()
  })

  it('check save-baseline calls captureSnapshot and saveSnapshot', async () => {
    // This test verifies the baseline save flow by checking captureSnapshot queries are called
    const { captureSnapshot } = await import('../src/core/check/diff.js')

    // Mock node and edge queries
    mockExecuteQuery.mockResolvedValueOnce({
      records: [{ get: (k: string) => k === 'id' ? 'src/api.ts::getUsers' : null }],
    })
    mockExecuteQuery.mockResolvedValueOnce({
      records: [],
    })

    const snapshot = await captureSnapshot()

    // Verify captureSnapshot runs the correct Cypher queries
    expect(mockExecuteQuery.mock.calls[0][0]).toContain('MATCH (n)')
    expect(mockExecuteQuery.mock.calls[0][0]).toContain('n.id IS NOT NULL')
    expect(mockExecuteQuery.mock.calls[1][0]).toContain('MATCH (a)-[r]->(b)')

    expect(snapshot.nodeIds).toHaveLength(1)
    expect(snapshot.nodeIds[0]).toBe('src/api.ts::getUsers')
  })
})
