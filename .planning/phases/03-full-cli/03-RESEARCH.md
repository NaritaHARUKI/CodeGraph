# Phase 3: Full CLI - Research

**Researched:** 2026-03-09
**Domain:** Commander.js global options, Cypher dead-code queries, natural-language-to-Cypher via Claude CLI, CI integration patterns, JSON output formatting
**Confidence:** HIGH

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| QURY-01 | User can run `codegraph query <question>` to search the graph using natural language | Claude CLI subprocess (execa, established in parseFile) accepts a prompt that includes the graph schema + user question; asks Claude to generate a Cypher query; codegraph executes it against Neo4j and presents the result |
| ADVN-01 | All CLI commands support `--json` flag for machine-readable output | Commander.js `optsWithGlobals()` lets subcommands read a `--json` option defined on the root `program`; each command checks the flag and either pretty-prints with chalk or emits `JSON.stringify(data)` |
| ADVN-02 | User can run `codegraph dead-code` to detect nodes with zero incoming edges | Cypher `MATCH (n) WHERE NOT ()-[]->(n) RETURN n` finds all nodes with in-degree 0; result is filtered to exclude known entry-point labels (Endpoint, Service, Test, File) and sorted by label |
| ADVN-03 | User can run `codegraph check` in PR workflows to detect breaking changes | `codegraph check` runs `codegraph sync` in-process, then compares the live graph against a saved baseline snapshot stored in `.codegraph-baseline.json`; exits 1 if removed nodes/edges are detected; baseline is written by `codegraph check --save-baseline` |
</phase_requirements>

---

## Summary

Phase 3 adds four features to a complete, working CLI: natural language graph querying (QURY-01), a global `--json` flag across all commands (ADVN-01), dead-code node detection (ADVN-02), and a CI-safe breaking-change checker (ADVN-03). All four build on Phase 1/2 infrastructure with no new dependencies required.

The most architecturally interesting feature is `codegraph query`. The approach that fits this project's existing pattern (Claude CLI subprocess) is to send the graph schema plus the user's natural language question to Claude as a prompt, ask it to produce a Cypher read query, execute that query against Neo4j, and present the result. This reuses the established `execa` + Claude CLI subprocess pattern from `parseFile()`. No vector embeddings or external services are needed.

For `--json`, Commander.js 14's `optsWithGlobals()` is the correct mechanism. Define `--json` once on the root `program` object. Each subcommand's action handler calls `this.optsWithGlobals().json` to detect the flag, then routes output through either the human-readable chalk path or a `JSON.stringify` path. This is the standard Commander.js pattern for a global output flag.

Dead-code detection (`codegraph dead-code`) is a single Cypher query: `MATCH (n) WHERE NOT ()-[]->(n)`. The result is filtered in JavaScript to remove known entry-point types (Endpoint, Service, Test, File) that legitimately have no callers by design. The `--json` flag output is the same data structure, just serialised.

The `codegraph check` breaking-change detector works by: (1) capturing a lightweight snapshot of the current graph (node IDs + edge fingerprints) to `.codegraph-baseline.json` via `codegraph check --save-baseline`, (2) on subsequent invocations, running `getImpact`-style Cypher to enumerate nodes and edges, (3) diffing against the saved baseline, and (4) reporting removed nodes/edges as breaking changes and exiting 1 if any are found. This avoids a Neo4j-to-Neo4j comparison (which would require two databases) and keeps all state in a simple JSON file.

**Primary recommendation:** Use Claude CLI subprocess for NL query (same execa pattern), Commander.js `optsWithGlobals()` for `--json`, Cypher `WHERE NOT ()-[]->(n)` for dead-code, and a JSON-file baseline for `codegraph check`. Zero new dependencies.

---

## Standard Stack

### Core (all already installed)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| commander | 14.0.3 | CLI subcommands, option parsing | Already installed; `optsWithGlobals()` provides the global `--json` pattern |
| execa | 9.6.1 | Claude CLI subprocess for NL query | Already installed; same pattern as `parseFile()` in Phase 1 |
| chalk | 5.6.2 | Human-readable terminal output | Already installed; ESM-only, Phase 1 decision |
| ora | 9.3.0 | Progress spinner during query/check | Already installed; suppressed in `--json` mode |
| neo4j-driver | 6.0.1 | Cypher execution for all three commands | Already installed; `executeQuery()` API |
| zod | 4.3.6 | Optional: validate Claude's Cypher output shape | Already installed |

