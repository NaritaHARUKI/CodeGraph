import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { writeConfig, readConfig } from '../src/core/config.js'
import { DEFAULT_CONFIG } from '../src/types/config.js'

let tempDirs: string[] = []

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'codegraph-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs) {
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  tempDirs = []
})

describe('writeConfig', () => {
  it('creates .codegraph.json in the specified directory', async () => {
    const dir = createTempDir()
    await writeConfig(dir)
    expect(existsSync(join(dir, '.codegraph.json'))).toBe(true)
  })

  it('writes correct default values', async () => {
    const dir = createTempDir()
    await writeConfig(dir)
    const content = JSON.parse(readFileSync(join(dir, '.codegraph.json'), 'utf-8'))
    expect(content.version).toBe('1')
    expect(content.neo4j.uri).toBe('bolt://localhost:7687')
    expect(content.neo4j.user).toBe('neo4j')
    expect(content.neo4j.database).toBe('neo4j')
  })
})

describe('readConfig', () => {
  it('reads back the config written by writeConfig', async () => {
    const dir = createTempDir()
    await writeConfig(dir)
    const config = await readConfig(dir)
    expect(config).toEqual(DEFAULT_CONFIG)
  })

  it('throws a meaningful error if config file does not exist', async () => {
    const dir = createTempDir()
    await expect(readConfig(dir)).rejects.toThrow(/codegraph\.json/)
  })
})

describe('DEFAULT_CONFIG security', () => {
  it('contains no password field', () => {
    const configStr = JSON.stringify(DEFAULT_CONFIG)
    expect(configStr).not.toContain('password')
  })

  it('contains no secret fields', () => {
    const configStr = JSON.stringify(DEFAULT_CONFIG)
    expect(configStr).not.toContain('secret')
    expect(configStr).not.toContain('apiKey')
    expect(configStr).not.toContain('token')
  })

  it('has version "1"', () => {
    expect(DEFAULT_CONFIG.version).toBe('1')
  })
})

describe('DEFAULT_CONFIG exclude list', () => {
  it('contains .git/** pattern', () => {
    expect(DEFAULT_CONFIG.exclude).toContain('.git/**')
  })

  it('contains node_modules/** pattern', () => {
    expect(DEFAULT_CONFIG.exclude).toContain('node_modules/**')
  })

  it('contains dist/** pattern', () => {
    expect(DEFAULT_CONFIG.exclude).toContain('dist/**')
  })

  it('contains sensitive file patterns', () => {
    expect(DEFAULT_CONFIG.exclude).toContain('**/*.env')
    expect(DEFAULT_CONFIG.exclude).toContain('**/*.pem')
    expect(DEFAULT_CONFIG.exclude).toContain('**/*.key')
  })
})
