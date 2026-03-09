# Project Research Summary

**Project:** CodeGraph
**Domain:** AI-native code analysis graph framework (TypeScript CLI + Neo4j + MCP Server)
**Researched:** 2026-03-09
**Confidence:** HIGH

## Executive Summary

CodeGraph is an AI-native code dependency graph framework that fills a specific gap no existing OSS tool covers: cross-layer impact analysis that traces a change from a database column through JSON schemas, API endpoints, and tests in a single query. Comparable tools (Axon, CodeGraphContext, dependency-cruiser) use tree-sitter or static AST parsers that require per-language maintenance and only traverse call graphs within a single layer. CodeGraph's architectural bet is that Claude AI can extract a richer, language-agnostic graph model than any hand-coded parser, enabling the DB-to-endpoint-to-test dependency chain that defines its core value proposition.

The recommended approach is a strictly layered architecture: a thin CLI (Commander.js) and an MCP Server both acting as adapters over a shared `core/` module, backed by Neo4j running in Docker. The AI parser (Claude via `@anthropic-ai/sdk`) reads source files and emits structured JSON validated by Zod schemas before any database write. All graph writes use idempotent `MERGE` operations with a stable unique key per node. The change tracker drives incremental sync by file hash, and a mark-and-sweep deletion pass prevents ghost nodes from accumulating. Both the CLI and MCP Server import `core/` directly as TypeScript modules — no process spawning, no stdout parsing, no duplication.

The critical risks are concentrated in the AI parsing pipeline and graph schema design. LLM output is probabilistic by nature; without `temperature: 0`, strict schema enforcement, and determinism testing, the graph will accumulate inconsistencies that make impact queries unreliable. The second major risk is schema overreach — adding node types beyond the defined taxonomy produces graphs too large to traverse within acceptable latency. Both risks must be addressed in Phase 1 before any sync infrastructure is built, because retrofitting either requires a full graph wipe and re-index. OSS adoption friction (Docker + Neo4j + npm + AI parsing as four sequential setup layers) is a product-level risk that must be engineered away in the `init` command.

## Key Findings

### Recommended Stack

The stack is tightly integrated and each component was selected to avoid a specific failure mode. TypeScript 5.9.3 on Node 20 LTS is the foundation. Commander.js (not oclif or yargs) is correct for CLI routing because its 25ms startup overhead is acceptable for shell script and git hook usage where oclif's 70-100ms would be disqualifying. neo4j-driver v6 is the stable, officially typed Neo4j client — never use raw bolt or OGM. The MCP Server uses `@modelcontextprotocol/sdk@1.27.1` with `StdioServerTransport` only (SSE is deprecated; HTTP Streamable is for remote servers, not Claude Code local use). Zod v4 covers both MCP SDK peer dep requirements and AI output schema validation. tsup handles dual CJS/ESM build output with the bin entrypoint shebang — chalk@5 is pure ESM, so either pin chalk@4 for CJS output or force ESM-only output.

**Core technologies:**
- TypeScript 5.9.3 + Node 20 LTS: language and runtime — strict mode, ESM support, neo4j-driver Node 18+ requirement met
- Commander.js 14.0.3: CLI routing — 25ms startup, zero deps, first-class TS types
- neo4j-driver 6.0.1: graph storage client — official SDK, built-in types, supports Neo4j 4.4/5.x/2025.x
- @modelcontextprotocol/sdk 1.27.1: MCP Server — stdio transport, tool/resource registration; v2 is pre-alpha, stay on v1.x
- @anthropic-ai/sdk 0.78.0: AI parser — structured outputs beta (`anthropic-beta: structured-outputs-2025-11-13`), tool_use
- Zod 4.3.6: schema validation — 14x faster than v3, peer dep of MCP SDK
- tsup 8.5.1: build — esbuild-backed, dual CJS/ESM output, bin shebang injection
- dockerode 4.0.9: Docker lifecycle — Remote API over Unix socket, no shell PATH dependency

