# Phase 2: Core Graph - Research

**Researched:** 2026-03-09
**Domain:** Node.js file traversal, SHA-256 incremental sync, Neo4j mark-and-sweep orphan deletion, Cypher variable-length impact traversal, CLI tree output
**Confidence:** HIGH

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| SYNC-01 | User can run `codegraph sync` to parse all project files via AI and populate Neo4j | fast-glob 3.3.3 for file discovery; `parseFile()` from Phase 1; `writeGraph()` from Phase 1; File node tracks per-file metadata; concurrent parsing with concurrency cap |
| SYNC-02 | Subsequent `codegraph sync` runs only re-parse changed files (incremental sync via file hash) | Node.js built-in `crypto` SHA-256; hash stored on File node as `contentHash` property; MERGE File node first, compare hash before invoking AI parser |
| SYNC-03 | Sync correctly handles deleted files by removing orphaned nodes from the graph (mark-and-sweep) | Mark phase: stamp `syncRunId` (UUID) on every node written in this run; Sweep phase: MATCH WHERE NOT node has current `syncRunId`, DETACH DELETE |
| IMPT-01 | User can run `codegraph impact <symbol>` to see all affected nodes grouped by type | Commander.js subcommand; Cypher `MATCH (start)-[*]->(affected)`; group by `labels(affected)[0]`; chalk tree output |
| IMPT-02 | Impact analysis traverses cross-layer dependencies (DBColumn → JSONSchema → Endpoint → Test) in single query | Cypher variable-length path `(start)-[*1..10]->(affected)` traverses any number of hops across all relationship types |
| IMPT-03 | Impact output displays as human-readable tree with depth levels and node types | Group by label in JS after Cypher query; console.log with chalk formatting per level; depth is distance from start node |
</phase_requirements>

---

## Summary

Phase 2 builds the two core user-facing features: `codegraph sync` (populating the graph from source files) and `codegraph impact` (querying downstream effects). All infrastructure — Neo4j driver, AI parser, graph writer, config — was built in Phase 1. Phase 2 is primarily an orchestration and query layer on top of that infrastructure.

The sync pipeline has three modes that share one code path: full sync (first run), incremental sync (compare file hash, skip unchanged), and cleanup (delete orphaned nodes from deleted files). The cleanest design stores all state in Neo4j itself: a `contentHash` property on File nodes enables incremental comparison, and a `syncRunId` UUID property on all nodes enables mark-and-sweep deletion. No external state file is needed.

The impact analysis query is a standard Cypher variable-length path query: match from a start node by `qualifiedName`, traverse all outgoing relationships up to a depth limit, collect distinct reachable nodes, and return them grouped by label. The TypeScript layer formats the result as a chalk-colored tree. The critical design decision is depth: the required traversal (DBColumn → JSONSchema → Endpoint → Test) is 3 hops, but a cap of 10 hops guards against unbounded traversal on cyclic graphs.

**Primary recommendation:** Implement sync as: (1) fast-glob traverse, (2) for each file compute SHA-256, MERGE File node, compare hash, skip if unchanged, else invoke `parseFile()` and `writeGraph()`, stamp `syncRunId` on all written nodes, (3) after all files processed, DETACH DELETE nodes without current `syncRunId`. Impact uses one Cypher query with `[*1..10]` traversal and JavaScript-side grouping by label.

---

## Standard Stack

### Core (all already installed from Phase 1)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| neo4j-driver | 6.0.1 | Cypher query execution, result records | Already installed; `executeQuery()` handles session lifecycle |
| commander | 14.0.3 | `sync` and `impact` CLI subcommands | Already installed; Phase 1 pattern |
| chalk | 5.6.2 | Tree-format terminal output coloring | Already installed; ESM-compatible |
| ora | 9.3.0 | Progress spinners during long sync | Already installed; auto-disables in non-TTY |
| execa | 9.6.1 | Claude CLI subprocess in `parseFile()` | Already installed from Phase 1 |
| zod | 4.3.6 | Schema validation | Already installed |

### New Additions (Phase 2)
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fast-glob | 3.3.3 | File traversal with glob pattern support | Industry-standard; respects ignore patterns from `.codegraph.json`; CJS module importable from ESM (Node.js supports CJS->ESM import) |
| node:crypto | built-in | SHA-256 file content hashing | Zero-dependency; Node.js built-in; `createHash('sha256').update(content).digest('hex')` |
| node:fs/promises | built-in | Async file reading | Zero-dependency; built-in; `readFile(path, 'utf-8')` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| fast-glob | globby | globby wraps fast-glob and adds .gitignore support, but CodeGraph manages its own `exclude` patterns in `.codegraph.json`. fast-glob is simpler, the underlying engine is the same |
| fast-glob | node:fs/promises + recursive readdir | Built-in glob support is Node 22+; fast-glob handles patterns, negation, and cross-platform correctly on Node 20 |
| SHA-256 via node:crypto | xxhash or md5 | SHA-256 is built-in (no install), collision-resistant, standard. xxhash is faster but requires a native add-on |
| Store hash in Neo4j File node | External state file (JSON) | Neo4j is the single source of truth. External state file creates two things to keep in sync and complicates Docker volume lifecycle |
| Mark-and-sweep via syncRunId | Track deleted files by diffing filesystem | Diffing requires storing previous file list. syncRunId approach needs nothing extra — it's a Neo4j-native pattern |

