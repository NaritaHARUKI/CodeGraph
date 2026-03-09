# Phase 1: Foundation - Research

**Researched:** 2026-03-09
**Domain:** TypeScript CLI scaffolding, Neo4j Docker lifecycle, Claude CLI subprocess invocation, Zod schema validation, tsup ESM build setup
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Parser invocation:** Invoke Claude via Claude CLI (`claude`) subprocess — no Anthropic SDK, no API key required
- **Claude CLI only:** No fallback to SDK. Users must have Claude Code installed
- **Model:** Use Haiku model for extraction (fast, cheap, sufficient with good prompting)
- **On parse failure:** Skip the file, log a warning, continue with remaining files. No retry logic
- **`codegraph init` UX:** Step-by-step output with spinners and checkmarks for each stage (pulling image, starting container, verifying connection)
- **`codegraph status` UX:** Formatted table/box display with sections for connection info, graph stats, and sync info
- **Colors:** Enabled by default with automatic TTY detection (disable in non-TTY environments)
- **CLI framework:** Commander.js for argument parsing, subcommands, and help generation
- **Docker not installed:** Fail immediately with clear error message and link to Docker install docs. No auto-start, no auto-install
- **Neo4j edition:** Community Edition, latest stable tag (not pinned)
- **Fixed defaults:** Container name `codegraph-neo4j`, Bolt port 7687, HTTP port 7474. Not configurable in v1
- **Data persistence:** Docker named volume (not local directory)
- **Graph schema:** Fixed set of 10 node types and 11 edge types as defined in PROJECT.md — no extensible/custom types
- **Zod validation:** Rejects any output that doesn't match the fixed schema (strict mode, no stripping)
- **Node identity:** Qualified name format `filePath::symbolName` (human-readable, stable across re-parses)
- **Minimal node metadata:** Only qualifiedName and type stored on nodes. No line numbers, file path, or language metadata in v1

### Claude's Discretion
- Spinner library choice (ora, nanospinner, etc.)
- Exact prompt engineering for AI parser extraction
- Docker container health check polling strategy
- `.codegraph.json` internal structure and defaults
- Error message wording and formatting
- Build tooling (tsup config, ESM/CJS strategy)

### Deferred Ideas (OUT OF SCOPE)
- None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| INIT-01 | User can run `codegraph init` to start Neo4j via Docker, generate config, and verify connectivity in one command | dockerode API for container create/start/inspect; health-check polling pattern; Commander.js action handler |
| INIT-02 | User can run `codegraph status` to see Neo4j health, indexed node count, and last sync timestamp | neo4j-driver executeQuery for node counts; Commander.js subcommand; ora/chalk formatted table output |
| INIT-03 | User can configure project settings via `.codegraph.json` (committable, no secrets) | `.codegraph.json` schema design; conf or manual fs writes for config; secrets stored in `~/.codegraph/` not project dir |
| GRPH-01 | Graph supports 10 node types: Service, Module, Endpoint, Function, JSONSchema, JSONField, DBTable, DBColumn, File, Test | Zod enum for node labels; Neo4j constraint per label; MERGE patterns |
| GRPH-02 | Graph supports 11 edge types: CALLS, RETURNS, READS, WRITES, USES_SCHEMA, USES_TABLE, USES_COLUMN, IMPORTS, TESTS, HAS_FIELD, MAPS_TO | Zod enum for edge types; MERGE relationship patterns in Cypher |
| GRPH-03 | All graph writes use idempotent MERGE operations (re-sync never duplicates nodes) | neo4j-driver executeQuery with MERGE; uniqueness constraints backed by index |
| SYNC-04 | AI parser extracts structured graph data (nodes and edges) from any language/framework using Claude structured outputs | Claude CLI `-p --model haiku --output-format json` subprocess; `--json-schema` flag for schema-constrained output; `stdio: ['inherit', 'pipe', 'pipe']` workaround for Node.js spawn; Zod strict validation before DB write |
</phase_requirements>

---

## Summary

Phase 1 establishes the full foundation: project scaffolding (TypeScript + tsup build), Docker-managed Neo4j lifecycle (`codegraph init`), the graph schema (10 node types, 11 edge types, constraints, and indexes), and the AI parser that invokes Claude CLI as a subprocess to extract structured graph output validated by Zod. The phase ends when a determinism test passes — the same file parsed twice produces identical output.

This is a greenfield project. Every pattern established here becomes the template all subsequent phases build on. The highest-risk items are (1) the Claude CLI subprocess invocation pattern in Node.js — there is a known spawn issue requiring a specific `stdio` configuration — and (2) the tsup build setup for the ESM/CJS decision, which is forced by chalk@5's ESM-only constraint. Both are well-understood and have clear resolutions documented below.