### New Dependencies
None required. All Phase 3 features are implemented with the existing stack.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Claude CLI subprocess for NL query | LangChain / neo4j-graphrag Python library | Adds a heavy Python dependency or Node.js LangChain binding. Claude CLI subprocess is already proven and produces correct Cypher in practice |
| Per-command `--json` option | Global `--json` on root program | Defining `--json` per command is repetitive (5 commands). A single root-level option accessed via `optsWithGlobals()` is cleaner and ensures consistent behaviour |
| JSON-file baseline for `check` | Second Neo4j database | A second database requires Docker multi-container setup. A flat JSON file is simpler, committable, and sufficient for the v1 use case |
| `WHERE NOT ()-[]->(n)` | `apoc.node.degree(n, 'INCOMING') = 0` | APOC requires Neo4j APOC plugin. Standard Cypher pattern is sufficient and works without plugins |

**Installation:**
```bash
# No new packages — Phase 3 uses the existing stack
```

---

## Architecture Patterns

### Recommended Project Structure (Phase 3 additions)
```
src/
├── cli/
│   ├── index.ts                   # add: --json option on program + addCommand for query/dead-code/check
│   └── commands/
│       ├── query.ts               # QURY-01: NL query via Claude CLI
│       ├── dead-code.ts           # ADVN-02: zero in-degree node detection
│       ├── check.ts               # ADVN-03: breaking change detection
│       ├── impact.ts              # ADVN-01 retrofit: add JSON output path
│       ├── sync.ts                # ADVN-01 retrofit: add JSON output path
│       └── status.ts              # ADVN-01 retrofit: add JSON output path
│
├── core/
│   ├── query/
│   │   └── nl-query.ts            # QURY-01: build prompt, invoke Claude CLI, execute Cypher
│   ├── dead-code/
│   │   └── query.ts               # ADVN-02: Cypher query + JS filter for entry-point labels
│   └── check/
│       ├── snapshot.ts            # ADVN-03: read/write .codegraph-baseline.json
│       └── diff.ts                # ADVN-03: compare live graph vs baseline, return breaking changes
│
└── (Phase 1/2 files unchanged)
```

### Pattern 1: Global `--json` Flag via `optsWithGlobals()` (ADVN-01)
**What:** Define `--json` once on the root `program`. All subcommand action handlers call `this.optsWithGlobals()` to access it.
**When to use:** Every command that has both human-readable and machine-readable output.

```typescript
// src/cli/index.ts — add the global option
program
  .name('codegraph')
  .description('AI-native code dependency graph for impact analysis')
  .version('0.1.0')
  .option('--json', 'output in machine-readable JSON format (for CI pipelines)')

program.addCommand(makeQueryCommand())
program.addCommand(makeDeadCodeCommand())
program.addCommand(makeCheckCommand())
// ... existing commands also retrofitted
```

```typescript
// src/cli/commands/dead-code.ts — read the flag from the parent
export function makeDeadCodeCommand(): Command {
  const cmd = new Command('dead-code')
  cmd.description('List nodes with zero incoming edges (unused code candidates)')

  cmd.action(async function () {
    // Use 'function' (not arrow) so 'this' is the Command instance
    const opts = this.optsWithGlobals<{ json?: boolean }>()
    const result = await getDeadCode()

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2))
    } else {
      printDeadCodeTree(result)
    }
  })

  return cmd
}
```

**Note on `this`:** Commander.js action handlers must use `function` (not arrow functions) to access `this.optsWithGlobals()`. Arrow functions capture the outer `this`.

**Note on spinner:** When `--json` is set, suppress `ora` spinners to keep stdout clean:
```typescript
const spinner = opts.json ? null : ora('Querying...').start()
spinner?.succeed('Done')
```

### Pattern 2: Natural Language Query via Claude CLI (QURY-01)
**What:** Build a prompt containing the graph schema (node types, edge types, example Cypher patterns) plus the user's question. Send to Claude CLI. Parse the returned Cypher. Execute against Neo4j. Present the result.
**When to use:** Every `codegraph query <question>` invocation.

```typescript
// src/core/query/nl-query.ts
import { execa } from 'execa'
import { getDriver } from '../../neo4j/client.js'
import { NODE_LABELS, EDGE_TYPES } from '../parser/schema.js'

export interface NLQueryResult {
  question: string
  cypher: string
  records: Array<Record<string, unknown>>
  error?: string
}

/**
 * Build the NL-to-Cypher prompt.
 * Includes schema context so Claude can generate correct Cypher.
 */
export function buildNLQueryPrompt(question: string): string {
  return `You are a Neo4j Cypher expert. Generate a single read-only Cypher query to answer the following question about a code dependency graph.