**Installation:**
```bash
npm install fast-glob
```
All other additions (node:crypto, node:fs/promises) are Node.js built-ins — no install required.

---

## Architecture Patterns

### Recommended Project Structure (Phase 2 additions)
```
src/
├── cli/
│   ├── index.ts               # add: program.addCommand(makeSyncCommand())
│   │                          #       program.addCommand(makeImpactCommand())
│   └── commands/
│       ├── sync.ts            # SYNC-01/02/03: orchestrate sync pipeline
│       └── impact.ts          # IMPT-01/02/03: query and display
│
├── core/
│   ├── sync/
│   │   ├── pipeline.ts        # syncProject(): orchestrate traverse→parse→write→sweep
│   │   ├── file-hash.ts       # computeHash(content): SHA-256 string
│   │   └── sweeper.ts         # sweepOrphans(syncRunId): DETACH DELETE stale nodes
│   └── impact/
│       └── query.ts           # getImpact(symbol): Cypher traversal + groupBy label
│
└── (Phase 1 files unchanged)
    ├── cli/commands/init.ts
    ├── cli/commands/status.ts
    ├── core/config.ts
    ├── core/parser/ai-parser.ts
    ├── core/parser/schema.ts
    ├── core/graph/writer.ts
    ├── neo4j/client.ts
    ├── neo4j/schema.ts
    ├── docker/manager.ts
    └── types/
```

### Pattern 1: Sync Pipeline (SYNC-01/02/03)
**What:** Traverse all project files, check hash against stored File node, skip unchanged, parse changed, write graph, stamp `syncRunId` on all written nodes, then delete nodes without current `syncRunId`.
**When to use:** Every `codegraph sync` invocation.

```typescript
// src/core/sync/pipeline.ts
import fg from 'fast-glob'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { computeHash } from './file-hash.js'
import { parseFile } from '../parser/ai-parser.js'
import { writeGraph } from '../graph/writer.js'
import { sweepOrphans } from './sweeper.js'
import { getDriver } from '../../neo4j/client.js'
import type { CodeGraphConfig } from '../../types/config.js'

export interface SyncResult {
  scanned: number
  parsed: number
  skipped: number
  deleted: number
  errors: number
}

export async function syncProject(
  config: CodeGraphConfig,
  onProgress?: (file: string) => void
): Promise<SyncResult> {
  const syncRunId = randomUUID()
  const driver = await getDriver()
  const result: SyncResult = { scanned: 0, parsed: 0, skipped: 0, deleted: 0, errors: 0 }

  // Step 1: Discover files using fast-glob
  // config.exclude patterns come from .codegraph.json (e.g., ['node_modules/**', 'dist/**'])
  const files = await fg('**/*', {
    cwd: process.cwd(),
    ignore: config.exclude,
    absolute: true,
    dot: false,         // skip .git, .env etc; main exclusions handled by config.exclude
    onlyFiles: true,
  })
  result.scanned = files.length

  // Step 2: For each file, compute hash and compare to stored File node
  for (const filePath of files) {
    onProgress?.(filePath)
    let content: string
    try {
      content = await readFile(filePath, 'utf-8')
    } catch {
      result.errors++
      continue
    }

    const newHash = computeHash(content)
    const relativePath = filePath.replace(process.cwd() + '/', '')

    // Load stored hash from Neo4j
    const existing = await driver.executeQuery(
      'MATCH (f:File {id: $id}) RETURN f.contentHash AS hash',
      { id: `${relativePath}::file` }
    )
    const storedHash = existing.records[0]?.get('hash') as string | null ?? null

    if (storedHash === newHash) {
      // File unchanged — still stamp syncRunId so it is NOT swept
      await driver.executeQuery(
        'MATCH (f:File {id: $id}) SET f.syncRunId = $syncRunId',
        { id: `${relativePath}::file`, syncRunId }
      )
      result.skipped++
      continue
    }

    // File is new or changed — delete its old nodes before re-parsing
    // (re-parsing may rename or remove symbols; old nodes would be orphaned)
    await driver.executeQuery(
      'MATCH (n) WHERE n.id STARTS WITH $prefix DETACH DELETE n',
      { prefix: `${relativePath}::` }
    )

    // Parse file via AI
    const graphData = await parseFile(relativePath, content)
    if (!graphData) {
      result.errors++
      continue
    }

    // Write nodes and edges, stamp syncRunId on all of them
    await writeGraphWithSyncRunId(graphData, syncRunId, relativePath, newHash, driver)
    result.parsed++
  }

  // Step 3: Sweep orphans — delete all nodes not stamped with this syncRunId
  // These are nodes whose source files were deleted
  result.deleted = await sweepOrphans(syncRunId, driver)

  return result
}
```