The key Phase 1 decisions that need precise implementation guidance: Claude CLI is invoked via `claude -p --model haiku --output-format json --json-schema '...'`, Node.js spawn requires `stdio: ['inherit', 'pipe', 'pipe']` (not the default full pipe), tsup should use `format: ['esm']` with `"type": "module"` in package.json to make chalk@5 work cleanly, and Neo4j constraints must be created with `CREATE CONSTRAINT IF NOT EXISTS` at init time to make MERGE index-backed.

**Primary recommendation:** Use ESM-only output (tsup `format: ['esm']`), invoke Claude CLI with `execa` using `stdio: 'inherit'` for stdin, and write the Zod schema and Neo4j constraints in the same Wave as the project scaffold — before any parsing code is written.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| TypeScript | 5.9.3 | Language | strict mode, ES2022+, full neo4j-driver type support |
| Node.js | 20 LTS | Runtime | Meets neo4j-driver Node 18+ requirement; active LTS until 2026-04-30 |
| Commander.js | 14.0.3 | CLI routing | 25ms startup (vs oclif 70-100ms); zero deps; first-class TS types; standard for codegraph scale |
| neo4j-driver | 6.0.1 | Neo4j Bolt client | Official SDK; built-in TS types; v6 stable API; supports Neo4j 5.x and 2025.x |
| Zod | 4.3.6 | Schema validation | 14x faster than v3; `z.strictObject()` for no-stripping validation; peer dep of MCP SDK |
| tsup | 8.5.1 | Build/bundle | esbuild-backed; ESM output + shebang banner; bin entrypoint injection |
| dockerode | 4.0.9 | Docker container lifecycle | Speaks Docker Remote API over Unix socket; no PATH dependency on docker binary |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| ora | 9.3.0 | CLI spinner | All long-running operations in `codegraph init` and parsing stages; auto-disables in non-TTY |
| chalk | 5.6.2 | Terminal color | Status output, error messages; ESM-only — compatible when using ESM output format |
| execa | 9.6.1 | Claude CLI subprocess | Typed, promise-based child process; handles `stdio` configuration for Claude CLI spawn |
| tsx | 4.21.0 | TypeScript dev execution | `tsx src/cli/index.ts` in development; never bundled into production |
| vitest | 4.0.18 | Testing | Native TS; `--testTimeout=30000` for Neo4j integration tests; determinism test harness |
| @types/node | 25.3.5 | Node.js types | fs, path, process, child_process |
| @types/dockerode | 3.3.x | dockerode types | TypeScript types for Docker Remote API objects |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| ESM output only | Dual CJS/ESM | Dual output resolves chalk@5 concern but adds package.json complexity and publint validation burden. ESM-only is simpler for a CLI tool distributed via npm global install |
| execa | child_process.spawn | execa is typed, promise-based, and handles the stdio configuration more cleanly; child_process is viable as a fallback |
| dockerode | execa + docker CLI | dockerode speaks the API directly without requiring docker binary on PATH; useful when users have Docker Desktop that may not put binary in PATH |
| ora | nanospinner | Both work; ora has more TypeScript-first documentation and is verified ESM-compatible |

**Installation:**
```bash
# Core runtime
npm install commander neo4j-driver zod dockerode execa chalk ora

# Dev dependencies
npm install -D typescript tsx tsup vitest @types/node @types/dockerode
```

---

## Architecture Patterns

### Recommended Project Structure
```
src/
├── cli/
│   ├── index.ts          # bin entry: Commander.js setup, process.exit on error
│   └── commands/
│       ├── init.ts       # INIT-01: docker + neo4j + schema + config
│       └── status.ts     # INIT-02: neo4j health + node count + sync info
│
├── core/
│   ├── config.ts         # INIT-03: read/write .codegraph.json
│   ├── parser/
│   │   ├── ai-parser.ts  # SYNC-04: claude CLI subprocess invocation
│   │   └── schema.ts     # GRPH-01/02: Zod schema for graph extraction output
│   └── graph/
│       └── writer.ts     # GRPH-03: MERGE node/edge patterns
│
├── neo4j/
│   ├── client.ts         # driver singleton, verifyConnectivity
│   └── schema.ts         # GRPH-01/02/03: CREATE CONSTRAINT IF NOT EXISTS at init
│
├── docker/
│   └── manager.ts        # dockerode: create, start, inspect, health poll
│
└── types/
    ├── graph.ts           # Node, Edge, GraphData types (from Zod inference)
    └── config.ts          # CodeGraphConfig shape
```

### Pattern 1: Commander.js Subcommand with Spinner
**What:** Each command is a thin action handler. Business logic is in `core/`. Spinners wrap each async stage.
**When to use:** Every command that has multiple observable stages (init has 4+).