Graph schema:
- Node labels: ${NODE_LABELS.join(', ')}
- Relationship types: ${EDGE_TYPES.join(', ')}
- Every node has: id (filePath::symbolName), qualifiedName (string), label
- Every edge has: type (one of the above)

Rules:
- Output ONLY the Cypher query, nothing else. No explanation, no markdown, no backticks.
- Use only MATCH and RETURN. No mutations (no MERGE, CREATE, SET, DELETE).
- LIMIT results to 50 rows maximum.

Question: ${question}`
}

/**
 * Execute a natural language question against the CodeGraph Neo4j graph.
 *
 * 1. Build prompt with schema context
 * 2. Call Claude CLI subprocess (same pattern as parseFile)
 * 3. Execute returned Cypher as a read query
 * 4. Return records as plain objects
 */
export async function nlQuery(question: string): Promise<NLQueryResult> {
  const prompt = buildNLQueryPrompt(question)

  let cypher: string
  try {
    const result = await execa(
      'claude',
      [
        '-p', prompt,
        '--model', 'haiku',
        '--no-session-persistence',
        '--max-turns', '1',
      ],
      {
        stdio: ['inherit', 'pipe', 'pipe'],
      }
    )
    cypher = result.stdout.trim()
  } catch (err) {
    return {
      question,
      cypher: '',
      records: [],
      error: `Claude CLI failed: ${err}`,
    }
  }

  // Safety guard: reject any Cypher containing mutations
  const UNSAFE_PATTERN = /\b(MERGE|CREATE|SET|DELETE|REMOVE|DETACH)\b/i
  if (UNSAFE_PATTERN.test(cypher)) {
    return {
      question,
      cypher,
      records: [],
      error: `Generated Cypher contains mutations — rejected for safety: ${cypher}`,
    }
  }

  const driver = await getDriver()
  try {
    const queryResult = await driver.executeQuery(cypher)
    const records = queryResult.records.map((record) => {
      const obj: Record<string, unknown> = {}
      for (const key of record.keys) {
        obj[key as string] = record.get(key as string)
      }
      return obj
    })
    return { question, cypher, records }
  } catch (err) {
    return {
      question,
      cypher,
      records: [],
      error: `Cypher execution failed: ${err}`,
    }
  }
}
```

**Critical:** Add a mutation guard (`MERGE|CREATE|SET|DELETE|REMOVE|DETACH`) before executing generated Cypher. Claude will comply with the prompt rules, but a safety check is necessary for production use.

### Pattern 3: Dead Code Detection (ADVN-02)
**What:** A single Cypher query finds all nodes with no incoming edges. JavaScript filters out labels that are legitimately entry-point nodes (Endpoint, Service, Test, File).
**When to use:** Every `codegraph dead-code` invocation.

```typescript
// src/core/dead-code/query.ts
import { getDriver } from '../../neo4j/client.js'

/**
 * Labels that are legitimately entry-point nodes — they have no callers
 * by design and should not be flagged as dead code.
 */
const ENTRY_POINT_LABELS = new Set(['Endpoint', 'Service', 'Test', 'File'])

export interface DeadCodeNode {
  id: string
  qualifiedName: string
  label: string
}

export interface DeadCodeResult {
  nodes: DeadCodeNode[]
}

/**
 * Find all nodes with zero incoming edges.
 *
 * Cypher: MATCH (n) WHERE NOT ()-[]->(n)
 * - "()-[]->(n)" matches any node with at least one incoming relationship
 * - "NOT" inverts it to find nodes with none
 *
 * Entry-point labels are excluded in JavaScript (not Cypher) for clarity.
 *
 * Source: Neo4j Cypher Manual - Pattern predicates
 * https://neo4j.com/docs/cypher-manual/current/patterns/
 */
export async function getDeadCode(): Promise<DeadCodeResult> {
  const driver = await getDriver()

  const result = await driver.executeQuery(
    `MATCH (n)
     WHERE NOT ()-[]->(n)
       AND n.qualifiedName IS NOT NULL
     RETURN n.id AS id,
            n.qualifiedName AS qualifiedName,
            labels(n)[0] AS label
     ORDER BY label, qualifiedName`
  )

  const all: DeadCodeNode[] = result.records.map((record) => ({
    id: record.get('id') as string,
    qualifiedName: record.get('qualifiedName') as string,
    label: record.get('label') as string,
  }))

  // Filter out known entry-point types
  const nodes = all.filter((n) => !ENTRY_POINT_LABELS.has(n.label))

  return { nodes }
}
```