**IMPORTANT:** The `writeGraph` function from Phase 1 needs a small extension: it must accept and stamp `syncRunId` and `contentHash` on nodes. See the Code Examples section.

### Pattern 2: File Hash Computation (SYNC-02)
**What:** SHA-256 of file content as hex string. Stored on all nodes written from that file (or on the File node itself for comparison on next run).
**When to use:** Before every AI parse decision.

```typescript
// src/core/sync/file-hash.ts
import { createHash } from 'node:crypto'

/**
 * Compute SHA-256 hash of file content.
 * Returns hex string. Deterministic: same content always produces same hash.
 * Source: Node.js built-in crypto module (no install required).
 */
export function computeHash(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex')
}
```

### Pattern 3: Mark-and-Sweep Orphan Deletion (SYNC-03)
**What:** Two-phase cleanup. Mark: stamp every written node with the current `syncRunId` UUID. Sweep: delete all nodes that lack the current `syncRunId` (meaning their source file was deleted or they were not part of this sync run).
**When to use:** End of every `codegraph sync` after all files are processed.
**Critical:** Sweep must happen AFTER all files have been processed. Running it mid-sync would delete nodes from files not yet visited.

```typescript
// src/core/sync/sweeper.ts
import type { Driver } from 'neo4j-driver'

/**
 * Delete all graph nodes not stamped with the current syncRunId.
 * These are nodes whose source files were deleted since the last sync.
 *
 * Uses DETACH DELETE to remove nodes and all their relationships atomically.
 * Returns the count of deleted nodes.
 */
export async function sweepOrphans(syncRunId: string, driver: Driver): Promise<number> {
  // Count first so we can report how many were deleted
  const countResult = await driver.executeQuery(
    'MATCH (n) WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL RETURN count(n) AS cnt',
    { syncRunId }
  )
  const count = Number(countResult.records[0].get('cnt') as bigint)

  if (count > 0) {
    // Batch delete to avoid transaction size limits
    await driver.executeQuery(
      `MATCH (n)
       WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL
       CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 1000 ROWS`,
      { syncRunId }
    )
  }

  return count
}
```

### Pattern 4: Impact Analysis Cypher Query (IMPT-01/02)
**What:** Variable-length path query from a start node (matched by `qualifiedName` CONTAINS) to all reachable downstream nodes. Single query traverses all relationship types and any number of hops.
**When to use:** Every `codegraph impact <symbol>` invocation.
**Critical:** Use a depth cap (`[*1..10]`) to prevent infinite traversal on graphs with cycles (e.g., mutual imports). The required traversal chain (DBColumn → JSONSchema → Endpoint → Test) is 3 hops, so 10 is a safe upper bound.

```typescript
// src/core/impact/query.ts
import { getDriver } from '../../neo4j/client.js'

export interface ImpactNode {
  id: string
  qualifiedName: string
  label: string
  depth: number
}

export interface ImpactResult {
  symbol: string
  startNodeFound: boolean
  affected: ImpactNode[]
}

/**
 * Find all nodes reachable from the node whose qualifiedName contains the symbol.
 *
 * Cypher strategy:
 * - MATCH start node by qualifiedName CONTAINS (partial match for ergonomic CLI use)
 * - Variable-length traversal [*1..10] across ALL outgoing relationship types
 * - Collect DISTINCT affected nodes to deduplicate paths
 * - Return label and qualifiedName for grouping
 *
 * Source: Neo4j Cypher Manual - Variable-length patterns
 * https://neo4j.com/docs/cypher-manual/current/patterns/variable-length-patterns/
 */
export async function getImpact(symbol: string): Promise<ImpactResult> {
  const driver = await getDriver()

  // First verify the start node exists
  const startResult = await driver.executeQuery(
    'MATCH (n) WHERE n.qualifiedName CONTAINS $symbol RETURN n.id AS id, n.qualifiedName AS name LIMIT 1',
    { symbol }
  )

  if (startResult.records.length === 0) {
    return { symbol, startNodeFound: false, affected: [] }
  }

  const startId = startResult.records[0].get('id') as string

  // Variable-length traversal to collect all downstream affected nodes
  // labels(affected) returns an array; [0] gets the first label
  const impactResult = await driver.executeQuery(
    `MATCH (start {id: $startId})-[*1..10]->(affected)
     WHERE affected.id <> $startId
     WITH DISTINCT affected, length(shortestPath((start)-[*]->(affected))) AS depth
     RETURN
       affected.id AS id,
       affected.qualifiedName AS qualifiedName,
       labels(affected)[0] AS label,
       depth
     ORDER BY depth, label, qualifiedName`,
    { startId }
  )

  const affected: ImpactNode[] = impactResult.records.map(r => ({
    id: r.get('id') as string,
    qualifiedName: r.get('qualifiedName') as string,
    label: r.get('label') as string,
    depth: Number(r.get('depth') as bigint),
  }))

  return { symbol, startNodeFound: true, affected }
}
```