```typescript
// src/cli/commands/init.ts
import { Command } from 'commander';
import ora from 'ora';
import { checkDocker, startNeo4j, waitForNeo4j } from '../../docker/manager.js';
import { initSchema } from '../../neo4j/schema.js';
import { writeConfig } from '../../core/config.js';

export function makeInitCommand(): Command {
  return new Command('init')
    .description('Initialize CodeGraph: start Neo4j via Docker and verify connectivity')
    .action(async () => {
      // Stage 1: Docker check
      const dockerSpinner = ora('Checking Docker...').start();
      try {
        await checkDocker();
        dockerSpinner.succeed('Docker is running');
      } catch {
        dockerSpinner.fail('Docker is not running or not installed');
        console.error('Install Docker: https://docs.docker.com/get-docker/');
        process.exit(1);
      }

      // Stage 2: Neo4j container
      const neo4jSpinner = ora('Starting Neo4j container...').start();
      await startNeo4j();
      neo4jSpinner.succeed('Neo4j container started');

      // Stage 3: Health check
      const healthSpinner = ora('Waiting for Neo4j to be ready...').start();
      await waitForNeo4j();
      healthSpinner.succeed('Neo4j is ready');

      // Stage 4: Schema init
      const schemaSpinner = ora('Initializing graph schema...').start();
      await initSchema();
      schemaSpinner.succeed('Graph schema initialized');

      // Stage 5: Config
      await writeConfig();
      console.log('\nCodeGraph initialized. Run `codegraph sync` to index your project.');
    });
}
```

### Pattern 2: Claude CLI Subprocess with `--json-schema`
**What:** Invoke `claude -p` with `--output-format json` and `--json-schema` for constrained output. Use `execa` with `stdio: ['inherit', 'pipe', 'pipe']` to avoid the Node.js hang issue.
**When to use:** Every AI parser invocation (SYNC-04).
**Critical:** The `--json-schema` flag enforces JSON Schema-constrained output. The `stdio` configuration with stdin as `inherit` (not `pipe`) is required — using default `pipe` for all three causes Claude CLI to hang indefinitely in Node.js.

```typescript
// src/core/parser/ai-parser.ts
import { execa } from 'execa';
import { zodToJsonSchema } from 'zod-to-json-schema';  // or hand-roll the JSON Schema
import { GraphExtractionSchema } from './schema.js';
import type { GraphData } from '../../types/graph.js';

const SCHEMA_JSON = JSON.stringify(zodToJsonSchema(GraphExtractionSchema));

export async function parseFile(
  filePath: string,
  fileContent: string
): Promise<GraphData | null> {
  const prompt = buildPrompt(filePath, fileContent);

  try {
    const result = await execa(
      'claude',
      [
        '-p', prompt,
        '--model', 'haiku',
        '--output-format', 'json',
        '--json-schema', SCHEMA_JSON,
        '--no-session-persistence',   // don't pollute session history
        '--max-turns', '1',           // single-shot extraction, no agentic turns
      ],
      {
        stdio: ['inherit', 'pipe', 'pipe'],  // CRITICAL: stdin must be inherit, not pipe
      }
    );

    const parsed = GraphExtractionSchema.safeParse(JSON.parse(result.stdout));
    if (!parsed.success) {
      console.warn(`[parser] Zod validation failed for ${filePath}:`, parsed.error.message);
      return null;  // skip and warn per CONTEXT.md decision
    }
    return parsed.data;
  } catch (err) {
    console.warn(`[parser] Claude CLI invocation failed for ${filePath}:`, err);
    return null;  // skip and warn, no retry
  }
}

function buildPrompt(filePath: string, content: string): string {
  return [
    `Extract a code dependency graph from this source file.`,
    `File: ${filePath}`,
    ``,
    `Rules:`,
    `- Use the exact identifier as it appears in source code. Never rename or normalize.`,
    `- Node ID format: filePath::symbolName (e.g., "src/api/users.ts::getUser")`,
    `- Only extract the node types and edge types defined in the schema.`,
    `- Omit nodes or edges you are not confident about.`,
    ``,
    `\`\`\``,
    content,
    `\`\`\``,
  ].join('\n');
}
```

### Pattern 3: Zod Strict Schema for Graph Extraction
**What:** `z.strictObject()` rejects unknown keys (no stripping). This is the "strict mode, no stripping" decision from CONTEXT.md.
**When to use:** GRPH-01, GRPH-02, SYNC-04 — the single source of truth for valid node/edge types.

```typescript
// src/core/parser/schema.ts
import { z } from 'zod';

const NODE_LABELS = [
  'Service', 'Module', 'Endpoint', 'Function',
  'JSONSchema', 'JSONField', 'DBTable', 'DBColumn', 'File', 'Test'
] as const;

const EDGE_TYPES = [
  'CALLS', 'RETURNS', 'READS', 'WRITES',
  'USES_SCHEMA', 'USES_TABLE', 'USES_COLUMN',
  'IMPORTS', 'TESTS', 'HAS_FIELD', 'MAPS_TO'
] as const;