**Critical version constraints:**
- `@modelcontextprotocol/sdk` requires Zod 3.25+; Zod v4 satisfies this
- chalk@5 is pure ESM — incompatible with CJS bin entrypoint; use chalk@4 or force ESM output
- neo4j-driver@6 requires Node 18+; Node 20 LTS is confirmed compatible

### Expected Features

The feature research identified a clear MVP boundary and two tiers of post-launch additions. The unique competitive value (cross-layer DB-to-API-to-test impact analysis) is achievable in v0.1 because it is a function of the graph model, not exotic infrastructure.

**Must have (v0.1 table stakes):**
- `codegraph init` — Docker + Neo4j startup, config write, connectivity verification; one command, no manual Docker steps
- `codegraph sync` — AI parser reads all files, writes graph; incremental on subsequent runs (file hash tracking)
- `codegraph impact <symbol>` — BFS traversal from named node, grouped by type, human-readable tree output
- `codegraph query <question>` — natural language query via Claude with graph context
- `codegraph status` — Neo4j health, node count, last sync time
- Graph data model: 10 node types (Service, Module, Endpoint, Function, JSONSchema, JSONField, DBTable, DBColumn, File, Test) + 11 edge types (CALLS, RETURNS, READS, WRITES, USES_SCHEMA, USES_TABLE, USES_COLUMN, IMPORTS, TESTS, HAS_FIELD, MAPS_TO)

**Should have (v0.1.x-v0.2, add after validation):**
- MCP Server — expose impact/query as MCP tools for Claude Code; high leverage once graph layer is solid
- `codegraph cypher` — raw Cypher pass-through for power users; low complexity, high value
- Dead code detection — requires complete graph; add after schema is stable
- `--json` output flag — machine-readable CI output
- Plugin architecture — define extension points once core API is stable

**Defer (v2+):**
- Branch comparison (`codegraph diff`) — requires graph snapshot capability, stable node identity, high complexity
- Change coupling analysis — git history parsing, additional edge type
- Semantic/vector search — embedding layer; only valuable once graph is trusted
- Watch mode — AI parsing cost makes real-time sync prohibitive without careful guardrails
- CI integration hooks — needs proven accuracy first

**Anti-features to explicitly reject:**
- GUI/web dashboard: full product track, out of scope; use Neo4j Bloom as zero-cost visual layer if needed
- Real-time file watching: AI parsing cost + latency make this non-viable vs tree-sitter tools
- Multi-user/shared Neo4j: auth, data isolation, conflict resolution is a separate product
- IDE plugin (VS Code extension): MCP Server is the IDE integration story

### Architecture Approach

The architecture follows an Interface Adapter pattern: CLI and MCP Server are thin wrappers over a shared `core/` module. Core contains all business logic (AI parser, graph builder, impact analyzer, sync/change tracking) with no dependency on Commander.js or the MCP SDK. This means the same logic powers both interfaces, is independently testable, and adding a third interface (REST API, CI integration) requires zero changes to core. The data layer (`neo4j/`) is further isolated — swapping Neo4j or mocking it in tests touches only that layer.

**Major components:**
1. CLI (`src/cli/`) — Commander.js commands, each 5-10 lines max, delegate to core; ora spinners for long operations
2. MCP Server (`src/mcp/`) — StdioServerTransport, tool/resource registration; NEVER write to stdout (corrupts JSON-RPC)
3. Core Engine (`src/core/`) — AI parser, graph builder, impact analyzer, sync change tracker, plugin registry; no CLI/MCP coupling
4. Data Layer (`src/neo4j/`) — neo4j-driver connection singleton, Cypher query templates (parameterized, never string-interpolated), schema manager (indexes/constraints)
5. Docker Manager (`src/docker/`) — dockerode-based Neo4j container lifecycle; health check polling before writes