**Note on shortestPath:** Using `shortestPath` for depth calculation inside a `WITH DISTINCT` after the variable-length match gives the minimum path depth to each affected node. This is the most meaningful "distance" for display purposes.

### Pattern 5: Impact Tree Output (IMPT-03)
**What:** Group affected nodes by label, print as indented tree with chalk colors.
**When to use:** `codegraph impact` command action handler.

```typescript
// src/cli/commands/impact.ts (display section)
import chalk from 'chalk'
import type { ImpactResult } from '../../core/impact/query.js'

const LABEL_COLORS: Record<string, (s: string) => string> = {
  Endpoint: chalk.cyan,
  DBColumn: chalk.yellow,
  DBTable: chalk.yellow,
  JSONSchema: chalk.magenta,
  JSONField: chalk.magenta,
  Function: chalk.blue,
  Test: chalk.green,
  Module: chalk.white,
  Service: chalk.red,
  File: chalk.gray,
}

export function printImpactTree(result: ImpactResult): void {
  if (!result.startNodeFound) {
    console.log(chalk.red(`No node found matching: ${result.symbol}`))
    return
  }
  if (result.affected.length === 0) {
    console.log(chalk.green(`No downstream impact found for: ${result.symbol}`))
    return
  }

  console.log('')
  console.log(chalk.bold(`Impact of: ${chalk.white(result.symbol)}`))
  console.log(`${'─'.repeat(40)}`)

  // Group by label
  const grouped = new Map<string, ImpactResult['affected']>()
  for (const node of result.affected) {
    if (!grouped.has(node.label)) grouped.set(node.label, [])
    grouped.get(node.label)!.push(node)
  }

  for (const [label, nodes] of grouped) {
    const colorFn = LABEL_COLORS[label] ?? chalk.white
    console.log(`\n  ${colorFn(label)} (${nodes.length})`)
    for (const node of nodes) {
      console.log(`    ├── ${node.qualifiedName}`)
    }
  }

  console.log('')
  console.log(`Total: ${result.affected.length} affected nodes`)
  console.log('')
}
```

### Pattern 6: Sync Command with Progress (SYNC-01)
**What:** Commander.js action handler that drives the sync pipeline with ora spinner and per-file progress reporting.

```typescript
// src/cli/commands/sync.ts
import { Command } from 'commander'
import ora from 'ora'
import { readConfig } from '../../core/config.js'
import { syncProject } from '../../core/sync/pipeline.js'
import { closeDriver } from '../../neo4j/client.js'

export function makeSyncCommand(): Command {
  return new Command('sync')
    .description('Parse all project files and sync them to the Neo4j graph')
    .action(async () => {
      let config
      try {
        config = await readConfig()
      } catch {
        console.error('CodeGraph not initialized. Run `codegraph init` first.')
        process.exit(1)
      }

      const spinner = ora('Syncing project...').start()
      let currentFile = ''

      try {
        const result = await syncProject(config, (file) => {
          currentFile = file
          spinner.text = `Syncing: ${file.split('/').pop()}`
        })

        spinner.succeed('Sync complete')
        console.log('')
        console.log(`  Scanned: ${result.scanned} files`)
        console.log(`  Parsed:  ${result.parsed} files (AI invocations)`)
        console.log(`  Skipped: ${result.skipped} files (unchanged)`)
        console.log(`  Deleted: ${result.deleted} orphaned nodes`)
        if (result.errors > 0) {
          console.log(`  Errors:  ${result.errors} files failed (check warnings above)`)
        }
        console.log('')
      } catch (err) {
        spinner.fail(`Sync failed at: ${currentFile}`)
        const message = err instanceof Error ? err.message : String(err)
        console.error(`\nError: ${message}`)
        process.exit(1)
      } finally {
        await closeDriver()
      }
    })
}
```

