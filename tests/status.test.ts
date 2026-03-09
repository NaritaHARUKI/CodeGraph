import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * Unit tests for `codegraph status` command.
 * All Neo4j and config interactions are mocked — no live Neo4j required.
 */

// Mock modules before importing the command
vi.mock('../src/neo4j/client.js', () => ({
  getDriver: vi.fn(),
  closeDriver: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../src/core/config.js', () => ({
  readConfig: vi.fn(),
}))

import { makeStatusCommand } from '../src/cli/commands/status.js'
import { getDriver, closeDriver } from '../src/neo4j/client.js'
import { readConfig } from '../src/core/config.js'

const mockGetDriver = vi.mocked(getDriver)
const mockCloseDriver = vi.mocked(closeDriver)
const mockReadConfig = vi.mocked(readConfig)

describe('codegraph status', () => {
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

  it('shows Connected and node count when Neo4j is reachable', async () => {
    // Arrange
    mockReadConfig.mockResolvedValue({
      version: '1',
      neo4j: { uri: 'bolt://localhost:7687', user: 'neo4j', database: 'neo4j' },
      exclude: [],
    })

    const mockDriver = {
      verifyConnectivity: vi.fn().mockResolvedValue(undefined),
      executeQuery: vi.fn().mockResolvedValue({
        records: [{ get: (_key: string) => BigInt(42) }],
      }),
    }
    mockGetDriver.mockResolvedValue(mockDriver as never)
    mockCloseDriver.mockResolvedValue(undefined)

    // Act
    const cmd = makeStatusCommand()
    await cmd.parseAsync([], { from: 'user' })

    // Assert
    const allOutput = consoleLogSpy.mock.calls.flat().join('\n')
    expect(allOutput).toContain('Connected')
    expect(allOutput).toContain('42')
    expect(allOutput).toContain('Not synced yet')
    expect(allOutput).toContain('bolt://localhost:7687')
  })

  it('shows Disconnected when Neo4j is not reachable', async () => {
    // Arrange
    mockReadConfig.mockResolvedValue({
      version: '1',
      neo4j: { uri: 'bolt://localhost:7687', user: 'neo4j', database: 'neo4j' },
      exclude: [],
    })

    const mockDriver = {
      verifyConnectivity: vi.fn().mockRejectedValue(new Error('Connection refused')),
      executeQuery: vi.fn(),
    }
    mockGetDriver.mockResolvedValue(mockDriver as never)
    mockCloseDriver.mockResolvedValue(undefined)

    // Act
    const cmd = makeStatusCommand()
    await cmd.parseAsync([], { from: 'user' })

    // Assert
    const allOutput = consoleLogSpy.mock.calls.flat().join('\n')
    expect(allOutput).toContain('Disconnected')
    // closeDriver should still be called
    expect(mockCloseDriver).toHaveBeenCalled()
  })

  it('shows not-initialized message and exits 1 when config is missing', async () => {
    // Arrange
    mockReadConfig.mockRejectedValue(
      new Error('Config file not found: .codegraph.json. Run "codegraph init" to create a .codegraph.json file.')
    )

    // Act & Assert
    const cmd = makeStatusCommand()
    await expect(cmd.parseAsync([], { from: 'user' })).rejects.toThrow('process.exit(1)')
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('not initialized')
    )
  })

  it('always calls closeDriver after verifying connectivity', async () => {
    // Arrange
    mockReadConfig.mockResolvedValue({
      version: '1',
      neo4j: { uri: 'bolt://localhost:7687', user: 'neo4j', database: 'neo4j' },
      exclude: [],
    })

    const mockDriver = {
      verifyConnectivity: vi.fn().mockResolvedValue(undefined),
      executeQuery: vi.fn().mockResolvedValue({
        records: [{ get: (_key: string) => BigInt(0) }],
      }),
    }
    mockGetDriver.mockResolvedValue(mockDriver as never)
    mockCloseDriver.mockResolvedValue(undefined)

    // Act
    const cmd = makeStatusCommand()
    await cmd.parseAsync([], { from: 'user' })

    // Assert
    expect(mockCloseDriver).toHaveBeenCalledOnce()
  })
})