**Key architectural patterns:**
- Idempotent graph writes: always `MERGE` on (file path + identifier + node type), never `CREATE`
- Structured output extraction: Zod schema defines allowed node/edge types; Claude output validated before any DB write
- Mark-and-sweep deletion in sync: stamp all existing file nodes with `pending_delete`, remove those not updated after parse completes
- Explicit depth bounds: all Cypher traversals use `[*1..N]` (default N=5 for impact), never unbounded `[*]`
- `temperature: 0` on all AI parsing calls: eliminates stochastic variance in graph extraction

**Build order (drives phase dependencies):**
```
types/ → neo4j/ + core/parser/ (parallel) → core/graph/ → core/sync/ → cli/ + mcp/ (parallel) → core/plugins/
```

### Critical Pitfalls

1. **AI parser non-determinism corrupts the graph** — Use `temperature: 0`, enforce strict Zod schema on all parser output (reject and retry malformed responses), use `MERGE` with stable unique keys to prevent duplicates. Implement a determinism test (parse same file twice, assert identical output). Must be locked in during Phase 1; retrofitting requires full wipe and re-index.

2. **Schema too granular — queries timeout or OOM** — Freeze node taxonomy at the 10 types defined in PROJECT.md. Design schema top-down from the 3 most important queries, not bottom-up from what code contains. Hard constraint: impact analysis must complete in under 2 seconds on 100k LOC. Validate before building parser infrastructure — a schema pivot after Phase 2 is a rebuild.

3. **Unbounded Cypher traversals cause OOM** — Never emit `[*]` without explicit depth bounds. Default `[*1..5]` for impact queries. Set query timeout at driver level. Test against codebases with known circular imports before any user-facing release.

4. **Incremental sync misses deletions — ghost nodes accumulate** — Implement mark-and-sweep from the start: stamp nodes with `sync_id` before parse, delete nodes with old `sync_id` after parse. Tie every node to its source file via `FILE_CONTAINS`. Adding `sync_id` later requires schema migration and full re-index.

5. **MCP tool design mismatch — Claude ignores tools** — Name tools from developer intent (`get_impact_of_change` not `query_graph`). Tool descriptions must state when to use them. Return markdown-formatted output, not raw Cypher result sets. Limit to 5-7 tools maximum. Test empirically: Claude Code must call the tool in real development sessions without being prompted.

6. **OSS setup friction kills adoption** — `codegraph init` must complete everything in one shot (Docker detection, image pull, container start, connectivity verification) in under 2 minutes. Target 5 minutes from `npm install -g codegraph` to first real impact result. Add progress output — silent long-running commands feel broken.

7. **Neo4j data loss — no volume mount** — `codegraph init` must generate a `docker-compose.yml` with volume mounts to `~/.codegraph/neo4j/data`. Set production memory defaults (heap 1-2G). Include health checks so sync waits for Neo4j ready state.

## Implications for Roadmap

Based on research, the build order is driven by: (1) the dependency chain in the architecture (`types → neo4j → core → cli → mcp → plugins`), (2) the requirement that schema and parser determinism be proven before sync infrastructure is built, and (3) pitfall prevention timing (schema and infrastructure failures are expensive to retrofit; MCP design failures are cheap to iterate on).

### Phase 1: Foundation and AI Parser

**Rationale:** The graph schema and AI parser quality determine whether every downstream feature works correctly. Schema design mistakes and parser non-determinism are the highest-cost failures to retrofit — they require wiping and re-indexing. Infrastructure (Neo4j + Docker) must be proven reliable before any parsing work begins. This phase proves the core thesis: "AI can extract a consistent, queryable graph from arbitrary source code."

**Delivers:** Working `codegraph init` (Docker + Neo4j lifecycle, volume persistence, health checks), validated graph schema (10 node types, 11 edge types, indexes/constraints), AI parser with `temperature: 0`, strict Zod schema validation, and a determinism test harness.

**Features from FEATURES.md:** `codegraph init`, graph data model definition, Docker-managed Neo4j lifecycle, configuration file.