// Node identity: "filePath::symbolName" — stable across re-parses (CONTEXT.md decision)
const NodeSchema = z.strictObject({
  id: z.string().regex(/^.+::.+$/, 'Must be filePath::symbolName format'),
  label: z.enum(NODE_LABELS),
  qualifiedName: z.string(),  // only stored property in v1 (CONTEXT.md: minimal metadata)
});

const EdgeSchema = z.strictObject({
  fromId: z.string(),
  toId: z.string(),
  type: z.enum(EDGE_TYPES),
});

export const GraphExtractionSchema = z.strictObject({
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
});

export type GraphData = z.infer<typeof GraphExtractionSchema>;
export type GraphNode = z.infer<typeof NodeSchema>;
export type GraphEdge = z.infer<typeof EdgeSchema>;
export { NODE_LABELS, EDGE_TYPES };
```

### Pattern 4: dockerode Container Lifecycle
**What:** Use dockerode to create/start Neo4j container with named volume and poll `container.inspect()` until health is confirmed.
**When to use:** `codegraph init` (INIT-01).

```typescript
// src/docker/manager.ts
import Dockerode from 'dockerode';

const docker = new Dockerode();  // uses /var/run/docker.sock by default

const CONTAINER_NAME = 'codegraph-neo4j';
const NEO4J_IMAGE = 'neo4j:community';  // latest stable community (not pinned per CONTEXT.md)
const NEO4J_BOLT_PORT = 7687;
const NEO4J_HTTP_PORT = 7474;

export async function checkDocker(): Promise<void> {
  await docker.ping();  // throws if Docker daemon is not running
}

export async function startNeo4j(): Promise<void> {
  // Check if container already exists
  const existing = await getContainer();
  if (existing) {
    const info = await existing.inspect();
    if (!info.State.Running) {
      await existing.start();
    }
    return;
  }

  // Create new container
  const container = await docker.createContainer({
    Image: NEO4J_IMAGE,
    name: CONTAINER_NAME,
    Env: [
      'NEO4J_AUTH=neo4j/codegraph-local',  // password stored in ~/.codegraph/config
      'NEO4J_server_memory_heap_max__size=1G',
      'NEO4J_dbms_memory_pagecache_size=512M',
    ],
    HostConfig: {
      PortBindings: {
        '7687/tcp': [{ HostPort: String(NEO4J_BOLT_PORT) }],
        '7474/tcp': [{ HostPort: String(NEO4J_HTTP_PORT) }],
      },
      Binds: [],
      // Named volume — Docker manages location (CONTEXT.md: named volume, not local dir)
    },
    Volumes: { '/data': {} },
  });

  // Attach named volume after creation via docker API
  await docker.createVolume({ Name: 'codegraph-neo4j-data' });
  await container.start();
}

async function getContainer(): Promise<Dockerode.Container | null> {
  try {
    const c = docker.getContainer(CONTAINER_NAME);
    await c.inspect();  // throws 404 if not found
    return c;
  } catch {
    return null;
  }
}

export async function waitForNeo4j(maxAttempts = 30, intervalMs = 2000): Promise<void> {
  // Poll bolt port directly — more reliable than health status
  const neo4j = await import('neo4j-driver');
  const driver = neo4j.default.driver(
    'bolt://localhost:7687',
    neo4j.default.auth.basic('neo4j', 'codegraph-local')
  );

  for (let i = 0; i < maxAttempts; i++) {
    try {
      await driver.verifyConnectivity();
      await driver.close();
      return;
    } catch {
      await new Promise(r => setTimeout(r, intervalMs));
    }
  }

  await driver.close();
  throw new Error('Neo4j did not become ready within the expected time');
}
```

### Pattern 5: Neo4j Schema Initialization (Constraints + Indexes)
**What:** Run idempotent `CREATE CONSTRAINT IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` at init time so MERGE operations are index-backed.
**When to use:** End of `codegraph init`, before any parsing.
**Critical:** Without constraints, MERGE on `id` requires a full node scan — slow at scale.

```typescript
// src/neo4j/schema.ts
import { driver as getDriver } from './client.js';

const NODE_LABELS = [
  'Service', 'Module', 'Endpoint', 'Function',
  'JSONSchema', 'JSONField', 'DBTable', 'DBColumn', 'File', 'Test',
] as const;

export async function initSchema(): Promise<void> {
  const driver = getDriver();

  // Create uniqueness constraint on id for each node label
  // This backs MERGE (n:Label {id: $id}) with an index automatically
  for (const label of NODE_LABELS) {
    await driver.executeQuery(
      `CREATE CONSTRAINT IF NOT EXISTS FOR (n:${label}) REQUIRE n.id IS UNIQUE`
    );
  }

  // Index on qualifiedName for human-readable lookups
  for (const label of NODE_LABELS) {
    await driver.executeQuery(
      `CREATE INDEX IF NOT EXISTS FOR (n:${label}) ON (n.qualifiedName)`
    );
  }
}
```

### Pattern 6: MERGE Node/Edge (GRPH-03)
**What:** All writes use `MERGE` on stable `id`. Edges are merged on `(from)-[r:TYPE]->(to)`. Never use `CREATE`.

```typescript
// src/core/graph/writer.ts
import { driver as getDriver } from '../../neo4j/client.js';
import type { GraphData } from '../../types/graph.js';

