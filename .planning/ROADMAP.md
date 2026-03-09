# Roadmap: CodeGraph

## Overview

CodeGraph is built in four phases that follow the dependency chain of its own architecture. Phase 1 proves that AI can extract a consistent graph from arbitrary source code and that the infrastructure holds. Phase 2 builds the sync pipeline and impact analysis that constitute the core product value. Phase 3 completes the CLI surface — natural language query and advanced commands — so the tool is complete as a standalone developer tool. Phase 4 wraps the proven core as an MCP Server, making the graph available to Claude Code and other AI agents during development.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Foundation** - Working Neo4j infrastructure, validated graph schema, and proven AI parser
- [x] **Phase 2: Core Graph** - Full sync pipeline with incremental updates and cross-layer impact analysis (completed 2026-03-09)
- [x] **Phase 3: Full CLI** - Natural language query, dead code detection, check command, and machine-readable output (completed 2026-03-09)
- [x] **Phase 4: MCP Server** - AI agent integration exposing graph operations as Claude Code tools (completed 2026-03-09)

## Phase Details

### Phase 1: Foundation
**Goal**: Users can initialize a working CodeGraph environment and prove that AI correctly extracts a consistent graph from source code
**Depends on**: Nothing (first phase)
**Requirements**: INIT-01, INIT-02, INIT-03, GRPH-01, GRPH-02, GRPH-03, SYNC-04
**Success Criteria** (what must be TRUE):
  1. User runs `codegraph init` and Neo4j starts via Docker, config is written, and connectivity is confirmed — all in one command with no manual Docker steps
  2. User runs `codegraph status` and sees Neo4j health, indexed node count, and last sync timestamp
  3. The `.codegraph.json` config file is committable (no secrets) and controls project settings
  4. The AI parser extracts structured nodes and edges from any source file and Zod validates the output before any database write
  5. Re-running the parser on the same file produces identical graph output (determinism verified)
**Plans**: 3 plans

Plans:
- [ ] 01-01-PLAN.md — Project scaffold, Zod graph schema, types, and config system
- [ ] 01-02-PLAN.md — Docker manager, Neo4j client, schema constraints, and codegraph init command
- [ ] 01-03-PLAN.md — Status command, AI parser (Claude CLI subprocess), graph writer, and determinism test

### Phase 2: Core Graph
**Goal**: Users can sync their entire codebase into a graph and instantly see the full dependency chain affected by any change
**Depends on**: Phase 1
**Requirements**: SYNC-01, SYNC-02, SYNC-03, IMPT-01, IMPT-02, IMPT-03
**Success Criteria** (what must be TRUE):
  1. User runs `codegraph sync` and all project files are parsed and written to Neo4j as a connected graph
  2. A second `codegraph sync` only re-parses files that changed since the last sync (incremental by file hash)
  3. After a file is deleted, re-running `codegraph sync` removes its orphaned nodes from the graph
  4. User runs `codegraph impact users.email` and sees all affected components (endpoints, schemas, tests) grouped by type in a human-readable tree
  5. Impact analysis traverses from DBColumn through JSONSchema through Endpoint through Test in a single query
**Plans**: 2 plans

Plans:
- [ ] 02-01-PLAN.md — Sync pipeline: file discovery, SHA-256 hashing, incremental parse, mark-and-sweep orphan deletion, codegraph sync command
- [ ] 02-02-PLAN.md — Impact analysis: Cypher variable-length traversal query, chalk tree display, codegraph impact command

### Phase 3: Full CLI
**Goal**: Users have a complete, polished CLI tool with natural language query, dead code detection, CI integration, and machine-readable output
**Depends on**: Phase 2
**Requirements**: QURY-01, ADVN-01, ADVN-02, ADVN-03
**Success Criteria** (what must be TRUE):
  1. User runs `codegraph query "which endpoints use the users table"` and receives a meaningful answer derived from the graph
  2. Any CLI command accepts `--json` and returns machine-readable output suitable for CI pipelines
  3. User runs `codegraph dead-code` and sees a list of nodes with zero incoming edges (unused code candidates)
  4. User runs `codegraph check` in a PR workflow and it reports breaking changes detected against the current graph
**Plans**: 2 plans

Plans:
- [ ] 03-01-PLAN.md — Global --json flag, retrofit existing commands with JSON output, dead-code detection command
- [ ] 03-02-PLAN.md — Natural language query via Claude CLI, breaking-change check command with baseline snapshot/diff

### Phase 4: MCP Server
**Goal**: AI agents using Claude Code can query the CodeGraph graph and trigger syncs as natural tools during development sessions
**Depends on**: Phase 3
**Requirements**: AIML-01, AIML-02
**Success Criteria** (what must be TRUE):
  1. Claude Code can invoke `get_impact_of_change` without being explicitly prompted — it selects the tool organically when a change is made
  2. MCP tools are named from developer intent (e.g., `get_impact_of_change`, `sync_codebase`) not from internal query mechanics
  3. CodeGraph runs as an MCP Server that Claude Code connects to via project-scoped configuration
**Plans**: 1 plan

Plans:
- [ ] 04-01-PLAN.md — MCP Server with three intent-named tools (get_impact_of_change, query_codebase, sync_codebase), .mcp.json registration, multi-entry tsup build

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation | 3/3 | Complete |  |
| 2. Core Graph | 2/2 | Complete   | 2026-03-09 |
| 3. Full CLI | 2/2 | Complete   | 2026-03-09 |
| 4. MCP Server | 1/1 | Complete   | 2026-03-09 |
