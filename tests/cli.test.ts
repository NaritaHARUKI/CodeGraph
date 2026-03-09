import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'fs'
import { execSync } from 'child_process'

describe('CLI Build Output', () => {
  it('produces dist/index.js after build', () => {
    expect(existsSync('/Users/narita_haruki/CodeGraph/dist/index.js')).toBe(true)
  })

  it('dist/index.js has shebang at top', () => {
    const content = readFileSync('/Users/narita_haruki/CodeGraph/dist/index.js', 'utf-8')
    expect(content.startsWith('#!/usr/bin/env node')).toBe(true)
  })

  it('codegraph --version outputs 0.1.0', () => {
    const result = execSync('node /Users/narita_haruki/CodeGraph/dist/index.js --version', {
      encoding: 'utf-8',
    }).trim()
    expect(result).toContain('0.1.0')
  })

  it('codegraph --help shows program info', () => {
    const result = execSync('node /Users/narita_haruki/CodeGraph/dist/index.js --help', {
      encoding: 'utf-8',
    })
    expect(result).toContain('codegraph')
  })
})