export async function writeGraph(data: GraphData, sourceFile: string): Promise<void> {
  const driver = getDriver();

  // Write nodes
  for (const node of data.nodes) {
    await driver.executeQuery(
      `MERGE (n:${node.label} {id: $id})
       SET n.qualifiedName = $qualifiedName,
           n.updatedAt = $now`,
      {
        id: node.id,
        qualifiedName: node.qualifiedName,
        now: new Date().toISOString(),
      }
    );
  }

  // Write edges
  for (const edge of data.edges) {
    await driver.executeQuery(
      `MATCH (from {id: $fromId}), (to {id: $toId})
       MERGE (from)-[r:${edge.type}]->(to)
       SET r.updatedAt = $now`,
      {
        fromId: edge.fromId,
        toId: edge.toId,
        now: new Date().toISOString(),
      }
    );
  }
}
```

### Pattern 7: tsup ESM-Only Build Configuration
**What:** ESM-only output with `#!/usr/bin/env node` shebang banner. Enables chalk@5. Requires `"type": "module"` in package.json.
**When to use:** Phase 1 build setup — establish once, use throughout all phases.

```typescript
// tsup.config.ts
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli/index.ts'],
  format: ['esm'],          // ESM only — chalk@5 is pure ESM; CJS would need chalk@4
  banner: { js: '#!/usr/bin/env node' },  // shebang injected at top of bin
  clean: true,
  dts: false,               // d.ts not needed for a CLI bin
  target: 'node20',
});
```

```json
// package.json (relevant fields)
{
  "name": "codegraph",
  "type": "module",
  "bin": { "codegraph": "./dist/index.js" },
  "exports": { ".": "./dist/index.js" },
  "engines": { "node": ">=20" }
}
```

### Pattern 8: `.codegraph.json` Structure (INIT-03)
**What:** Committable project config. No secrets. Fixed defaults in v1. Secrets (password) stored in `~/.codegraph/credentials.json`.

```typescript
// types/config.ts
export interface CodeGraphConfig {
  version: '1';
  neo4j: {
    uri: string;      // "bolt://localhost:7687"  — not a secret
    user: string;     // "neo4j"                   — not a secret
    database: string; // "neo4j"
  };
  exclude: string[];  // default: [".git/**", "node_modules/**", "dist/**", "*.env"]
}

// Default config written at init:
const DEFAULT_CONFIG: CodeGraphConfig = {
  version: '1',
  neo4j: { uri: 'bolt://localhost:7687', user: 'neo4j', database: 'neo4j' },
  exclude: ['.git/**', 'node_modules/**', 'dist/**', '**/*.env', '**/*.pem', '**/*.key'],
};
```

### Anti-Patterns to Avoid
- **Default `stdio: 'pipe'` for Claude CLI spawn:** Claude Code hangs when all three stdio streams are piped from Node.js. Always use `stdio: ['inherit', 'pipe', 'pipe']`.
- **`z.object()` instead of `z.strictObject()`:** Default `z.object()` strips unknown keys silently. CONTEXT.md requires strict mode — unknown keys must be rejected, not stripped.
- **`CREATE` instead of `MERGE`:** Duplicate nodes on every re-parse. Always MERGE.
- **No constraint before MERGE:** Without a uniqueness constraint, MERGE does a full node scan. Create constraints at init before any writes.
- **Pinned Neo4j image tag:** CONTEXT.md decision: use `neo4j:community` (latest community), not a pinned version tag.
- **Local directory volume for Neo4j data:** CONTEXT.md decision: named Docker volume only, not `./data:/data`.
- **Secrets in `.codegraph.json`:** Neo4j password must go to `~/.codegraph/credentials.json`, not the committable config file.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| CLI argument parsing | Custom argv parser | Commander.js | Handles help, version, subcommand routing, TypeScript types |
| CLI spinners | Custom TTY detection + cursor manipulation | ora | TTY detection, stream multiplexing, and cleanup on SIGINT already handled |
| Terminal colors with TTY detection | Manual `process.stdout.isTTY` checks | chalk | chalk.level auto-detects terminal color capability and CI environments |
| Docker container management | shell exec `docker run` | dockerode | API-level control; no PATH dependency; handles auth errors, pull progress |
| TypeScript bundling with shebang | Custom esbuild pipeline | tsup | Handles ESM/CJS, shebang banner, clean output, dts — zero config for 95% of cases |
| Schema validation with inference | Manual type narrowing | Zod | safeParse, discriminated unions, and z.infer eliminate type duplication |
| Subprocess execution | Raw `child_process.spawn` | execa | Typed, promise-based, cross-platform; handles stdio configuration and error propagation |