### Pattern 4: Breaking Change Detection with JSON Baseline (ADVN-03)
**What:** Two-mode command. `--save-baseline` captures the current graph's node IDs and edge fingerprints to `.codegraph-baseline.json`. Without the flag, the command compares the live graph against the saved baseline, reports removed nodes and edges, and exits 1 if any breaking changes are found.
**When to use:** `codegraph check --save-baseline` before merging to main; `codegraph check` in CI on every PR.

```typescript
// src/core/check/snapshot.ts
import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'

const BASELINE_FILE = '.codegraph-baseline.json'

export interface GraphSnapshot {
  capturedAt: string
  nodeIds: string[]
  edgeFingerprints: string[]  // "fromId->type->toId"
}

export async function saveSnapshot(snapshot: GraphSnapshot, dir = process.cwd()): Promise<void> {
  const filePath = join(dir, BASELINE_FILE)
  await writeFile(filePath, JSON.stringify(snapshot, null, 2), 'utf-8')
}

export async function loadSnapshot(dir = process.cwd()): Promise<GraphSnapshot | null> {
  const filePath = join(dir, BASELINE_FILE)
  try {
    const content = await readFile(filePath, 'utf-8')
    return JSON.parse(content) as GraphSnapshot
  } catch {
    return null
  }
}
```

```typescript
// src/core/check/diff.ts
import { getDriver } from '../../neo4j/client.js'
import type { GraphSnapshot } from './snapshot.js'

export interface BreakingChange {
  type: 'removed_node' | 'removed_edge'
  description: string
}

export interface CheckResult {
  breaking: BreakingChange[]
  baseline: GraphSnapshot
  live: GraphSnapshot
}

/**
 * Capture a snapshot of the live graph.
 * Enumerates all node IDs and edge fingerprints.
 */
export async function captureSnapshot(): Promise<GraphSnapshot> {
  const driver = await getDriver()

  const nodeResult = await driver.executeQuery(
    'MATCH (n) WHERE n.id IS NOT NULL RETURN n.id AS id ORDER BY id'
  )
  const nodeIds = nodeResult.records.map((r) => r.get('id') as string)

  const edgeResult = await driver.executeQuery(
    `MATCH (a)-[r]->(b)
     WHERE a.id IS NOT NULL AND b.id IS NOT NULL
     RETURN a.id + '->' + type(r) + '->' + b.id AS fingerprint
     ORDER BY fingerprint`
  )
  const edgeFingerprints = edgeResult.records.map((r) => r.get('fingerprint') as string)

  return {
    capturedAt: new Date().toISOString(),
    nodeIds,
    edgeFingerprints,
  }
}

/**
 * Diff two snapshots. Returns breaking changes: nodes/edges in baseline
 * that are missing from live (i.e., removed).
 *
 * Additions are NOT breaking changes — they don't break callers.
 */
export function diffSnapshots(baseline: GraphSnapshot, live: GraphSnapshot): BreakingChange[] {
  const liveNodeSet = new Set(live.nodeIds)
  const liveEdgeSet = new Set(live.edgeFingerprints)

  const breaking: BreakingChange[] = []

  for (const id of baseline.nodeIds) {
    if (!liveNodeSet.has(id)) {
      breaking.push({ type: 'removed_node', description: `Node removed: ${id}` })
    }
  }

  for (const fp of baseline.edgeFingerprints) {
    if (!liveEdgeSet.has(fp)) {
      breaking.push({ type: 'removed_edge', description: `Edge removed: ${fp}` })
    }
  }

  return breaking
}
```

