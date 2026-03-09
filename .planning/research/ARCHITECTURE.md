# Architecture Research

**Domain:** AI-native code analysis graph framework (CLI + MCP server)
**Researched:** 2026-03-09
**Confidence:** HIGH

## Standard Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Interface Layer                           │
├────────────────────────┬────────────────────────────────────┤
│  CLI (codegraph)       │  MCP Server                        │
│  init / sync / impact  │  Tools: query, sync, impact        │
│  query / watch         │  Resources: graph state            │
└────────────┬───────────┴───────────────┬────────────────────┘
             │                           │
             └─────────────┬─────────────┘
                           │
             ┌─────────────▼─────────────┐
             │       Core Engine          │
             ├───────────────────────────┤
             │  Command Router            │
             │  AI Parser (Claude)        │
             │  Graph Builder             │
             │  Impact Analyzer           │
             │  Plugin Registry           │
             └─────────────┬─────────────┘
                           │
             ┌─────────────▼─────────────┐
             │       Data Layer           │
             ├───────────────────────────┤
             │  Neo4j Client              │
             │  Cypher Query Builder      │
             │  Schema Manager            │
             │  Change Tracker            │
             └─────────────┬─────────────┘
                           │
             ┌─────────────▼─────────────┐
             │   Neo4j (Docker)           │
             │   Graph Storage + Indexes  │
             └───────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| CLI | Entry point for developers; parse commands, delegate to core | commander.js or yargs, thin shell over core |
| MCP Server | Expose core functionality as MCP tools/resources for Claude Code | `@modelcontextprotocol/sdk`, stdio transport |
| Command Router | Dispatch CLI/MCP commands to the correct core handler | Simple strategy map, not a framework |
| AI Parser | Read source files, call Claude to extract nodes and edges as structured JSON | Prompt engineering + JSON schema validation |
| Graph Builder | Translate AI Parser output into Neo4j MERGE/CREATE operations | Batched Cypher writes, idempotent upserts |
| Impact Analyzer | Run graph traversal from changed node, collect all reachable dependents | Variable-depth BFS Cypher query, returns ranked list |
| Plugin Registry | Discover, load, and invoke plugins that extend parsing or output | Directory scan + dynamic import, interface contract |
| Neo4j Client | Manage connection pool, execute Cypher, return typed results | `neo4j-driver` (official), connection config from `.codegraph.json` |
| Cypher Query Builder | Construct impact, search, and schema queries safely | Template strings with parameter binding (no string concat) |
| Schema Manager | Ensure Neo4j indexes and constraints exist before first write | Run idempotent `CREATE INDEX IF NOT EXISTS` on init |
| Change Tracker | Detect which files changed since last sync, minimize re-parsing | Git diff or file mtime comparison against stored manifest |
| Docker Manager | Start/stop/check Neo4j container during `codegraph init` | Spawn `docker compose up -d`, poll health endpoint |

## Recommended Project Structure

```
src/
├── cli/                    # CLI entry point and command definitions
│   ├── index.ts            # bin entry, commander setup
│   ├── commands/
│   │   ├── init.ts         # docker + neo4j + schema setup
│   │   ├── sync.ts         # file scan + AI parse + graph write
│   │   ├── impact.ts       # run impact traversal, format output
│   │   └── query.ts        # freeform Cypher or natural language query
│   └── output.ts           # console formatting, table/tree renderers
│
├── mcp/                    # MCP Server definition
│   ├── server.ts           # McpServer setup, tool/resource registration
│   ├── tools/
│   │   ├── sync-tool.ts    # wraps core sync
│   │   ├── impact-tool.ts  # wraps core impact
│   │   └── query-tool.ts   # wraps core query
│   └── transport.ts        # stdio transport setup
│
├── core/                   # Business logic — no CLI or MCP coupling
│   ├── parser/
│   │   ├── ai-parser.ts    # Claude prompt + response parsing
│   │   ├── file-scanner.ts # walk directories, filter by language
│   │   └── schema.ts       # Zod schema for graph extraction output
│   ├── graph/
│   │   ├── builder.ts      # convert parsed output to Cypher writes
│   │   ├── impact.ts       # BFS traversal, impact result type
│   │   └── query.ts        # general-purpose graph queries
│   ├── sync/
│   │   ├── change-tracker.ts  # detect changed files via git/mtime
│   │   └── manifest.ts        # persist sync state to .codegraph/manifest.json
│   └── plugins/
│       ├── registry.ts     # load plugins from .codegraph/plugins/
│       └── interface.ts    # Plugin interface: parse(), transform()
│
├── neo4j/                  # Data access layer
│   ├── client.ts           # neo4j-driver connection singleton
│   ├── schema.ts           # CREATE CONSTRAINT / CREATE INDEX statements
│   └── queries/
│       ├── nodes.ts        # MERGE node patterns
│       ├── edges.ts        # MERGE edge patterns
│       └── impact.ts       # BFS + variable-length path queries
│
├── docker/                 # Docker lifecycle management
│   ├── manager.ts          # start/stop/status/health-check
│   └── compose.ts          # generate docker-compose.yml for project
│
└── types/                  # Shared TypeScript types
    ├── graph.ts            # Node, Edge, GraphData types
    ├── config.ts           # CodeGraphConfig (from .codegraph.json)
    └── plugin.ts           # Plugin interface types
```