**Key insight:** All seven "don't hand-roll" items have real edge cases that production-quality libraries handle correctly. For a greenfield CLI, every custom implementation in this list will have at least one bug that takes debugging time away from graph functionality.

---

## Common Pitfalls

### Pitfall 1: Claude CLI Hangs When Spawned from Node.js
**What goes wrong:** `execa('claude', ['...'])` or `spawn('claude', ['...'])` with default `stdio: 'pipe'` hangs indefinitely. The process never exits or produces output.
**Why it happens:** Claude Code has specific stdin behavior expectations. When all three stdio streams are piped, it enters an interactive-wait mode rather than non-interactive print mode.
**How to avoid:** Always use `stdio: ['inherit', 'pipe', 'pipe']` — inherit for stdin, pipe for stdout and stderr. Verified workaround from official GitHub issue #771.
**Warning signs:** `codegraph sync` hangs without producing output; `await execa(...)` promise never resolves.

### Pitfall 2: chalk@5 `ERR_REQUIRE_ESM` in CJS Output
**What goes wrong:** tsup builds CJS output, chalk@5 throws `ERR_REQUIRE_ESM` at runtime when the bin is executed.
**Why it happens:** chalk@5 is pure ESM — it cannot be `require()`d in a CJS module.
**How to avoid:** Set `format: ['esm']` in tsup.config.ts and add `"type": "module"` to package.json. This resolves chalk@5 compatibility completely. Confirmed in STATE.md as a known risk.
**Warning signs:** `codegraph init` crashes on first invocation with `ERR_REQUIRE_ESM` referencing chalk.

### Pitfall 3: MERGE Full-Table Scan Without Constraints
**What goes wrong:** `MERGE (n:Endpoint {id: $id})` runs but performance degrades severely as node count grows. The merge requires scanning all Endpoint nodes because there is no index.
**Why it happens:** Neo4j requires an explicit uniqueness constraint (or index) to use index-backed MERGE. Without it, MERGE performs a full label scan.
**How to avoid:** Run `CREATE CONSTRAINT IF NOT EXISTS FOR (n:Endpoint) REQUIRE n.id IS UNIQUE` during `codegraph init` for all 10 node labels. `initSchema()` must run before any parse/write operations.
**Warning signs:** `codegraph sync` is fast on 100 nodes but exponentially slower at 1,000+.

### Pitfall 4: Neo4j Data Lost on Container Restart
**What goes wrong:** User syncs their codebase (10+ minutes of parsing), restarts Docker or their machine, all graph data is gone.
**Why it happens:** Neo4j stores data at `/data` inside the container. Without a persistent volume, data is ephemeral.
**How to avoid:** `codegraph init` must create a named Docker volume (`codegraph-neo4j-data`) and mount it to `/data` in the container. Verify data persistence by checking for a sentinel node after container restart.
**Warning signs:** `codegraph sync` always reports 100% new nodes even on unchanged codebases.

### Pitfall 5: AI Parser Non-Determinism Corrupts Graph
**What goes wrong:** Same file parsed twice produces different node IDs or edge types. Graph accumulates duplicate nodes. Impact analysis returns inconsistent results.
**Why it happens:** LLM temperature > 0 introduces stochastic output variance. Even small temperature causes different tokenization paths.
**How to avoid:** The `--json-schema` flag in Claude CLI constrains output to valid JSON Schema format, reducing variance. The Zod `z.strictObject()` schema rejects non-conforming output before any DB write. A determinism test (parse same file twice, assert identical output) must pass before Phase 1 is complete.
**Warning signs:** Neo4j node count grows on every `codegraph sync` without new files being added.

### Pitfall 6: Docker Daemon Not Running vs Not Installed
**What goes wrong:** Both conditions produce similar errors from dockerode but require different user guidance.
**Why it happens:** `docker.ping()` throws an ENOENT when Docker socket doesn't exist (not installed) vs ECONNREFUSED when daemon is down.
**How to avoid:** Catch the error and inspect its code. ENOENT → "Docker is not installed. Install from https://docs.docker.com/get-docker/". ECONNREFUSED → "Docker is installed but not running. Start Docker Desktop or the Docker daemon."
**Warning signs:** Generic "Docker error" messages that don't tell users what action to take.

---

## Code Examples

### Commander.js Main Entry Point
```typescript
// src/cli/index.ts
import { Command } from 'commander';
import { makeInitCommand } from './commands/init.js';
import { makeStatusCommand } from './commands/status.js';

const program = new Command();

program
  .name('codegraph')
  .description('AI-native code dependency graph for impact analysis')
  .version('0.1.0');

program.addCommand(makeInitCommand());
program.addCommand(makeStatusCommand());

program.parseAsync(process.argv).catch((err) => {
  console.error(err.message);
  process.exit(1);
});
```