**Pitfalls to avoid:** Neo4j data loss (volume mounts from day one), AI parser non-determinism (temperature: 0 + schema enforcement), schema too granular (validate schema against query patterns before building parser), OSS setup friction (init command UX).

**Research flag:** Standard patterns for Docker lifecycle and Neo4j setup. AI parser prompt engineering for structured graph extraction may need deeper research — quality of extraction is a function of prompt design, which requires empirical iteration.

### Phase 2: Sync Pipeline and Core Graph Operations

**Rationale:** With the schema and parser proven, build the full sync pipeline including incremental change detection and deletion handling (mark-and-sweep). The graph builder and impact analyzer are the core product value. Unbounded Cypher traversal and ghost node accumulation must be addressed here — adding them post-launch is expensive.

**Delivers:** Full `codegraph sync` (incremental, with file hash tracking and mark-and-sweep deletion), `codegraph impact <symbol>` (BFS traversal with explicit depth bounds, grouped output), `codegraph status`, human-readable impact tree output.

**Features from FEATURES.md:** `codegraph sync` (full + incremental), `codegraph impact`, `codegraph status`, human-readable CLI output, error messages that help.

**Pitfalls to avoid:** Incremental sync missing deletions (mark-and-sweep with `sync_id`), unbounded Cypher traversal OOM (explicit `[*1..5]` bounds, cycle detection), full re-parse on every sync (file hash change tracker).

**Uses from STACK.md:** neo4j-driver MERGE patterns, Zod schema validation, Commander.js command structure, ora spinners for sync progress.

**Research flag:** Impact query performance tuning against large graphs (100k+ nodes) may need research. APOC path traversal vs native Cypher variable-length patterns for impact analysis is a decision point worth validating.

### Phase 3: CLI Polish and Developer Experience

**Rationale:** Before exposing the MCP Server to AI agents, the CLI must be reliable and produce the output quality that both human developers and the MCP layer will depend on. Output formatting, error message quality, and the `codegraph query` natural language interface form the foundation the MCP tools wrap. `codegraph cypher` is low effort and unlocks power user testing.

**Delivers:** `codegraph query <question>` (natural language via Claude with graph context), `codegraph cypher` (raw Cypher pass-through), `--json` output flag, polished error messages (translate Neo4j driver errors to actionable user instructions), project root detection (walk up to `.git` / `package.json`).

**Features from FEATURES.md:** `codegraph query`, raw Cypher access, human-readable output (full polish), error messages, `--json` flag.

**Pitfalls to avoid:** UX pitfalls (raw node IDs in output, silent sync, Neo4j errors surfaced to users).

**Research flag:** Standard patterns — well-documented CLI UX and Commander.js output formatting.

### Phase 4: MCP Server

**Rationale:** Once the core graph operations are proven correct via CLI, the MCP Server is a protocol adapter over the same `core/` logic. The primary risk here is tool design: Claude Code ignoring tools that are technically correct but poorly described. MCP tool design requires empirical testing against real Claude Code sessions — this cannot be unit tested.

**Delivers:** MCP Server with `StdioServerTransport`, 5-7 tools (`get_impact_of_change`, `sync_codebase`, `query_graph`, `list_callers_of_function`, `find_dependencies`), markdown-formatted tool output, project-scoped `.claude/mcp.json` configuration.

**Features from FEATURES.md:** MCP Server, Claude Code integration.

**Pitfalls to avoid:** MCP tool design mismatch (intent-based naming, trigger-condition descriptions, empirical testing in real Claude Code sessions), stdout corruption (pino routed to stderr/file, never stdout in MCP process), SSE transport (use stdio only).

**Research flag:** MCP tool naming conventions and description patterns for Claude Code integration. Empirical testing required — unit tests cannot verify Claude's tool selection behavior.

### Phase 5: Plugin Architecture and Advanced Features

