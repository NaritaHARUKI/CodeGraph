// IMPORTANT: Do NOT use console.log() in this file. Stdout is the JSON-RPC channel. Use console.error() for logging.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { getImpact } from '../core/impact/query.js'
import type { ImpactResult } from '../core/impact/query.js'
import { nlQuery } from '../core/query/nl-query.js'
import type { NLQueryResult } from '../core/query/nl-query.js'
import { syncProject } from '../core/sync/pipeline.js'
import type { SyncResult } from '../core/sync/pipeline.js'
import { readConfig } from '../core/config.js'

/**
 * Format impact analysis results as plain text.
 */
export function formatImpactText(result: ImpactResult): string {
  if (!result.startNodeFound) {
    return `No node found matching: ${result.symbol}`
  }
  if (result.affected.length === 0) {
    return `No downstream impact found for: ${result.symbol}`
  }

  // Group affected nodes by label
  const byLabel = new Map<string, string[]>()
  for (const node of result.affected) {
    const existing = byLabel.get(node.label)
    if (existing) {
      existing.push(node.qualifiedName)
    } else {
      byLabel.set(node.label, [node.qualifiedName])
    }
  }

  const lines: string[] = [`Impact of: ${result.symbol}`, '']
  for (const [label, names] of byLabel.entries()) {
    lines.push(`${label} (${names.length}):`)
    for (const name of names) {
      lines.push(`  - ${name}`)
    }
    lines.push('')
  }
  lines.push(`Total affected: ${result.affected.length}`)

  return lines.join('\n')
}

/**
 * Format natural language query results as plain text.
 */
export function formatQueryText(result: NLQueryResult): string {
  if (result.error) {
    return `Error: ${result.error}`
  }

  const lines: string[] = [
    `Question: ${result.question}`,
    `Cypher: ${result.cypher}`,
    '',
  ]

  if (result.records.length === 0) {
    lines.push('Results: (none)')
  } else {
    lines.push(`Results (${result.records.length}):`)
    for (const record of result.records) {
      lines.push(`  ${JSON.stringify(record)}`)
    }
  }

  return lines.join('\n')
}

/**
 * Format sync operation results as plain text.
 */
export function formatSyncText(result: SyncResult): string {
  return [
    'Sync complete.',
    `Scanned: ${result.scanned}`,
    `Parsed:  ${result.parsed}`,
    `Skipped: ${result.skipped}`,
    `Deleted: ${result.deleted}`,
    `Errors:  ${result.errors}`,
  ].join('\n')
}

/**
 * Create and configure a CodeGraph MCP server with all three tools registered.
 * Exported as a factory so tests can inspect it without connecting a transport.
 */
export function createServer(): McpServer {
  const srv = new McpServer({
    name: 'codegraph',
    version: '0.1.0',
  })

  // Tool: get_impact_of_change
  srv.tool(
    'get_impact_of_change',
    'Find all code components affected by a change to a symbol (function, database column, schema field, endpoint, etc). Call this when you modify or are about to modify a code entity to understand the blast radius before making changes.',
    {
      symbol: z
        .string()
        .describe(
          'Symbol name or partial name to analyze impact for. Uses partial matching -- e.g. "email" matches "users.email::DBColumn"'
        ),
    },
    async ({ symbol }) => {
      try {
        const result = await getImpact(symbol)
        return { content: [{ type: 'text' as const, text: formatImpactText(result) }] }
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        }
      }
    }
  )

  // Tool: query_codebase
  srv.tool(
    'query_codebase',
    'Search the code dependency graph using a natural language question. Translates your question to a Cypher query and returns matching nodes, relationships, or patterns from the graph.',
    {
      question: z
        .string()
        .describe(
          'Natural language question about the codebase. E.g. "which endpoints use the users table?" or "what tests cover the auth module?"'
        ),
    },
    async ({ question }) => {
      try {
        const result = await nlQuery(question)
        return { content: [{ type: 'text' as const, text: formatQueryText(result) }] }
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        }
      }
    }
  )

  // Tool: sync_codebase
  srv.tool(
    'sync_codebase',
    'Sync the codebase into the dependency graph. Parses source files using AI, detects changes since last sync, and updates the Neo4j graph. Run this after making code changes so the graph reflects the current state.',
    {},
    async () => {
      try {
        const config = await readConfig()
        const result = await syncProject(config)
        return { content: [{ type: 'text' as const, text: formatSyncText(result) }] }
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        }
      }
    }
  )

  return srv
}

// Module-level server instance for production use
export const server = createServer()

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('CodeGraph MCP Server running on stdio')
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
