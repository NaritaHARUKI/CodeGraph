import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * Tests for ai-parser: Claude CLI subprocess invocation and Zod validation.
 *
 * Unit tests mock execa — no Claude CLI required.
 * Integration tests (marked) require a working Claude CLI installation.
 */

// Mock execa before importing ai-parser
vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { parseFile, buildPrompt } from '../src/core/parser/ai-parser.js'
import { execa } from 'execa'

const mockExeca = vi.mocked(execa)

/** Valid graph extraction output matching the schema */
const VALID_GRAPH = {
  nodes: [
    { id: 'src/foo.ts::getUser', label: 'Function', qualifiedName: 'getUser' },
  ],
  edges: [
    { fromId: 'src/foo.ts::getUser', toId: 'src/bar.ts::db', type: 'CALLS' },
  ],
}

describe('buildPrompt', () => {
  it('includes the file path and content in the prompt', () => {
    const prompt = buildPrompt('src/foo.ts', 'const x = 1')
    expect(prompt).toContain('src/foo.ts')
    expect(prompt).toContain('const x = 1')
  })

  it('includes node ID format instruction', () => {
    const prompt = buildPrompt('src/foo.ts', '')
    expect(prompt).toContain('filePath::symbolName')
  })
})

describe('parseFile (unit — mocked execa)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('returns GraphData when Claude CLI returns valid JSON matching schema', async () => {
    mockExeca.mockResolvedValue({
      stdout: JSON.stringify(VALID_GRAPH),
      stderr: '',
    } as never)

    const result = await parseFile('src/foo.ts', 'const x = 1')

    expect(result).not.toBeNull()
    expect(result!.nodes).toHaveLength(1)
    expect(result!.nodes[0].id).toBe('src/foo.ts::getUser')
    expect(result!.edges).toHaveLength(1)
    expect(result!.edges[0].type).toBe('CALLS')
  })

  it('returns null and warns when Claude CLI returns invalid JSON', async () => {
    mockExeca.mockResolvedValue({
      stdout: 'not-valid-json',
      stderr: '',
    } as never)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await parseFile('src/foo.ts', 'const x = 1')

    expect(result).toBeNull()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('src/foo.ts'))
    warnSpy.mockRestore()
  })

  it('returns null and warns when Zod validation fails due to extra properties', async () => {
    // strictObject should reject extra fields
    const extraProps = {
      nodes: [
        { id: 'src/foo.ts::getUser', label: 'Function', qualifiedName: 'getUser', extra: 'field' },
      ],
      edges: [],
    }

    mockExeca.mockResolvedValue({
      stdout: JSON.stringify(extraProps),
      stderr: '',
    } as never)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await parseFile('src/foo.ts', 'const x = 1')

    expect(result).toBeNull()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Zod validation failed'))
    warnSpy.mockRestore()
  })

  it('returns null and warns when execa throws (Claude CLI process error)', async () => {
    mockExeca.mockRejectedValue(new Error('claude: command not found'))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await parseFile('src/foo.ts', 'const x = 1')

    expect(result).toBeNull()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Claude CLI failed'))
    warnSpy.mockRestore()
  })

  it('calls execa with correct flags: --model haiku, --output-format json, --json-schema', async () => {
    mockExeca.mockResolvedValue({
      stdout: JSON.stringify(VALID_GRAPH),
      stderr: '',
    } as never)

    await parseFile('src/foo.ts', 'const x = 1')

    expect(mockExeca).toHaveBeenCalledOnce()
    const [command, args] = mockExeca.mock.calls[0] as [string, string[]]
    expect(command).toBe('claude')
    expect(args).toContain('--model')
    expect(args[args.indexOf('--model') + 1]).toBe('haiku')
    expect(args).toContain('--output-format')
    expect(args[args.indexOf('--output-format') + 1]).toBe('json')
    expect(args).toContain('--json-schema')
  })

  it('uses stdio configuration [inherit, pipe, pipe] to prevent Claude CLI hang', async () => {
    mockExeca.mockResolvedValue({
      stdout: JSON.stringify(VALID_GRAPH),
      stderr: '',
    } as never)

    await parseFile('src/foo.ts', 'const x = 1')

    expect(mockExeca).toHaveBeenCalledOnce()
    const [, , options] = mockExeca.mock.calls[0] as [string, string[], { stdio: unknown[] }]
    expect(options?.stdio).toEqual(['inherit', 'pipe', 'pipe'])
  })

  it('returns null and warns when output has an invalid node label', async () => {
    const invalidLabel = {
      nodes: [
        { id: 'src/foo.ts::getUser', label: 'INVALID_LABEL', qualifiedName: 'getUser' },
      ],
      edges: [],
    }

    mockExeca.mockResolvedValue({
      stdout: JSON.stringify(invalidLabel),
      stderr: '',
    } as never)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await parseFile('src/foo.ts', 'const x = 1')

    expect(result).toBeNull()
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Zod validation failed'))
    warnSpy.mockRestore()
  })
})

// Integration test: requires Claude CLI to be installed
// Mark test IDs with 'integration' to allow selective execution
describe.skip('parseFile (integration — requires Claude CLI)', () => {
  it('extracts nodes and edges from a real TypeScript file', async () => {
    const sampleFile = `
// Sample TypeScript file for integration test
import { readFile } from 'fs/promises'

export async function readConfig(dir: string): Promise<string> {
  const content = await readFile(dir, 'utf-8')
  return content
}

export function parseJSON(content: string): unknown {
  return JSON.parse(content)
}
`

    const result = await parseFile('src/sample.ts', sampleFile)

    // Should not fail — returns GraphData or null (null is acceptable if AI is uncertain)
    if (result !== null) {
      expect(result.nodes).toBeInstanceOf(Array)
      expect(result.edges).toBeInstanceOf(Array)
      // All nodes should have correct format
      for (const node of result.nodes) {
        expect(node.id).toMatch(/^.+::.+$/)
      }
    }
  }, 60_000)

  it('determinism: same input produces identical output twice', async () => {
    const sampleFile = `
export function add(a: number, b: number): number {
  return a + b
}

export function multiply(a: number, b: number): number {
  return a * b
}
`
    const filePath = 'src/math.ts'

    const result1 = await parseFile(filePath, sampleFile)
    const result2 = await parseFile(filePath, sampleFile)

    // Both results should be deeply equal (same nodes, same edges, same IDs)
    // If both are null that's also deterministic
    expect(result1).toEqual(result2)
  }, 120_000)
})