```typescript
// src/cli/commands/check.ts
export function makeCheckCommand(): Command {
  const cmd = new Command('check')
  cmd.description('Detect breaking changes in the graph against a saved baseline')
  cmd.option('--save-baseline', 'capture the current graph as the new baseline')

  cmd.action(async function () {
    const globalOpts = this.optsWithGlobals<{ json?: boolean }>()
    const localOpts = this.opts<{ saveBaseline?: boolean }>()

    if (localOpts.saveBaseline) {
      const snapshot = await captureSnapshot()
      await saveSnapshot(snapshot)
      if (globalOpts.json) {
        console.log(JSON.stringify({ saved: true, snapshot }))
      } else {
        console.log(`Baseline saved: ${snapshot.nodeIds.length} nodes, ${snapshot.edgeFingerprints.length} edges`)
      }
      return
    }

    const baseline = await loadSnapshot()
    if (!baseline) {
      console.error('No baseline found. Run `codegraph check --save-baseline` first.')
      process.exit(1)
    }

    const live = await captureSnapshot()
    const breaking = diffSnapshots(baseline, live)

    if (globalOpts.json) {
      console.log(JSON.stringify({ breaking, hasBreakingChanges: breaking.length > 0 }))
    } else {
      if (breaking.length === 0) {
        console.log('No breaking changes detected.')
      } else {
        console.log(`Breaking changes detected: ${breaking.length}`)
        for (const change of breaking) {
          console.log(`  [${change.type}] ${change.description}`)
        }
      }
    }

    if (breaking.length > 0) {
      process.exit(1)  // CI-safe: non-zero exit signals breaking changes
    }
  })

  return cmd
}
```

### Pattern 5: Retrofitting Existing Commands with `--json` (ADVN-01)
**What:** Each existing command (impact, sync, status) needs a JSON output path. The data is already computed — only the rendering changes.
**When to use:** Retrofitting `impact`, `sync`, `status` commands.

```typescript
// Pattern for impact.ts retrofit
cmd.action(async function (symbol: string) {
  const opts = this.optsWithGlobals<{ json?: boolean }>()
  // ... existing logic ...
  const result = await getImpact(symbol)

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2))  // ImpactResult is already serialisable
  } else {
    printImpactTree(result)  // existing chalk output — unchanged
  }
})
```

### Anti-Patterns to Avoid
- **Arrow function in action handler when reading `optsWithGlobals()`:** Arrow functions capture the outer `this`. Use `function` keyword or reference the command variable explicitly: `const cmd = new Command(); cmd.action(async () => { cmd.optsWithGlobals() })`.
- **Printing ora spinner output when `--json` is set:** Spinner text goes to stdout, corrupting JSON output. Always check `opts.json` before starting ora. Either skip the spinner or use `ora({ stream: process.stderr })` (ora 9 supports this).
- **Using chalk when `--json` is set:** chalk escape sequences inside JSON strings break machine parsing. Always use the `opts.json` branch for pure JSON output before any chalk calls.
- **Executing Claude-generated Cypher without a mutation guard:** Even with clear prompt instructions, a safety regex check for `MERGE|CREATE|SET|DELETE|REMOVE|DETACH` before execution is mandatory.
- **Storing baseline as a Neo4j database dump:** A JSON file with node IDs and edge fingerprints is sufficient and committable. Database dumps require neo4j-admin and are binary.
- **Comparing node/edge counts instead of IDs:** Count comparison misses renames (old node removed, new node added = net zero but still breaking).

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| NL-to-Cypher translation | Custom embedding lookup or query template matching | Claude CLI subprocess with schema-in-prompt | Claude handles all languages and frameworks; proven pattern from Phase 1 parseFile; no fine-tuning or vector DB needed |
| Global `--json` option propagation | Pass `json` through every function call chain | Commander.js `optsWithGlobals()` | Built-in; clean; avoids threading a flag through all core functions |
| Dead code detection traversal | BFS/DFS to find unreachable nodes | Cypher `WHERE NOT ()-[]->(n)` | Single query; Neo4j handles it natively; no application-level graph traversal needed |
| Breaking change detection persistence | Neo4j database comparison or git diff on Neo4j data files | JSON snapshot file (node IDs + edge fingerprints) | Committable; diffable; no second database; survives Docker container restart |
| Mutation guard for NL query | Complex Cypher parser | Regex check for mutation keywords before execution | Simple, effective, sufficient for v1 safety guarantee |

**Key insight:** Phase 3's value is in connecting existing primitives (Claude CLI, Cypher, Commander.js options) in the right way — not in building new infrastructure.

---

## Common Pitfalls

### Pitfall 1: `optsWithGlobals()` Requires `function` Keyword in Action Handler
**What goes wrong:** `cmd.action(async () => { this.optsWithGlobals() })` — `this` is `undefined` or the wrong object because arrow functions have lexical `this`.
**Why it happens:** Commander.js binds the `Command` instance to `this` in action handlers only when using `function`.
**How to avoid:** Two valid approaches:
1. Use `function` keyword: `cmd.action(async function() { this.optsWithGlobals() })`
2. Capture the command variable: `const cmd = new Command(); cmd.action(async () => { cmd.optsWithGlobals() })`
**Warning signs:** `TypeError: this.optsWithGlobals is not a function` at runtime.