### neo4j-driver Client Singleton
```typescript
// src/neo4j/client.ts
import neo4j, { Driver } from 'neo4j-driver';

let _driver: Driver | null = null;

export function getDriver(): Driver {
  if (!_driver) {
    const config = readConfig();  // from .codegraph.json + ~/.codegraph/credentials.json
    _driver = neo4j.driver(config.neo4j.uri, neo4j.auth.basic(config.neo4j.user, getPassword()));
  }
  return _driver;
}

export async function closeDriver(): Promise<void> {
  if (_driver) {
    await _driver.close();
    _driver = null;
  }
}
```

### Status Command Table Output (INIT-02)
```typescript
// src/cli/commands/status.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { getDriver } from '../../neo4j/client.js';
import { readConfig } from '../../core/config.js';

export function makeStatusCommand(): Command {
  return new Command('status')
    .description('Show Neo4j health, indexed node count, and sync status')
    .action(async () => {
      const config = readConfig();
      const driver = getDriver();

      try {
        await driver.verifyConnectivity();
        const { records } = await driver.executeQuery('MATCH (n) RETURN count(n) AS total');
        const nodeCount = records[0].get('total').toInt();

        console.log(chalk.bold('\nCodeGraph Status'));
        console.log('────────────────────────────────');
        console.log(`  ${chalk.green('●')} Neo4j: ${chalk.green('Connected')}`);
        console.log(`  URI:   ${config.neo4j.uri}`);
        console.log(`  Nodes: ${nodeCount.toLocaleString()}`);
        console.log(`  Sync:  Not synced yet`);  // will be populated in Phase 2
        console.log('────────────────────────────────\n');
      } catch {
        console.log(`  ${chalk.red('●')} Neo4j: ${chalk.red('Disconnected')}`);
        console.log('  Run `codegraph init` to start Neo4j.');
        process.exit(1);
      }
    });
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| ts-node for TypeScript execution | tsx (4.21.0) | 2023-2024 | 3-5x faster; correct ESM handling; no tsconfig fiddling |
| Jest for TypeScript testing | vitest (4.x) | 2023-2024 | Native TS; no @types/jest; faster than Jest with esbuild |
| `@anthropic-ai/sdk` for AI parsing | Claude CLI subprocess (`claude -p`) | Phase 1 decision | No API key required; users run inside Claude Code environment |
| CJS output as default | ESM-only output | chalk@5 forced this in 2023 | Simpler package.json; `"type": "module"` aligned with Node.js direction |
| `docker.run()` ad-hoc commands | dockerode programmatic API | Established pattern | No shell PATH dependency; better error handling |
| SSE transport for MCP | StdioServerTransport | MCP spec 2024 | SSE deprecated; stdio is the correct Claude Code local transport |

**Deprecated/outdated:**
- `ts-node`: Deprecated in favor of tsx. Do not use.
- chalk@4 for CJS: Only needed if CJS output is required. ESM-only output makes chalk@5 the correct choice.
- `@types/neo4j` (unofficial): Conflicts with neo4j-driver's built-in types. Never install.
- `neo4j.session()` / manual session management: Modern neo4j-driver v6 prefers `driver.executeQuery()` which handles session lifecycle automatically.

---

## Open Questions

1. **`zod-to-json-schema` package needed for `--json-schema` flag?**
   - What we know: `--json-schema` accepts a JSON Schema string. Zod v4 has a built-in `z.toJSONSchema()` method (new in v4) that may eliminate the `zod-to-json-schema` dependency.
   - What's unclear: Whether Zod v4's built-in JSON Schema output is compatible with what Claude CLI's `--json-schema` flag accepts.
   - Recommendation: Try `z.toJSONSchema(GraphExtractionSchema)` first; fall back to `zod-to-json-schema` package if format is incompatible. Test in Wave 0 before implementing parser.

2. **Named volume binding with dockerode createContainer**
   - What we know: dockerode's `HostConfig.Binds` uses string syntax `"volumeName:/path"`. Named volumes (not bind mounts) use `"name:/path"` syntax.
   - What's unclear: Whether the exact syntax `'codegraph-neo4j-data:/data'` in Binds works without pre-creating the volume, or if `docker.createVolume()` must be called first.
   - Recommendation: Pre-create the volume with `docker.createVolume({ Name: 'codegraph-neo4j-data' })` before `createContainer` and use `Binds: ['codegraph-neo4j-data:/data']`.

3. **Claude CLI `--max-turns 1` vs `--max-turns` omitted**
   - What we know: `--max-turns` limits agentic turns. For single-shot extraction, `--max-turns 1` prevents Claude from taking tool actions.
   - What's unclear: Whether `--max-turns 1` with `--output-format json` returns the AI response or an error if Claude tries to use a tool.
   - Recommendation: Include `--max-turns 1` and `--tools ""` (disable all tools) for parser invocations to ensure pure text extraction mode.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.0.18 |
| Config file | `vitest.config.ts` — Wave 0 gap |
| Quick run command | `npx vitest run --reporter=verbose` |
| Full suite command | `npx vitest run --testTimeout=30000` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| INIT-01 | `codegraph init` starts Neo4j, writes config, verifies connectivity | integration | `npx vitest run tests/init.test.ts -x` | Wave 0 |
| INIT-02 | `codegraph status` shows connected/disconnected with node count | unit | `npx vitest run tests/status.test.ts -x` | Wave 0 |
| INIT-03 | `.codegraph.json` is written with correct defaults, no secrets | unit | `npx vitest run tests/config.test.ts -x` | Wave 0 |
| GRPH-01 | Zod schema accepts all 10 node label values, rejects unknown | unit | `npx vitest run tests/schema.test.ts -x` | Wave 0 |
| GRPH-02 | Zod schema accepts all 11 edge type values, rejects unknown | unit | `npx vitest run tests/schema.test.ts -x` | Wave 0 |
| GRPH-03 | MERGE on same id twice produces exactly 1 node in Neo4j | integration | `npx vitest run tests/writer.test.ts -x` | Wave 0 |
| SYNC-04 | AI parser on a sample file returns valid GraphData (passes Zod) and is deterministic (two runs = identical output) | integration | `npx vitest run tests/ai-parser.test.ts -x` | Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run tests/schema.test.ts tests/config.test.ts -x` (unit tests only, <5s)
- **Per wave merge:** `npx vitest run --testTimeout=30000` (full suite including Neo4j integration)
- **Phase gate:** Full suite green + determinism test passes before Phase 2 begins