### Structure Rationale

- **cli/ and mcp/:** Kept separate from core so the same business logic powers both interfaces. CLI commands and MCP tools are thin adapters that call into `core/`.
- **core/:** Contains all business logic with no dependency on CLI frameworks or MCP SDK. This makes it independently testable and reusable.
- **neo4j/:** Data access is isolated here. If Neo4j is swapped or mocked in tests, only this layer changes.
- **docker/:** Infrastructure lifecycle is its own concern. `codegraph init` delegates here, but the rest of core never touches Docker.
- **types/:** Centralized types prevent circular imports and keep interfaces explicit.

## Architectural Patterns

### Pattern 1: Interface Adapter (CLI and MCP as adapters over Core)

**What:** Both CLI and MCP Server are thin adapters that translate their respective inputs into calls to `core/`. Core never knows whether it was invoked via CLI or MCP.
**When to use:** Any project with multiple interfaces over the same logic.
**Trade-offs:** Slightly more indirection; eliminates all logic duplication and makes testing straightforward.

**Example:**
```typescript
// core/graph/impact.ts — pure business logic
export async function computeImpact(
  node: string,
  depth: number,
  neo4j: Neo4jClient
): Promise<ImpactResult> { ... }

// cli/commands/impact.ts — adapter
program.command('impact <node>').action(async (node) => {
  const result = await computeImpact(node, 5, getClient());
  renderImpactTree(result);
});

// mcp/tools/impact-tool.ts — adapter
server.tool('impact', schema, async ({ node }) => {
  const result = await computeImpact(node, 5, getClient());
  return { content: [{ type: 'text', text: formatImpact(result) }] };
});
```

### Pattern 2: Idempotent Graph Writes (MERGE not CREATE)

**What:** All writes to Neo4j use `MERGE` on a stable unique key (e.g., file path + symbol name), not `CREATE`. Re-syncing a file updates existing nodes in place.
**When to use:** Any graph that is rebuilt from source repeatedly (sync is not a one-time operation).
**Trade-offs:** Slightly slower than CREATE; prevents duplicate nodes and makes sync restartable.

**Example:**
```typescript
// neo4j/queries/nodes.ts
const MERGE_ENDPOINT = `
  MERGE (e:Endpoint {id: $id})
  SET e.method = $method,
      e.path = $path,
      e.file = $file,
      e.updatedAt = $now
  RETURN e
`;
```

### Pattern 3: Structured Output Extraction via JSON Schema

**What:** The AI Parser instructs Claude to return graph data as JSON conforming to a Zod schema. The schema defines exactly which node types and edge types are valid. Output is validated before any database write.
**When to use:** Any LLM-based extraction pipeline where data correctness matters.
**Trade-offs:** Adds a schema definition step; eliminates invalid data reaching Neo4j.

**Example:**
```typescript
// core/parser/schema.ts
const GraphExtractionSchema = z.object({
  nodes: z.array(z.object({
    id: z.string(),
    label: z.enum(['Service','Module','Endpoint','Function',
                   'JSONSchema','JSONField','DBTable','DBColumn','File','Test']),
    properties: z.record(z.unknown()),
  })),
  edges: z.array(z.object({
    fromId: z.string(),
    toId: z.string(),
    type: z.enum(['CALLS','RETURNS','READS','WRITES','USES_SCHEMA',
                  'USES_TABLE','USES_COLUMN','IMPORTS','TESTS',
                  'HAS_FIELD','MAPS_TO']),
    properties: z.record(z.unknown()).optional(),
  })),
});
```

### Pattern 4: Plugin Interface Contract

**What:** Plugins implement a narrow interface. The registry loads them at startup; core calls the interface methods without knowing which plugin is active.
**When to use:** When community extensibility is a goal and you don't want internal code to know about third-party plugins.
**Trade-offs:** Requires keeping the interface stable (breaking changes break plugins).

**Example:**
```typescript
// types/plugin.ts
export interface CodeGraphPlugin {
  name: string;
  version: string;
  /** Called before AI parsing — can add file content annotations */
  preProcess?(file: FileContext): Promise<FileContext>;
  /** Called after AI parsing — can add/modify extracted nodes and edges */
  postProcess?(graph: GraphData, file: FileContext): Promise<GraphData>;
}
```

