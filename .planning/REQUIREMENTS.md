# Requirements: CodeGraph

**Defined:** 2026-03-09
**Core Value:** When you change anything in the codebase, you can instantly see everything that's affected — endpoints, schemas, tables, tests — before breakage occurs.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Initialization

- [x] **INIT-01**: User can run `codegraph init` to start Neo4j via Docker, generate config, and verify connectivity in one command
- [x] **INIT-02**: User can run `codegraph status` to see Neo4j health, indexed node count, and last sync timestamp
- [x] **INIT-03**: User can configure project settings via `.codegraph.json` (committable, no secrets)

### Sync

- [x] **SYNC-01**: User can run `codegraph sync` to parse all project files via AI and populate the Neo4j graph with nodes and edges
- [x] **SYNC-02**: Subsequent `codegraph sync` runs only re-parse changed files (incremental sync via file hash tracking)
- [x] **SYNC-03**: Sync correctly handles deleted files by removing orphaned nodes from the graph (mark-and-sweep)
- [x] **SYNC-04**: AI parser extracts structured graph data (nodes and edges) from any language/framework using Claude structured outputs

### Graph Model

- [x] **GRPH-01**: Graph supports node types: Service, Module, Endpoint, Function, JSONSchema, JSONField, DBTable, DBColumn, File, Test
- [x] **GRPH-02**: Graph supports edge types: CALLS, RETURNS, READS, WRITES, USES_SCHEMA, USES_TABLE, USES_COLUMN, IMPORTS, TESTS, HAS_FIELD, MAPS_TO
- [x] **GRPH-03**: All graph writes use idempotent MERGE operations (re-sync never duplicates nodes)

### Impact Analysis

- [x] **IMPT-01**: User can run `codegraph impact <symbol>` to see all affected nodes grouped by type (Endpoint, Schema, DBColumn, Test, etc.)
- [x] **IMPT-02**: Impact analysis traverses cross-layer dependencies (DBColumn → JSONSchema → Endpoint → Test) in a single query
- [x] **IMPT-03**: Impact output displays as human-readable tree with depth levels and node types

### Query

- [x] **QURY-01**: User can run `codegraph query <question>` to search the graph using natural language

### AI Integration

- [x] **AIML-01**: CodeGraph runs as an MCP Server, exposing impact/query/sync as tools for Claude Code
- [x] **AIML-02**: MCP tool names reflect developer intent (e.g., `get_impact_of_change`, not `query_graph`)

### Advanced

- [x] **ADVN-01**: All CLI commands support `--json` flag for machine-readable output (CI integration)
- [x] **ADVN-02**: User can run `codegraph dead-code` to detect nodes with zero incoming edges (unused code candidates)
- [x] **ADVN-03**: User can run `codegraph check` in PR workflows to detect breaking changes against the current graph

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Query

- **QURY-02**: User can run `codegraph cypher <query>` for direct read-only Cypher access to Neo4j

### Extensibility

- **EXTN-01**: Plugin architecture with stable extension points for community-contributed framework parsers
- **EXTN-02**: Plugins can enrich graph post-parse (e.g., framework-specific edge types)

### Analysis

- **ANLS-01**: `codegraph diff BASE..HEAD` for structural branch comparison at symbol level
- **ANLS-02**: Change coupling analysis using git history (files that change together)
- **ANLS-03**: Semantic / vector search for fuzzy "find code that does X" queries

### CI/CD

- **CICD-01**: `codegraph impact --ci` fails build if impact exceeds threshold
- **CICD-02**: `codegraph sync --watch` with debounce and cost warnings for continuous sync

## Out of Scope

| Feature | Reason |
|---------|--------|
| GUI / Web dashboard | CLI and MCP Server are the interfaces. Neo4j Bloom available for visual exploration |
| Framework-specific AST parsers | AI parser handles all languages; per-framework maintenance is the trap to avoid |
| Multi-user / team sync | Each developer runs local instance. Shared graph is a different product |
| Security / vulnerability scanning | Different domain (taint analysis, CFG). Use CodeQL/Semgrep instead |
| SaaS / cloud version | OSS-first. No infrastructure burden |
| IDE plugin (VS Code) | MCP Server already provides IDE integration via Claude Code |
| Real-time file watching | AI parsing cost makes auto-sync on file save unviable |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| INIT-01 | Phase 1 | Complete |
| INIT-02 | Phase 1 | Complete |
| INIT-03 | Phase 1 | Complete |
| SYNC-04 | Phase 1 | Complete |
| GRPH-01 | Phase 1 | Complete |
| GRPH-02 | Phase 1 | Complete |
| GRPH-03 | Phase 1 | Complete |
| SYNC-01 | Phase 2 | Complete |
| SYNC-02 | Phase 2 | Complete |
| SYNC-03 | Phase 2 | Complete |
| IMPT-01 | Phase 2 | Complete |
| IMPT-02 | Phase 2 | Complete |
| IMPT-03 | Phase 2 | Complete |
| QURY-01 | Phase 3 | Complete |
| ADVN-01 | Phase 3 | Complete |
| ADVN-02 | Phase 3 | Complete |
| ADVN-03 | Phase 3 | Complete |
| AIML-01 | Phase 4 | Complete |
| AIML-02 | Phase 4 | Complete |

**Coverage:**
- v1 requirements: 19 total
- Mapped to phases: 19
- Unmapped: 0

---
*Requirements defined: 2026-03-09*
*Last updated: 2026-03-09 after roadmap creation*
