import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Command } from 'commander'

/**
 * Tests verifying --json output for impact, sync, and status commands.
 * Verifies JSON branch emits valid JSON with no ANSI escape codes or spinner text.
 */

// Mock dependencies before importing commands
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn(),
  closeDriver: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../src/core/config.js', () => ({
  readConfig: vi.fn(),
}))

vi.mock('../src/core/impact/query.js', () => ({
  getImpact: vi.fn(),
}))

vi.mock('../src/core/sync/pipeline.js', () => ({
  syncProject: vi.fn(),
}))

vi.mock('ora', () => ({
  default: vi.fn(() => ({
    start: vi.fn().mockReturnThis(),
    succeed: vi.fn().mockReturnThis(),
    fail: vi.fn().mockReturnThis(),
    text: '',
  })),
}))

import { makeImpactCommand } from '../src/cli/commands/impact.js'
import { makeSyncCommand } from '../src/cli/commands/sync.js'
import { makeStatusCommand } from '../src/cli/commands/status.js'
import { getDriver, closeDriver } from '../src/neo4j/client.js'
import { readConfig } from '../src/core/config.js'
import { getImpact } from '../src/core/impact/query.js'
import { syncProject } from '../src/core/sync/pipeline.js'

const mockGetDriver = vi.mocked(getDriver)
const mockCloseDriver = vi.mocked(closeDriver)
const mockReadConfig = vi.mocked(readConfig)
const mockGetImpact = vi.mocked(getImpact)
const mockSyncProject = vi.mocked(syncProject)