### Pitfall 2: Ora Spinner Pollutes JSON Output on Stdout
**What goes wrong:** `ora('Querying...').start()` writes to stdout. When `--json` is set, the spinner text appears in stdout before the JSON, breaking `JSON.parse()`.
**Why it happens:** ora defaults to stdout. In non-TTY mode (CI), ora auto-disables itself, but the flag must be checked before starting any spinner.
**How to avoid:**
```typescript
const spinner = opts.json ? null : ora('Querying...').start()
```
Or use `process.stderr` stream: `ora({ text: 'Querying...', stream: process.stderr })`.
**Warning signs:** CI pipeline fails to parse JSON output from codegraph commands.

### Pitfall 3: Generated Cypher Fails on Empty Graph
**What goes wrong:** `codegraph query "show all endpoints"` returns zero results on a graph that hasn't been synced yet. The query succeeds but the user sees nothing and doesn't understand why.
**Why it happens:** An empty or sparse graph legitimately returns empty results.
**How to avoid:** Check node count before running NL query and warn the user if the graph is empty:
```typescript
const countResult = await driver.executeQuery('MATCH (n) RETURN count(n) AS total')
const total = Number(countResult.records[0].get('total'))
if (total === 0) {
  console.warn('Graph is empty. Run `codegraph sync` first.')
}
```
**Warning signs:** Users report "query returns nothing" on fresh installs without syncing.

### Pitfall 4: Dead Code False Positives — Entry-Point Nodes Have No Callers by Design
**What goes wrong:** `codegraph dead-code` reports all `Endpoint` nodes as dead code because HTTP endpoints have no in-graph callers (they are called by HTTP clients, not other nodes in the graph).
**Why it happens:** The graph models code structure, not runtime callers. Endpoints are leaves in the dependency graph even though they are "used" by users/HTTP clients.
**How to avoid:** Exclude `Endpoint`, `Service`, `Test`, and `File` labels from dead-code results. These are entry-point labels by design.
**Warning signs:** Every endpoint and test appears in the dead-code list.

### Pitfall 5: `codegraph check` Baseline File Gets Committed to Git with Secrets
**What goes wrong:** The baseline JSON file contains node IDs like `src/config/secrets.ts::DATABASE_URL`. Committing it exposes internal symbol names.
**Why it happens:** Node IDs are derived from file paths and symbol names, which may reveal internal structure.
**How to avoid:** Add `.codegraph-baseline.json` to `.gitignore`. It should be generated per-branch or per-PR, not committed. Document this in the command's help text.
**Warning signs:** Security review flags `.codegraph-baseline.json` in a PR.

