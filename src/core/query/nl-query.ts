import { execa } from 'execa'
import { getDriver } from '../../neo4j/client.js'
import { NODE_LABELS, EDGE_TYPES } from '../parser/schema.js'

export interface NLQueryResult {
  question: string
  cypher: string
  records: Array<Record<string, unknown>>
  error?: string
}

const UNSAFE_PATTERN = /\b(MERGE|CREATE|SET|DELETE|REMOVE|DETACH)\b/i

/**
 * Build the natural-language-to-Cypher prompt sent to Claude CLI.
 * Includes graph schema (node labels, edge types) as context so Claude
 * can generate syntactically correct Cypher for this codebase's graph.
 */
export function buildNLQueryPrompt(question: string): string {
  return `You are a Neo4j Cypher query expert for a code dependency graph.

Graph schema:
- Node labels: ${NODE_LABELS.join(', ')}
- Edge types: ${EDGE_TYPES.join(', ')}

Rules:
- Output ONLY the Cypher query. No markdown, no backticks, no explanation.
- Use only READ operations. Never use MERGE, CREATE, SET, DELETE, REMOVE, or DETACH.
- Always add LIMIT 50 to prevent overwhelming output.
- Node IDs use the format "filePath::symbolName" (e.g., "src/api/users.ts::getUser").

Question: ${question}

Cypher query:`
}

/**
 * Execute a natural language query against the code graph.
 *
 * Flow:
 * 1. Check graph is not empty
 * 2. Send question to Claude CLI via subprocess → receive Cypher text
 * 3. Apply mutation guard (reject unsafe Cypher)
 * 4. Execute safe Cypher against Neo4j
 * 5. Return mapped records
 */
export async function nlQuery(question: string): Promise<NLQueryResult> {
  const driver = await getDriver()

  // Check if graph is empty
  try {
    const countResult = await driver.executeQuery('MATCH (n) RETURN count(n) AS total')
    const total = countResult.records[0]?.get('total')
    const count = typeof total === 'object' && total !== null ? Number(total) : Number(total ?? 0)
    if (count === 0) {
      return {
        question,
        cypher: '',
        records: [],
        error: 'Graph is empty. Run codegraph sync first.',
      }
    }
  } catch (err) {
    // If count check fails, proceed anyway (maybe Neo4j just doesn't have data yet)
  }

  // Call Claude CLI to generate Cypher
  let cypher: string
  try {
    const result = await execa(
      'claude',
      [
        '-p',
        buildNLQueryPrompt(question),
        '--model',
        'haiku',
        '--no-session-persistence',
        '--max-turns',
        '1',
      ],
      { stdio: ['inherit', 'pipe', 'pipe'] }
    )
    cypher = result.stdout.trim()
  } catch (err) {
    return {
      question,
      cypher: '',
      records: [],
      error: `Claude CLI failed: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  // Mutation guard: reject Cypher that contains write operations
  if (UNSAFE_PATTERN.test(cypher)) {
    return {
      question,
      cypher,
      records: [],
      error: 'Generated Cypher contains mutations -- rejected for safety',
    }
  }

  // Execute Cypher against Neo4j
  try {
    const queryResult = await driver.executeQuery(cypher)
    const records = queryResult.records.map((record) => {
      const obj: Record<string, unknown> = {}
      for (const key of record.keys) {
        const value = record.get(key)
        // Convert Neo4j Integer values to plain JS numbers
        if (value !== null && typeof value === 'object' && 'low' in value && 'high' in value) {
          obj[key] = Number(value)
        } else {
          obj[key] = value
        }
      }
      return obj
    })

    return { question, cypher, records }
  } catch (err) {
    return {
      question,
      cypher,
      records: [],
      error: `Cypher execution failed: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}
