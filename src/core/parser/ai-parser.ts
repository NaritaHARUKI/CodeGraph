import { execa } from 'execa'
import { z } from 'zod'
import { GraphExtractionSchema } from './schema.js'
import type { GraphData } from '../../types/graph.js'

// Generate the JSON Schema for the --json-schema flag.
// Zod v4 provides z.toJSONSchema() natively.
const EXTRACTION_JSON_SCHEMA = JSON.stringify(z.toJSONSchema(GraphExtractionSchema))

/**
 * Build the extraction prompt sent to Claude CLI.
 * Rules are carefully chosen to produce deterministic, schema-compliant output.
 */
export function buildPrompt(filePath: string, content: string): string {
  return `Extract a code dependency graph from this source file.

File path: ${filePath}

Rules:
- Use the exact identifier as it appears in source code. Never rename or normalize.
- Node ID format: filePath::symbolName (e.g., src/api/users.ts::getUser)
- Only extract node types and edge types defined in the schema.
- Omit nodes or edges you are not confident about.
- For each node, set qualifiedName to the human-readable name of the symbol.

\`\`\`
${content}
\`\`\`
`
}

/**
 * Parse a source file by invoking Claude CLI as a subprocess.
 *
 * - Uses --output-format json and --json-schema to get structured output
 * - Validates output through Zod strict schema before returning
 * - Returns null and logs a warning on parse failure (skip and warn, no retry)
 * - Uses stdio: ['inherit', 'pipe', 'pipe'] to prevent Claude CLI hang
 */
export async function parseFile(
  filePath: string,
  fileContent: string
): Promise<GraphData | null> {
  const prompt = buildPrompt(filePath, fileContent)

  let stdout: string
  try {
    const result = await execa(
      'claude',
      [
        '-p', prompt,
        '--model', 'haiku',
        '--output-format', 'json',
        '--json-schema', EXTRACTION_JSON_SCHEMA,
        '--no-session-persistence',
        '--max-turns', '1',
      ],
      {
        stdio: ['inherit', 'pipe', 'pipe'], // CRITICAL: stdin inherit prevents hang
      }
    )
    stdout = result.stdout
  } catch (err) {
    console.warn(`[parser] Claude CLI failed for ${filePath}: ${err}`)
    return null
  }

  // Parse JSON from stdout
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    console.warn(`[parser] Failed to parse JSON from Claude CLI output for ${filePath}`)
    return null
  }

  // Validate through Zod strict schema
  const validation = GraphExtractionSchema.safeParse(parsed)
  if (!validation.success) {
    console.warn(
      `[parser] Zod validation failed for ${filePath}: ${validation.error.message}`
    )
    return null
  }

  return validation.data
}