### Pitfall 6: Claude CLI `--output-format json` Not Needed for NL Query
**What goes wrong:** Using `--output-format json --json-schema <schema>` for the NL query command fails because the output is a Cypher string, not JSON. The JSON schema flag is only for structured extraction (Phase 1's parseFile pattern).
**Why it happens:** The developer copies the parseFile invocation pattern verbatim. The NL query just wants raw text output.
**How to avoid:** Do NOT use `--output-format json` for the NL query. Use the plain text mode and take `stdout` directly as the Cypher string.
**Warning signs:** Claude CLI returns a JSON envelope `{"result": "MATCH..."}` instead of the raw Cypher string, and `trim()` on the outer output still includes JSON punctuation.

---

## Code Examples

### Commander.js Global `--json` Flag
```typescript
// src/cli/index.ts
// Source: Commander.js 14 docs — optsWithGlobals()
// https://github.com/tj/commander.js#global-options
program
  .name('codegraph')
  .version('0.1.0')
  .option('--json', 'machine-readable JSON output (for CI pipelines)')
```

```typescript
// In any subcommand action:
cmd.action(async function () {
  const { json } = this.optsWithGlobals<{ json?: boolean }>()
  if (json) {
    console.log(JSON.stringify(data))
  } else {
    // chalk output
  }
})
```

### Cypher: Dead Code Detection
```cypher
-- Source: Neo4j Cypher Manual - Pattern predicates
-- https://neo4j.com/docs/cypher-manual/current/patterns/
MATCH (n)
WHERE NOT ()-[]->(n)
  AND n.qualifiedName IS NOT NULL
RETURN n.id AS id,
       n.qualifiedName AS qualifiedName,
       labels(n)[0] AS label
ORDER BY label, qualifiedName
```

### Cypher: Graph Snapshot for `check` Command
```cypher
-- Enumerate all nodes (for snapshot)
MATCH (n) WHERE n.id IS NOT NULL
RETURN n.id AS id ORDER BY id

-- Enumerate all edges (for snapshot)
MATCH (a)-[r]->(b)
WHERE a.id IS NOT NULL AND b.id IS NOT NULL
RETURN a.id + '->' + type(r) + '->' + b.id AS fingerprint
ORDER BY fingerprint
```

### NL Query Claude CLI Invocation
```typescript
// Source: execa 9.6.1 — same pattern as parseFile() in Phase 1
// Differences from parseFile: no --output-format json, no --json-schema
const result = await execa(
  'claude',
  [
    '-p', buildNLQueryPrompt(question),
    '--model', 'haiku',
    '--no-session-persistence',
    '--max-turns', '1',
  ],
  {
    stdio: ['inherit', 'pipe', 'pipe'],  // CRITICAL: stdin inherit prevents hang
  }
)
const cypher = result.stdout.trim()
```

### Mutation Guard for NL Query Safety
```typescript
// Reject any generated Cypher that contains mutations
const UNSAFE_PATTERN = /\b(MERGE|CREATE|SET|DELETE|REMOVE|DETACH)\b/i
if (UNSAFE_PATTERN.test(cypher)) {
  throw new Error(`Generated Cypher contains mutations — rejected: ${cypher}`)
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Per-command `--json` flag defined on each subcommand | Global `--json` on root program + `optsWithGlobals()` | Commander.js 7+ | Single definition, consistent behaviour, no repetition |
| Text2Cypher via fine-tuned ML models | LLM prompt-based NL-to-Cypher with schema context | 2023-2025 (GPT-4, Claude era) | Foundation models handle Cypher generation without fine-tuning; zero infrastructure; good quality on read queries |
| Dead code via AST-level reachability analysis | Graph DB pattern-predicate query `WHERE NOT ()-[]->(n)` | Graph DB era | Same semantic result with a one-line Cypher query; no custom traversal code |
| CI breaking-change detection via schema diffs | Node/edge ID set diff against saved baseline | This project's v1 design | Simpler, committable, language-agnostic |

**Deprecated/outdated in Commander.js context:**
- `program.opts()` inside subcommand: returns only the subcommand's own options. Use `optsWithGlobals()` to include parent options.

---

## Open Questions

1. **NL Query Result Formatting**
   - What we know: `executeQuery()` returns `records: QueryResult[]` where each record is a Neo4j `Record` object. Keys are available via `record.keys`, values via `record.get(key)`.
   - What's unclear: Neo4j `Record` values may include Neo4j-typed objects (Integer, Node, Relationship). These don't serialize cleanly with `JSON.stringify`.
   - Recommendation: Map each record to a plain object: `Object.fromEntries(record.keys.map(k => [k, toPlain(record.get(k))]))` where `toPlain` converts Neo4j types to primitives. For v1, use `String()` or `Number()` coercion for known types. Flag this as a v1 limitation in the help text.

2. **`codegraph check` — What constitutes a "breaking change"?**
   - What we know: Removed nodes and removed edges are unambiguously breaking. Added nodes are safe. Renamed nodes appear as a removal + addition.
   - What's unclear: Whether a rename should be detected as "breaking" or treated as two separate events. Tracking renames requires content-addressable identity beyond ID strings.
   - Recommendation: For v1, treat any removed node as breaking. Document that renames appear as a removed + added node pair. V2 can add rename detection.

3. **NL Query: What happens when Claude generates invalid Cypher?**
   - What we know: The `executeQuery()` call will throw a `Neo4jError` with the syntax error. The `nlQuery()` function catches this and returns `error: <message>`.
   - What's unclear: Whether to retry with a corrected prompt or just report the error.
   - Recommendation: No retry in v1. Report the error with the generated Cypher so the user can see what went wrong and try a differently-worded question.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.0.18 (already installed) |
| Config file | `vitest.config.ts` (exists, `testTimeout: 30000`) |
| Quick run command | `npx vitest run tests/query.test.ts tests/dead-code.test.ts tests/check.test.ts -x` |
| Full suite command | `npx vitest run --testTimeout=30000` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| QURY-01 | `codegraph query "..."` returns records derived from graph | unit (mock Neo4j + Claude CLI) | `npx vitest run tests/query.test.ts -x` | Wave 0 |
| ADVN-01 | `--json` flag on any command emits JSON, not chalk output | unit (mock deps) | `npx vitest run tests/json-output.test.ts -x` | Wave 0 |
| ADVN-02 | `codegraph dead-code` returns nodes with zero incoming edges, excluding entry-point labels | unit (mock Neo4j) | `npx vitest run tests/dead-code.test.ts -x` | Wave 0 |
| ADVN-03 | `codegraph check` exits 0 when no nodes removed, exits 1 when nodes removed | unit (mock snapshot + diff logic) | `npx vitest run tests/check.test.ts -x` | Wave 0 |
| ADVN-03 | `codegraph check --save-baseline` writes `.codegraph-baseline.json` | unit (tmp dir) | `npx vitest run tests/check.test.ts -x` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run tests/query.test.ts tests/dead-code.test.ts tests/check.test.ts tests/json-output.test.ts -x`
- **Per wave merge:** `npx vitest run --testTimeout=30000`
- **Phase gate:** Full suite green + manual `codegraph query "show all endpoints"` + `codegraph dead-code` + `codegraph check` verified on CodeGraph's own synced graph before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `tests/query.test.ts` — covers QURY-01: mock Claude CLI subprocess + mock Neo4j driver; verify prompt contains schema and user question; verify mutation guard rejects unsafe Cypher
- [ ] `tests/dead-code.test.ts` — covers ADVN-02: mock Neo4j returning nodes with various labels; verify entry-point labels are filtered out; verify Cypher contains `NOT ()-[]->(n)`
- [ ] `tests/check.test.ts` — covers ADVN-03: unit test `diffSnapshots()` directly (no Neo4j needed); verify exit 1 on removed nodes; verify `--save-baseline` writes file
- [ ] `tests/json-output.test.ts` — covers ADVN-01: test `--json` flag on impact, query, dead-code, check commands; verify `console.log` receives valid JSON string; verify no chalk escape sequences in JSON output
- [ ] `src/core/query/nl-query.ts` — NL query core logic
- [ ] `src/core/dead-code/query.ts` — zero in-degree Cypher query + label filter
- [ ] `src/core/check/snapshot.ts` — baseline read/write
- [ ] `src/core/check/diff.ts` — breaking change diff logic
- [ ] `src/cli/commands/query.ts` — query command
- [ ] `src/cli/commands/dead-code.ts` — dead-code command
- [ ] `src/cli/commands/check.ts` — check command

---

## Sources

### Primary (HIGH confidence)
- Commander.js 14 official README / jsDocs.io — `optsWithGlobals()` method signature and purpose verified; confirmed it merges parent and child command options
- Phase 1/2 source code in `src/` — `parseFile()` subprocess pattern, `executeQuery()` API, `execa` invocation all verified working
- Node.js `process.exit(1)` for non-zero CI exit — standard; well-established

### Secondary (MEDIUM confidence)
- Neo4j Cypher Manual (pattern predicates) — `WHERE NOT ()-[]->(n)` is a documented pattern predicate; https://neo4j.com/docs/cypher-manual/current/patterns/
- WebFetch on Commander.js — `optsWithGlobals()` confirmed as `optsWithGlobals: <T extends OptionValues>() => T`; MEDIUM because code example verified conceptually, not via live test
- WebSearch 2025 result on NL-to-Cypher — Large foundation models (Claude Sonnet, GPT-4o, Gemini) generate correct Cypher for medium-complexity queries with schema context

### Tertiary (LOW confidence — validate during implementation)
- `ora` stream option `{ stream: process.stderr }` — documented in ora README but not verified against ora 9.3.0 specifically; test in Wave 0
- `record.keys` property on neo4j-driver v6 records — used in the NL query result mapping; matches Phase 2 usage patterns in existing code but `keys` property access not explicitly verified in official docs

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries already installed and used in Phase 1/2; no new dependencies
- Architecture (global --json, dead-code Cypher, baseline diff): HIGH — patterns are standard and directly implementable from current codebase
- NL query via Claude CLI: HIGH — direct extension of the parseFile pattern; differences (no json-schema flag, mutation guard) are clear
- Breaking-change detection design: MEDIUM — the JSON-file baseline approach is novel to this project; no prior art in the codebase; validation required

**Research date:** 2026-03-09
**Valid until:** 2026-04-09 (30 days — stable stack; Commander.js 14 and neo4j-driver 6 are stable APIs)
