import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// We import printImpactTree after the module is available
// Use dynamic import to allow mocking

describe('printImpactTree', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleSpy.mockRestore()
  })

  it('prints "No node found" message when startNodeFound is false', async () => {
    const { printImpactTree } = await import('../src/cli/commands/impact.js')

    printImpactTree({ symbol: 'nonexistent', startNodeFound: false, affected: [] })

    const output = consoleSpy.mock.calls.flat().join('\n')
    expect(output).toContain('No node found matching: nonexistent')
  })

  it('prints "No downstream impact" message when affected is empty but node was found', async () => {
    const { printImpactTree } = await import('../src/cli/commands/impact.js')

    printImpactTree({ symbol: 'users.email', startNodeFound: true, affected: [] })

    const output = consoleSpy.mock.calls.flat().join('\n')
    expect(output).toContain('No downstream impact found for: users.email')
  })

  it('groups nodes by label in the output', async () => {
    const { printImpactTree } = await import('../src/cli/commands/impact.js')

    printImpactTree({
      symbol: 'users.email',
      startNodeFound: true,
      affected: [
        { id: 'src/api.ts::getUserEndpoint', qualifiedName: 'getUserEndpoint', label: 'Endpoint', depth: 1 },
        { id: 'tests/api.test.ts::testGetUser', qualifiedName: 'testGetUser', label: 'Test', depth: 2 },
        { id: 'src/api.ts::listUsersEndpoint', qualifiedName: 'listUsersEndpoint', label: 'Endpoint', depth: 1 },
      ],
    })

    const output = consoleSpy.mock.calls.flat().join('\n')
    // Labels should appear as group headers
    expect(output).toContain('Endpoint')
    expect(output).toContain('Test')
    // Qualified names should appear under their groups
    expect(output).toContain('getUserEndpoint')
    expect(output).toContain('testGetUser')
    expect(output).toContain('listUsersEndpoint')
  })

  it('prints total affected count at the bottom', async () => {
    const { printImpactTree } = await import('../src/cli/commands/impact.js')

    printImpactTree({
      symbol: 'users.email',
      startNodeFound: true,
      affected: [
        { id: 'src/api.ts::getUserEndpoint', qualifiedName: 'getUserEndpoint', label: 'Endpoint', depth: 1 },
        { id: 'tests/api.test.ts::testGetUser', qualifiedName: 'testGetUser', label: 'Test', depth: 2 },
      ],
    })

    const output = consoleSpy.mock.calls.flat().join('\n')
    // Should mention the total count (2 affected nodes)
    expect(output).toContain('2')
  })
})