## Data Flow

### Sync Flow (codegraph sync)

```
Developer runs: codegraph sync
        |
        v
Change Tracker
  compare current files vs manifest
  output: list of changed/new/deleted files
        |
        v
File Scanner
  read file contents for changed files only
        |
        v
Plugin: preProcess (optional)
  annotate file content before AI sees it
        |
        v
AI Parser (Claude)
  prompt: "Extract nodes and edges from this code"
  output: raw JSON
        |
        v
Schema Validator (Zod)
  validate JSON matches GraphExtractionSchema
  reject or log malformed responses
        |
        v
Plugin: postProcess (optional)
  augment or transform extracted graph data
        |
        v
Graph Builder
  generate batched MERGE Cypher statements
        |
        v
Neo4j Client
  execute writes in transaction
  roll back on error
        |
        v
Manifest Updater
  store file hash + timestamp in .codegraph/manifest.json
        |
        v
Done — graph is current
```

### Impact Analysis Flow (codegraph impact <node>)

```
Developer runs: codegraph impact "DBColumn:users.email"
        |
        v
Node Resolver
  lookup node by human-readable ID in Neo4j
  fail fast if not found (helpful error message)
        |
        v
BFS Traversal (Cypher)
  MATCH path = (start)-[*1..10]->(affected)
  WHERE start.id = $nodeId
  RETURN affected, length(path) as depth, relationships(path) as chain
        |
        v
Impact Ranker
  sort by depth (direct dependents first)
  group by node label (Endpoints, Schemas, Tests, etc.)
        |
        v
Result Formatter
  CLI: render as tree with colors
  MCP: return as structured JSON for Claude to interpret
        |
        v
Output to terminal or MCP response
```

### MCP Query Flow (Claude Code asks about the graph)

```
Claude Code sends MCP tool call: { tool: "impact", args: { node: "..." } }
        |
        v
MCP Server (stdio transport)
  deserialize tool call
        |
        v
Tool Handler
  validate args
  delegate to core/graph/impact.ts
        |
        v
[same as Impact Analysis Flow above]
        |
        v
MCP Server
  serialize result as MCP ToolResult
  write to stdout
        |
        v
Claude Code receives result, reasons over it
```

### Key Data Flows

1. **Code to Graph (sync):** Source files are read, annotated by plugins, understood by Claude AI, validated by schema, and written to Neo4j as a property graph using idempotent MERGE operations.
2. **Graph to Insight (impact):** A node identifier triggers a BFS traversal in Neo4j, returning all reachable dependents sorted by proximity and grouped by type.
3. **Claude Code to Graph (MCP):** Claude Code calls MCP tools at development time, getting graph-aware answers about dependency chains without running CLI commands manually.

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 1 project, ~10k files | Single process, single Neo4j instance via Docker, sync is sequential |
| Multiple projects | Per-project Neo4j database (Neo4j supports multiple databases), or separate Docker ports |
| Large monorepo (100k+ files) | Parallel file parsing with worker threads; batch Cypher writes; Neo4j query profiling required |

### Scaling Priorities

1. **First bottleneck: AI parsing speed.** Each file requires a Claude API call. At 10k files, sequential sync is slow. Mitigation: process files in parallel batches (10-20 concurrent), and rely heavily on Change Tracker to only re-parse modified files.
2. **Second bottleneck: Neo4j write throughput.** Large syncs with thousands of MERGE operations can be slow if done one-by-one. Mitigation: batch writes into transactions of 100-500 operations using `UNWIND` Cypher.
3. **Third bottleneck: Impact query depth.** Variable-length path queries on large graphs can be expensive at depth > 6. Mitigation: cap depth at 10, ensure relationship-direction indexes exist, use Neo4j query profiling to identify hot paths.

## Anti-Patterns

### Anti-Pattern 1: Putting Logic in CLI Command Handlers

**What people do:** Write all business logic directly inside CLI command callback functions.
**Why it's wrong:** MCP tools become second-class citizens requiring full duplication. Testing requires invoking CLI processes. Adding a new interface means rewriting logic.
**Do this instead:** CLI handlers are 5-10 lines max. They parse args, call `core/`, and format output. All real logic lives in `core/` and is independently testable.

### Anti-Pattern 2: CREATE Instead of MERGE for Graph Writes

**What people do:** Use `CREATE` for speed on first sync, then add cleanup logic for re-syncs.
**Why it's wrong:** Sync failures mid-run leave the graph in a partially duplicate state. Re-running creates duplicates. Impact analysis returns incorrect results.
**Do this instead:** Always use `MERGE` on a stable unique identifier. Ensure Neo4j has a uniqueness constraint on that identifier so MERGE is index-backed (fast).