### Anti-Patterns to Avoid
- **Unbounded `[*]` traversal without depth cap:** A cyclic graph (e.g., A imports B imports A) causes infinite path expansion. Always use `[*1..10]` or similar upper bound.
- **Deleting nodes before sweep completion:** Sweeping mid-sync (e.g., after each file) would delete nodes from files not yet visited in this run. Always sweep AFTER all files are processed.
- **Per-node hash instead of per-file hash:** Hashing individual symbols is complex and fragile. Hash the entire file content and re-parse the entire file if any part changes. The AI parser re-extracts all symbols from the file anyway.
- **Storing syncRunId as a separate node:** Store `syncRunId` directly on each node as a property. No extra relationship overhead needed.
- **Deleting existing nodes before re-parsing (without condition):** Only delete nodes for files that CHANGED (hash mismatch). Never delete nodes for unchanged files — they are skipped by design.
- **Reading all files into memory before processing:** Process files one at a time (or in small batches). Loading all files at once on a large codebase causes OOM.
- **No concurrency cap on AI parsing:** Each AI parse is a Claude CLI subprocess. Running 100 in parallel would overwhelm the system. Use sequential processing (or a small concurrency limit like 3-5) for parse phase.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Glob file traversal with ignore patterns | Custom recursive readdir | fast-glob | Handles negation patterns, .dot files, cross-platform path separators; tested on Node 20 |
| File change detection | Git diff, mtime, inotify | SHA-256 content hash (node:crypto) | Content hash is authoritative regardless of mtime, copy, or git operations. mtime is unreliable across machines |
| Graph orphan cleanup | External state file tracking deleted files | syncRunId mark-and-sweep in Neo4j | No external state; self-contained in Neo4j; survives crashes cleanly (incomplete sync just leaves old syncRunId) |
| Impact traversal | BFS in JavaScript | Cypher `[*1..10]` variable-length path | Neo4j traversal engine is optimized for this; Cypher deduplicates paths natively; single round-trip |
| Tree formatting | Custom indent/ascii-tree libraries | chalk + console.log with `├──` | Sufficient for the output depth; no extra dependency; matches existing chalk usage in status command |
| UUID generation | Custom random string | `randomUUID()` from node:crypto | Built-in; RFC 4122 compliant; no install needed |

**Key insight:** Both the sync pipeline and impact analysis have straightforward implementations when you use Neo4j and Node.js built-ins correctly. The temptation to over-engineer (external state files, custom traversal engines, AST-level change detection) adds complexity without benefit.

---

## Common Pitfalls

### Pitfall 1: Unbounded Graph Traversal in Impact Query
**What goes wrong:** `MATCH (start)-[*]->(affected)` on a graph with cyclic imports (A → B → A) expands infinitely. Query never returns, times out, or OOMs Neo4j.
**Why it happens:** Variable-length path syntax with no upper bound `[*]` is equivalent to `[*1..]` — depth 1 to infinity.
**How to avoid:** Always specify an upper bound: `[*1..10]`. The required cross-layer traversal (DBColumn → JSONSchema → Endpoint → Test) is 3 hops. 10 provides safety margin for real-world graphs.
**Warning signs:** `codegraph impact` hangs or Neo4j memory spikes after sync.

### Pitfall 2: syncRunId Sweep Deletes Live Nodes
**What goes wrong:** A crash mid-sync leaves nodes with an incomplete `syncRunId`. On the next run, the old `syncRunId` is different from the new one, and the sweep deletes valid nodes that haven't been re-stamped yet.
**Why it happens:** Sweep runs on nodes without the CURRENT `syncRunId`. If sync crashes after processing 50% of files, the remaining 50% have the OLD `syncRunId` and get swept on the next full run — even though those files still exist.
**How to avoid:** The sweep query correctly re-processes every file on recovery: if hash matches, stamp with new `syncRunId` (skip AI re-parse); if hash mismatches, re-parse and stamp. Recovery is a full scan with mostly skips, not a re-parse. This is acceptable.
**Warning signs:** After a crashed sync, the next run reports more "deleted" than expected.

### Pitfall 3: Fast-glob Absolute vs Relative Path Mismatch
**What goes wrong:** Node IDs are stored as `relativePath::symbolName` (e.g., `src/api/users.ts::getUser`). fast-glob with `absolute: true` returns absolute paths. Using absolute path as node ID prefix causes the sweep to never match stored nodes.
**Why it happens:** `absolute: true` returns `/Users/dev/myproject/src/api/users.ts` but node IDs use `src/api/users.ts`.
**How to avoid:** Always strip the `process.cwd() + '/'` prefix from absolute paths before constructing node IDs: `filePath.replace(process.cwd() + '/', '')`. Or use `absolute: false` and join with `process.cwd()` only for `readFile()`.
**Warning signs:** Every sync reports 100% files as "new" (hash comparison never finds existing nodes).