**Rationale:** Plugin architecture requires a stable `core/` interface. Adding it before the CLI and MCP Server are stable would mean breaking plugin APIs with every iteration. Dead code detection requires a complete, trusted graph index. Both features depend on everything before them being solid.

**Delivers:** Plugin registry (directory scan + dynamic import), `CodeGraphPlugin` interface (`preProcess`, `postProcess`), dead code detection (`codegraph dead-code`), plugin documentation.

**Features from FEATURES.md:** Plugin architecture, dead code detection.

**Pitfalls to avoid:** Dead code detection false positives on partial graphs (requires complete index + framework-aware entry point filtering for endpoints/handlers).

**Research flag:** Plugin API design patterns for TypeScript CLIs. Dead code detection with framework-aware entry point exclusion may need research on framework-specific patterns.

### Phase Ordering Rationale

- **Schema-first:** Graph schema design must precede parser and sync implementation. A schema change after data exists requires a full wipe and re-index. The architecture research explicitly states this as the first build phase.
- **Parser determinism before sync pipeline:** Incremental sync logic built on top of a non-deterministic parser will produce an unreliable graph. Prove determinism first, then build the pipeline that depends on it.
- **CLI before MCP:** The MCP Server wraps the same core logic as the CLI. Debugging graph correctness through an MCP interface is harder than debugging it through a CLI. Build CLI first, validate output quality, then expose via MCP.
- **Plugins last:** Plugin APIs must be stable. Adding extensibility before the core API is proven invites breaking changes that damage early adopters and community trust.
- **Pitfall timing:** Seven identified pitfalls map to specific phases. Five of the seven must be addressed in Phases 1-2. Only MCP tool design (Phase 4) and plugin-related pitfalls (Phase 5) can be deferred without high recovery cost.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1 (AI Parser):** Prompt engineering for structured graph extraction from source code is the least documented area. No direct precedent for this exact architecture. Quality of extraction is an empirical question — plan for iteration cycles. Research into `anthropic-beta: structured-outputs-2025-11-13` usage patterns and chunking strategies for files >500 LOC needed.
- **Phase 2 (Impact traversal):** APOC `apoc.path.subgraphNodes` vs native Cypher `[*1..N]` for impact queries on large graphs. Neo4j query profiling for graphs with 10k-100k nodes. Decision affects Phase 2 implementation.
- **Phase 4 (MCP Server):** MCP tool naming and description conventions that maximize Claude Code tool selection. Empirical testing methodology — how to systematically verify Claude invokes tools in expected scenarios.

Phases with standard patterns (skip research-phase):
- **Phase 3 (CLI polish):** Commander.js output formatting and error handling are well-documented. UX patterns for developer CLIs are established.
- **Phase 5 (Plugins):** TypeScript dynamic import and interface-based plugin patterns are standard. Primary risk is API stability, not implementation complexity.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Versions verified against npm registry 2026-03-09. All package selections backed by official docs and confirmed compatibility. One caveat: chalk@5 ESM-only constraint is MEDIUM (TypeScript ESM/CJS publishing state in 2025 is still evolving). |
| Features | HIGH | Competitor analysis (Axon, CodeGraphContext, dependency-cruiser) directly verified from GitHub. Feature gaps are clearly documented. MVP boundary is opinionated and well-supported. |
| Architecture | HIGH | Interface Adapter pattern is a well-established pattern for multi-interface systems. Neo4j MERGE idempotency and structured output extraction are backed by official Neo4j and Anthropic docs. AI-parser-specific architectural choices (chunking, schema enforcement) are validated by arXiv research (2026, peer-reviewed). |
| Pitfalls | MEDIUM | Core infrastructure pitfalls (Neo4j volumes, Cypher depth bounds) are HIGH confidence from official docs. AI parser non-determinism pitfalls are MEDIUM — extrapolated from LLM reliability literature; no direct precedent for this exact graph extraction architecture. MCP tool design pitfalls are MEDIUM — based on community sources and one official GitHub issue. |