### Anti-Pattern 3: Raw String Interpolation in Cypher

**What people do:** Build Cypher queries by string concatenation with user or file input.
**Why it's wrong:** Cypher injection is a real attack surface. File paths with special characters break queries silently.
**Do this instead:** Always pass values as named parameters to the Neo4j driver. Never interpolate node IDs, file paths, or user strings directly into Cypher strings.

### Anti-Pattern 4: Full Re-parse on Every Sync

**What people do:** Re-send every file to Claude AI on every `codegraph sync` for simplicity.
**Why it's wrong:** At 1,000+ files, this is expensive (AI API calls) and slow (minutes vs. seconds). Users stop running sync.
**Do this instead:** Maintain a manifest of file hashes. Only files whose hash changed since last sync need AI parsing. First sync is expensive; subsequent syncs are fast.

### Anti-Pattern 5: Coupling MCP Server to CLI's Process

**What people do:** Have the MCP Server shell out to the CLI binary (e.g., `exec('codegraph impact ...')`).
**Why it's wrong:** Adds process spawn overhead on every MCP tool call. Parsing CLI stdout is fragile. No type safety across the boundary.
**Do this instead:** Both CLI and MCP Server import `core/` directly as TypeScript modules. Same process, same types, no serialization overhead.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Neo4j (Docker) | `neo4j-driver` official npm package, bolt protocol | Single connection pool shared across CLI and MCP server in same process |
| Claude AI (AI Parser) | Claude Code environment — no external API key when running inside Claude Code | When running as standalone CLI outside Claude Code, requires ANTHROPIC_API_KEY |
| Docker daemon | Spawn `docker` CLI commands from Node.js child_process | Must handle Docker-not-installed gracefully with clear error message |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| CLI — Core | Direct TypeScript import, function calls | No serialization, same process |
| MCP Server — Core | Direct TypeScript import, function calls | No serialization, same process |
| Core — Neo4j Client | Async function calls, typed result objects | Connection is a singleton initialized at startup |
| Core — AI Parser | Async function call, returns `GraphData` | The most latency-heavy boundary; batching matters here |
| Core — Plugin Registry | Async function calls through `CodeGraphPlugin` interface | Plugins are dynamically imported; errors must not crash core |

## Build Order Implications

Components have the following dependency chain, which drives phase ordering:

```
types/           (no dependencies — build first)
    |
neo4j/           (depends on types)
    |
core/parser/     (depends on types — can parallel with neo4j/)
    |
core/graph/      (depends on neo4j/ and core/parser/)
    |
core/sync/       (depends on core/graph/)
    |
cli/             (depends on core/ — build after core is stable)
    |
mcp/             (depends on core/ — can parallel with cli/)
    |
core/plugins/    (depends on stable core/ interface — add last)
```

**Recommended build phases:**
1. **Foundation:** types + neo4j/ + Docker manager — proves connectivity and graph schema work end-to-end
2. **Parser:** AI parser with schema validation — proves code-to-graph extraction works
3. **Core graph ops:** Graph builder + impact analyzer — proves traversal produces correct results
4. **CLI:** init/sync/impact commands — first usable developer surface
5. **MCP Server:** Expose core as MCP tools — Claude Code integration
6. **Plugin system:** Registry and interface — extensibility layer added last when interface is stable

## Sources

- [Graph-Based Code Analysis Engine: Architecture Deep Dive (Rustic AI / CodePrism)](https://rustic-ai.github.io/codeprism/blog/graph-based-code-analysis-engine/) — MEDIUM confidence
- [Reliable Graph-RAG for Codebases: AST-Derived Graphs vs LLM-Extracted Knowledge Graphs (arXiv 2026)](https://arxiv.org/abs/2601.08773) — HIGH confidence (peer-reviewed)
- [Neo4j LLM Knowledge Graph Builder](https://neo4j.com/labs/genai-ecosystem/llm-graph-builder/) — HIGH confidence (official docs)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) — HIGH confidence (official)
- [graph-code: TypeScript Neo4j Code Analysis](https://github.com/davidsuarezcdo/graph-code) — MEDIUM confidence (reference implementation)
- [JohT Code Graph Analysis Pipeline](https://github.com/JohT/code-graph-analysis-pipeline) — MEDIUM confidence (reference implementation)
- [Code Graph: From Visualization to Integration (FalkorDB)](https://www.falkordb.com/blog/code-graph/) — MEDIUM confidence
- [Neo4j Software Architecture Overview](https://www.ntscx.com/2025/07/22/using-neo4j-software-architecture-overview/) — MEDIUM confidence

---
*Architecture research for: AI-native code analysis graph framework (CodeGraph)*
*Researched: 2026-03-09*