const ANSI_REGEX = /\x1b\[/

const mockConfig = {
  version: '1' as const,
  neo4j: { uri: 'bolt://localhost:7687', user: 'neo4j', database: 'neo4j' },
  exclude: [],
}

/**
 * Create a parent program with the global --json option and add the subcommand.
 * Returns a function that parses args as if from the subcommand with global flags.
 */
function makeTestProgram(subCommand: Command): Command {
  const program = new Command()
  program
    .name('codegraph')
    .option('--json', 'machine-readable JSON output (for CI pipelines)')
    .allowUnknownOption(true)
  program.addCommand(subCommand)
  return program
}

describe('--json output', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>
  let processExitSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.clearAllMocks()
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    processExitSpy = vi.spyOn(process, 'exit').mockImplementation((_code?: number) => {
      throw new Error(`process.exit(${_code})`)
    })
  })

  afterEach(() => {
    consoleLogSpy.mockRestore()
    consoleErrorSpy.mockRestore()
    processExitSpy.mockRestore()
  })

  describe('impact command --json', () => {
    it('outputs valid JSON matching ImpactResult shape with no ANSI escape codes', async () => {
      mockReadConfig.mockResolvedValue(mockConfig)
      mockGetImpact.mockResolvedValue({
        symbol: 'myFunc',
        startNodeFound: true,
        affected: [
          { id: 'src/api.ts::endpoint', qualifiedName: 'endpoint', label: 'Endpoint', depth: 1 },
        ],
      })

      const program = makeTestProgram(makeImpactCommand())
      await program.parseAsync(['impact', 'myFunc', '--json'], { from: 'user' })

      expect(consoleLogSpy).toHaveBeenCalledOnce()
      const output = consoleLogSpy.mock.calls[0][0] as string
      expect(() => JSON.parse(output)).not.toThrow()

      const parsed = JSON.parse(output)
      expect(parsed).toHaveProperty('symbol', 'myFunc')
      expect(parsed).toHaveProperty('startNodeFound', true)
      expect(parsed).toHaveProperty('affected')
      expect(Array.isArray(parsed.affected)).toBe(true)

      // No ANSI escape codes
      expect(ANSI_REGEX.test(output)).toBe(false)
    })
  })

  describe('sync command --json', () => {
    it('outputs valid JSON matching SyncResult shape with no ora spinner text in stdout', async () => {
      mockReadConfig.mockResolvedValue(mockConfig)
      mockSyncProject.mockResolvedValue({
        scanned: 10,
        parsed: 8,
        skipped: 2,
        deleted: 0,
        errors: 0,
      })

      const program = makeTestProgram(makeSyncCommand())
      await program.parseAsync(['sync', '--json'], { from: 'user' })

      // Only one console.log call (the JSON output, no spinner text)
      const jsonCalls = consoleLogSpy.mock.calls.filter((call) => {
        try {
          JSON.parse(call[0] as string)
          return true
        } catch {
          return false
        }
      })
      expect(jsonCalls).toHaveLength(1)
      const output = jsonCalls[0][0] as string
      const parsed = JSON.parse(output)
      expect(parsed).toHaveProperty('scanned', 10)
      expect(parsed).toHaveProperty('parsed', 8)
      expect(parsed).toHaveProperty('skipped', 2)
      expect(parsed).toHaveProperty('deleted', 0)
      expect(parsed).toHaveProperty('errors', 0)

      // No ANSI escape codes in JSON output
      expect(ANSI_REGEX.test(output)).toBe(false)
    })
  })

  describe('status command --json', () => {
    it('outputs valid JSON with neo4j status and node count', async () => {
      mockReadConfig.mockResolvedValue(mockConfig)

      const mockDriver = {
        verifyConnectivity: vi.fn().mockResolvedValue(undefined),
        executeQuery: vi.fn().mockResolvedValue({
          records: [{ get: (_key: string) => BigInt(42) }],
        }),
      }
      mockGetDriver.mockResolvedValue(mockDriver as never)
      mockCloseDriver.mockResolvedValue(undefined)

      const program = makeTestProgram(makeStatusCommand())
      await program.parseAsync(['status', '--json'], { from: 'user' })

      expect(consoleLogSpy).toHaveBeenCalledOnce()
      const output = consoleLogSpy.mock.calls[0][0] as string
      expect(() => JSON.parse(output)).not.toThrow()

      const parsed = JSON.parse(output)
      expect(parsed).toHaveProperty('status', 'connected')
      expect(parsed).toHaveProperty('uri', 'bolt://localhost:7687')
      expect(parsed).toHaveProperty('nodes', 42)

      // No ANSI escape codes
      expect(ANSI_REGEX.test(output)).toBe(false)
    })

    it('outputs disconnected JSON when Neo4j is unreachable', async () => {
      mockReadConfig.mockResolvedValue(mockConfig)

      const mockDriver = {
        verifyConnectivity: vi.fn().mockRejectedValue(new Error('Connection refused')),
        executeQuery: vi.fn(),
      }
      mockGetDriver.mockResolvedValue(mockDriver as never)
      mockCloseDriver.mockResolvedValue(undefined)

      const program = makeTestProgram(makeStatusCommand())
      await program.parseAsync(['status', '--json'], { from: 'user' })

      expect(consoleLogSpy).toHaveBeenCalledOnce()
      const output = consoleLogSpy.mock.calls[0][0] as string
      const parsed = JSON.parse(output)
      expect(parsed).toHaveProperty('status', 'disconnected')
      expect(parsed).toHaveProperty('uri', 'bolt://localhost:7687')
      expect(parsed).toHaveProperty('error')
    })
  })

  describe('impact command without --json', () => {
    it('outputs chalk-formatted text and not raw JSON (existing behavior preserved)', async () => {
      mockReadConfig.mockResolvedValue(mockConfig)
      mockGetImpact.mockResolvedValue({
        symbol: 'myFunc',
        startNodeFound: true,
        affected: [
          { id: 'src/api.ts::endpoint', qualifiedName: 'endpoint', label: 'Endpoint', depth: 1 },
        ],
      })

      const program = makeTestProgram(makeImpactCommand())
      await program.parseAsync(['impact', 'myFunc'], { from: 'user' })

      // There should be multiple console.log calls (the chalk tree)
      expect(consoleLogSpy.mock.calls.length).toBeGreaterThan(1)

      // The first call should NOT be valid parseable JSON on its own (it's a chalk header)
      const firstCall = consoleLogSpy.mock.calls[0][0] as string
      expect(() => JSON.parse(firstCall)).toThrow()
    })
  })
})