**Overall confidence:** HIGH

### Gaps to Address

- **AI parser extraction quality:** The fundamental question "how accurately can Claude extract a consistent graph from arbitrary source code?" is empirical and cannot be answered by research alone. Phase 1 must include a validation dataset: 5-10 representative files from different languages/frameworks, manually annotated with expected nodes and edges, used to measure parser precision and recall. If precision is below 90%, prompt engineering must iterate before the sync pipeline is built.

- **Optimal AI parsing concurrency:** Research recommends 10-20 concurrent Claude API calls for sync performance, but the actual rate limit behavior of `@anthropic-ai/sdk` under concurrent load is untested. Phase 2 should start with 5 concurrent calls and benchmark up, watching for 429 rate limit errors.

- **Neo4j query performance at target scale:** Impact query latency targets (2 seconds on 100k LOC) are stated as requirements but not empirically validated against the specific graph model. Phase 2 should benchmark impact queries against a synthetic 100k LOC codebase early, before the schema is locked in.

- **MCP tool invocation behavior:** Whether Claude Code actually uses the graph tools in organic development sessions (not just in specifically prompted scenarios) is unknown. Phase 4 must include empirical testing across multiple realistic development scenarios before the MCP feature is considered complete.

- **chalk@5 ESM compatibility with tsup output format:** The decision between ESM-only output and chalk@4 (CJS-compatible) has implications for the bin entrypoint. Validate tsup configuration before Phase 1 build setup is finalized.

## Sources

### Primary (HIGH confidence)
- Neo4j JavaScript Driver Manual (neo4j.com/docs/javascript-manual/current/) — v6.x compatibility, Node 18+ requirement, MERGE patterns
- MCP TypeScript SDK (github.com/modelcontextprotocol/typescript-sdk) — transport types, v2 pre-alpha status, stdio best practices
- MCP Official Docs (modelcontextprotocol.io/docs/develop/build-server) — tool/resource registration patterns
- Claude Structured Outputs Docs (platform.claude.com/docs) — structured-outputs-2025-11-13 beta, tool_use patterns
- Neo4j Docker Operations Manual (neo4j.com/docs/operations-manual/current/docker/) — volume mounting, memory defaults, health checks
- Neo4j LLM Knowledge Graph Builder (neo4j.com/labs/genai-ecosystem/llm-graph-builder/) — graph extraction patterns
- arXiv 2026: "Reliable Graph-RAG for Codebases: AST-Derived Graphs vs LLM-Extracted Knowledge Graphs" — AI parser architecture validation
- Claude Code MCP Integration (code.claude.com/docs/en/mcp) — MCP server configuration, tool invocation behavior
- npm registry (verified 2026-03-09) — all package versions confirmed current

### Secondary (MEDIUM confidence)
- Axon GitHub (github.com/harshkeda177/axon) — competitive feature comparison, incremental sync, MCP tool taxonomy
- CodeGraphContext GitHub — direct feature and architecture comparison
- dependency-cruiser GitHub — OSS baseline capabilities
- Evil Martians: "Six Things Developer Tools Must Have to Earn Trust and Adoption" — OSS adoption research
- LLM output consistency research (apxml.com) — AI parser non-determinism literature
- Neo4j Cypher performance pitfalls (thelinuxcode.com) — unbounded traversal OOM behavior
- MCP stdio transport best practices (dev.to/zrcic) — stdout corruption warning
- tsup guide (generalistprogrammer.com) — dual CJS/ESM output, bin entrypoint
- Rustic AI CodePrism Architecture (rustic-ai.github.io) — graph-based code analysis engine design

### Tertiary (LOW confidence / needs validation)
- MCP server naming conventions (zazencodes.com) — tool description patterns; validate empirically
- OSS developer tool adoption statistics (catchyagency.com) — 40.6% abandonment rate on painful setup; directionally correct, specific numbers unverified

---
*Research completed: 2026-03-09*
*Ready for roadmap: yes*