### Wave 0 Gaps
- [ ] `vitest.config.ts` — framework configuration
- [ ] `tests/schema.test.ts` — GRPH-01, GRPH-02: Zod enum validation
- [ ] `tests/config.test.ts` — INIT-03: config read/write, no-secrets assertion
- [ ] `tests/status.test.ts` — INIT-02: status command with mocked driver
- [ ] `tests/init.test.ts` — INIT-01: init command integration (requires Docker)
- [ ] `tests/writer.test.ts` — GRPH-03: MERGE idempotency (requires Neo4j)
- [ ] `tests/ai-parser.test.ts` — SYNC-04: parser output validation + determinism check
- [ ] Framework install: `npm install -D vitest @types/node` — no vitest detected in project

---

## Sources

### Primary (HIGH confidence)
- [Claude Code CLI Reference](https://code.claude.com/docs/en/cli-reference) — `-p`, `--output-format json`, `--json-schema`, `--model`, `--max-turns` flags verified
- Neo4j JavaScript Driver Manual (neo4j.com/docs/javascript-manual/current/) — `executeQuery`, `verifyConnectivity`, MERGE patterns, constraint syntax
- Neo4j Docker Operations Manual (neo4j.com/docs/operations-manual/current/docker/introduction/) — named volume mount, NEO4J_AUTH, memory env vars; current image tag verified as `neo4j:2026.02.2` (community = `neo4j:community`)
- [Dockerode GitHub README](https://github.com/apocas/dockerode) — `createContainer`, `start`, `inspect`, `State.Running`, `State.Health.Status`
- Project's own prior research: `.planning/research/STACK.md`, `ARCHITECTURE.md`, `PITFALLS.md` — HIGH confidence (verified against npm registry 2026-03-09)

### Secondary (MEDIUM confidence)
- [GitHub Issue #771: Claude Code can't be spawned from Node.js](https://github.com/anthropics/claude-code/issues/771) — `stdio: ['inherit', 'pipe', 'pipe']` workaround; issue closed/completed; verified as the correct fix
- [Zod v4 docs (zod.dev)](https://zod.dev/) — `z.strictObject()` behavior, `.safeParse()`, `z.enum()` patterns
- tsup documentation and community sources — `format: ['esm']`, `banner.js` shebang, `"type": "module"` requirement

### Tertiary (LOW confidence — validate during implementation)
- Zod v4 built-in `z.toJSONSchema()` for `--json-schema` flag compatibility: mentioned in research but not directly tested
- Named volume binding syntax in dockerode `Binds` array: pattern inferred from Docker API docs, not directly tested with dockerode TypeScript

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions verified in prior research against npm registry 2026-03-09; chalk@5/ESM issue verified via multiple sources
- Architecture: HIGH — Interface Adapter pattern well-established; patterns validated in prior architecture research
- Claude CLI subprocess: HIGH — `--json-schema` flag confirmed in official CLI reference; `stdio: ['inherit', 'pipe', 'pipe']` workaround confirmed in official GitHub issue
- Pitfalls: HIGH for infrastructure (volumes, constraints, chalk ESM); MEDIUM for AI parser determinism (empirical; cannot be fully verified without running the parser)

**Research date:** 2026-03-09
**Valid until:** 2026-04-09 (30 days — stack is stable; Claude CLI flags may change with Claude Code updates)