### Pitfall 4: Deleting All Nodes on First Sync (No syncRunId)
**What goes wrong:** On first sync, no nodes have a `syncRunId` property. The sweep query `WHERE n.syncRunId IS NULL` would delete all newly written nodes on the first run.
**Why it happens:** Sweep query logic `WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL` deletes nodes that were written BEFORE sync (e.g., from a previous version of codegraph that didn't stamp syncRunId).
**How to avoid:** Stamp `syncRunId` on every node during `writeGraph()` in this sync run BEFORE running the sweep. The sweep runs last, after all files are stamped. Nodes written in this run have the current `syncRunId`, so the sweep correctly ignores them.
**Warning signs:** `codegraph sync` reports 0 scanned, 0 parsed, but large "deleted" count — all nodes deleted immediately after writing.

### Pitfall 5: `shortestPath` vs Path Depth in Impact Query
**What goes wrong:** Using `length()` of the matched path `[*1..10]` for "depth" returns the length of the matched path, not the minimum depth (there may be multiple paths to the same node).
**Why it happens:** A node reachable via both 2-hop and 5-hop paths would get different depth values depending on which path Cypher matched first, with no guarantee of consistency.
**How to avoid:** Use `shortestPath()` inside a WITH DISTINCT clause to calculate the canonical minimum depth:
```cypher
WITH DISTINCT affected, length(shortestPath((start)-[*]->(affected))) AS depth
```
This gives consistent, meaningful depth values for tree display.
**Warning signs:** Same node appears at different depth levels on different runs.

### Pitfall 6: AI Parse Concurrency — Claude CLI Resource Exhaustion
**What goes wrong:** Parsing 200 files in parallel creates 200 simultaneous Claude CLI subprocesses. System memory and CPU are saturated; some processes fail; sync reports high error count.
**Why it happens:** `Promise.all(files.map(f => parseFile(f)))` launches all parsers simultaneously with no limit.
**How to avoid:** Process files sequentially in the v1 pipeline. The AI cost per file makes batch parsing the right tradeoff — sequential is safe, and the skip rate (unchanged files) keeps it fast in practice. If concurrency is needed in v2, use a concurrency limiter (e.g., `p-limit` with limit 3).
**Warning signs:** Sync runs fast for the first N files then shows increasing errors; system becomes unresponsive during sync.

---

## Code Examples

Verified patterns from official sources and Node.js built-ins:

### File Hash (SHA-256)
```typescript
// Source: Node.js built-in crypto module
// https://nodejs.org/api/crypto.html
import { createHash } from 'node:crypto'

export function computeHash(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex')
}
```

### fast-glob File Discovery
```typescript
// Source: fast-glob 3.3.3 (CJS, importable from ESM via Node.js default interop)
// https://github.com/mrmlnc/fast-glob
import fg from 'fast-glob'

const files = await fg('**/*', {
  cwd: process.cwd(),
  ignore: ['node_modules/**', 'dist/**', '.git/**'],  // from config.exclude
  absolute: true,    // return full absolute paths for readFile()
  onlyFiles: true,   // skip directories
  dot: false,        // skip .git, .env etc (main exclusions via ignore)
})
// Returns: string[] of absolute file paths
```

### Neo4j: Store Hash on File Node
```typescript
// MERGE File node, then SET contentHash and syncRunId
// Source: neo4j-driver 6.0.1 executeQuery API
// https://neo4j.com/docs/javascript-manual/current/query-simple/
await driver.executeQuery(
  `MERGE (f:File {id: $id})
   SET f.qualifiedName = $path,
       f.contentHash = $hash,
       f.syncRunId = $syncRunId,
       f.updatedAt = $now`,
  {
    id: `${relativePath}::file`,
    path: relativePath,
    hash: computeHash(content),
    syncRunId,
    now: new Date().toISOString(),
  }
)
```

### Neo4j: Stamp syncRunId on Written Nodes
```typescript
// Extend writeGraph() to stamp syncRunId on all written nodes
// This is the "mark" phase of mark-and-sweep
await driver.executeQuery(
  `MERGE (n:${node.label} {id: $id})
   SET n.qualifiedName = $qualifiedName,
       n.syncRunId = $syncRunId,
       n.updatedAt = $now`,
  { id: node.id, qualifiedName: node.qualifiedName, syncRunId, now: new Date().toISOString() }
)
```

### Neo4j: Sweep Orphan Nodes
```typescript
// Source: Neo4j Cypher Manual - DELETE clause
// https://neo4j.com/docs/cypher-manual/current/clauses/delete/
// CALL {} IN TRANSACTIONS avoids large-transaction memory issues
await driver.executeQuery(
  `MATCH (n)
   WHERE n.syncRunId <> $syncRunId OR n.syncRunId IS NULL
   CALL (n) { DETACH DELETE n } IN TRANSACTIONS OF 1000 ROWS`,
  { syncRunId }
)
```

### Neo4j: Impact Query (Variable-Length Traversal)
```typescript
// Source: Neo4j Cypher Manual - Variable-length patterns
// https://neo4j.com/docs/cypher-manual/current/patterns/variable-length-patterns/
const result = await driver.executeQuery(
  `MATCH (start {id: $startId})-[*1..10]->(affected)
   WHERE affected.id <> $startId
   WITH DISTINCT affected, length(shortestPath((start)-[*]->(affected))) AS depth
   RETURN
     affected.id AS id,
     affected.qualifiedName AS qualifiedName,
     labels(affected)[0] AS label,
     depth
   ORDER BY depth, label, qualifiedName`,
  { startId }
)
```

### Neo4j: Find Start Node by Symbol (Partial Name Match)
```typescript
// Use CONTAINS for ergonomic partial matching (e.g., "users.email" matches "src/db/schema.ts::users.email")
const startResult = await driver.executeQuery(
  'MATCH (n) WHERE n.qualifiedName CONTAINS $symbol RETURN n.id AS id LIMIT 1',
  { symbol }
)
```

### Record Value Extraction (neo4j-driver v6)
```typescript
// neo4j-driver returns integers as bigint or Neo4j Integer
// Always convert with Number() before arithmetic or display
const count = Number(result.records[0].get('cnt') as bigint)
// Strings come back as strings, no conversion needed:
const label = result.records[0].get('label') as string
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| mtime-based change detection | Content hash (SHA-256) | Established pattern | mtime is unreliable across copies, git operations, cloud sync. Content hash is authoritative |
| Full re-parse every sync | Hash-based incremental skip | Phase 2 design | 90%+ of files unchanged in a typical edit cycle; incremental sync makes re-sync fast |
| External state file for sync tracking | syncRunId stored in Neo4j on nodes | Phase 2 design | Single source of truth; no file-graph sync problem; crash-safe |
| Breadth-first graph traversal in app code | Cypher variable-length path `[*1..N]` | Graph DB best practice | Neo4j's traversal engine is optimized; deduplication is native; single query round-trip |
| Per-label separate MATCH queries for impact | Single variable-length MATCH with `labels(n)[0]` grouping in JS | Cypher 5 / Neo4j 5+ | One round-trip; correct handling of nodes with multiple labels |

**Deprecated/outdated:**
- `neo4j.session()` / manual session management: neo4j-driver v6 `executeQuery()` handles session lifecycle automatically. Do not use session API directly.
- Storing sync state in `~/.codegraph/`: Defeats the Neo4j single-source-of-truth design. All sync state lives in the graph.

---

## Open Questions

1. **`writeGraph()` API Extension for syncRunId**
   - What we know: Phase 1's `writeGraph(data: GraphData)` does not accept `syncRunId`. Phase 2 needs it to stamp every node.
   - What's unclear: Whether to extend the `writeGraph` signature (`writeGraph(data, syncRunId)`) or wrap it in a sync-aware version in `pipeline.ts`.
   - Recommendation: Extend `writeGraph` to accept an optional `syncRunId?: string` parameter. If provided, SET it on all written nodes. This keeps the writer as the single point of graph writes and doesn't break Phase 1's existing usage.

2. **`CALL {} IN TRANSACTIONS` availability in neo4j-driver v6 `executeQuery`**
   - What we know: `CALL {} IN TRANSACTIONS` was introduced in Neo4j 4.4 and is documented in the current Cypher Manual. The codegraph Neo4j image is `neo4j:community` (latest, currently 2025.x).
   - What's unclear: Whether `executeQuery()` in neo4j-driver v6 supports multi-statement queries with `CALL {} IN TRANSACTIONS`, or if a dedicated session/transaction is required.
   - Recommendation: Test in Wave 0. If `executeQuery()` does not support it, use `driver.session().run()` for the sweep query only. The sweep is a single operation, so a manual session is acceptable there.

3. **Impact Query: `CONTAINS` vs exact match for symbol lookup**
   - What we know: `qualifiedName CONTAINS $symbol` enables partial match ergonomics (user types `users.email`, matches `src/db/schema.ts::users.email`). This is friendly but could match multiple nodes.
   - What's unclear: Whether multiple matches (e.g., `email` matching `users.email` AND `admins.email`) should run impact on all matched nodes or only the first. LIMIT 1 is safe for v1.
   - Recommendation: Use `LIMIT 1` for v1 and warn the user if multiple matches are found. In v2, consider interactive selection.

4. **Concurrency limit for AI parsing**
   - What we know: Sequential parsing (one at a time) is safe. Each Claude CLI subprocess takes 2-10 seconds.
   - What's unclear: Whether users will find sequential sync too slow for large codebases (e.g., 500 files = 15-80 minutes). The skip rate for unchanged files makes re-sync fast, but the initial full sync is slow.
   - Recommendation: Sequential for v1 (safe, simple). Add a `--concurrency N` flag in v2 using `p-limit`.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.0.18 (already installed) |
| Config file | `vitest.config.ts` (exists, `testTimeout: 30000`) |
| Quick run command | `npx vitest run tests/sync.test.ts tests/impact.test.ts -x` |
| Full suite command | `npx vitest run --testTimeout=30000` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| SYNC-01 | `codegraph sync` traverses files, parses, writes to Neo4j | integration | `npx vitest run tests/sync.test.ts -x` | Wave 0 |
| SYNC-02 | Second sync skips unchanged files (hash match, no AI parse invoked) | unit | `npx vitest run tests/sync-incremental.test.ts -x` | Wave 0 |
| SYNC-03 | Deleted file's nodes are removed after re-sync (sweep deletes them) | integration | `npx vitest run tests/sync.test.ts -x` (sweep test case) | Wave 0 |
| IMPT-01 | `codegraph impact symbol` returns non-empty affected list | integration | `npx vitest run tests/impact.test.ts -x` | Wave 0 |
| IMPT-02 | Impact traversal crosses multiple layers (DBColumn → Test in single query) | integration | `npx vitest run tests/impact.test.ts -x` (multi-hop case) | Wave 0 |
| IMPT-03 | Output is grouped by label type and formatted as readable tree | unit | `npx vitest run tests/impact-display.test.ts -x` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run tests/sync-incremental.test.ts tests/impact-display.test.ts -x` (unit tests, <5s)
- **Per wave merge:** `npx vitest run --testTimeout=30000` (full suite including Neo4j integration)
- **Phase gate:** Full suite green + manual `codegraph sync` + `codegraph impact` verified on CodeGraph's own source code before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `tests/sync.test.ts` — covers SYNC-01, SYNC-03: full sync, sweep integration (requires Neo4j)
- [ ] `tests/sync-incremental.test.ts` — covers SYNC-02: hash comparison, skip logic (unit, mock Neo4j driver)
- [ ] `tests/impact.test.ts` — covers IMPT-01, IMPT-02: query traversal (requires Neo4j with test data)
- [ ] `tests/impact-display.test.ts` — covers IMPT-03: printImpactTree() output formatting (unit, no Neo4j)
- [ ] `src/core/sync/file-hash.ts` — SYNC-02 hash function
- [ ] `src/core/sync/sweeper.ts` — SYNC-03 orphan deletion
- [ ] `src/core/sync/pipeline.ts` — SYNC-01/02/03 orchestration
- [ ] `src/core/impact/query.ts` — IMPT-01/02 Cypher traversal

---

## Sources

### Primary (HIGH confidence)
- [Neo4j Cypher Manual: Variable-length patterns](https://neo4j.com/docs/cypher-manual/current/patterns/variable-length-patterns/) — `[*1..N]` syntax, quantified path patterns, depth calculation
- [Neo4j Cypher Manual: DELETE clause](https://neo4j.com/docs/cypher-manual/current/clauses/delete/) — `DETACH DELETE`, `CALL {} IN TRANSACTIONS` batch deletion pattern
- [Neo4j JavaScript Driver Manual: Query the database](https://neo4j.com/docs/javascript-manual/current/query-simple/) — `executeQuery()` API, record access via `record.get()`
- [Node.js crypto documentation](https://nodejs.org/api/crypto.html) — `createHash('sha256')`, `update()`, `digest('hex')`
- Phase 1 implementation in `src/` — `parseFile()`, `writeGraph()`, `getDriver()`, config system all verified working

### Secondary (MEDIUM confidence)
- [fast-glob GitHub README](https://github.com/mrmlnc/fast-glob) — v3.3.3, CJS package, `fg()` async API, `ignore` option, `absolute` option, `onlyFiles` option; CJS importable from ESM confirmed by Node.js ESM/CJS interop rules
- npm registry: `npm show fast-glob version` → 3.3.3, `main: out/index.js`, no `type: module` → CJS
- Phase 1 RESEARCH.md and SUMMARYs — established patterns confirmed implemented

### Tertiary (LOW confidence — validate during implementation)
- `CALL (n) { DETACH DELETE n } IN TRANSACTIONS` syntax compatibility with `executeQuery()` vs session API — research found documentation for the Cypher clause but did not verify the driver API entry point; test in Wave 0
- `shortestPath((start)-[*]->(affected))` inside `WITH DISTINCT` clause — pattern derived from Cypher docs but not verified with a live query; validate with integration test

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — fast-glob 3.3.3 verified on npm, CJS importable from ESM confirmed; Node.js built-ins require no verification
- Sync pipeline pattern: HIGH — SHA-256 via node:crypto is a standard pattern; Neo4j MERGE with property stamping is well-documented; mark-and-sweep is a known DB pattern
- Impact Cypher query: MEDIUM-HIGH — variable-length path syntax verified in official Cypher docs; shortestPath for depth calculation is a MEDIUM confidence detail requiring integration test validation
- Orphan deletion: MEDIUM — `CALL {} IN TRANSACTIONS` inside `executeQuery()` not directly verified; fallback to session API is known to work

**Research date:** 2026-03-09
**Valid until:** 2026-04-09 (30 days — stack is stable; neo4j-driver and Cypher syntax are stable APIs)
