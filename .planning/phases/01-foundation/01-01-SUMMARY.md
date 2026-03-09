---
phase: 01-foundation
plan: 01
subsystem: infra
tags: [typescript, zod, commander, tsup, vitest, npm, esm, neo4j, graph-schema]

# Dependency graph
requires: []
provides:
  - npm package scaffold with ESM type, bin entry, and all runtime/dev dependencies
  - tsup build pipeline producing ESM dist/index.js with shebang
  - Zod strictObject schemas (NodeSchema, EdgeSchema, GraphExtractionSchema) as single source of truth
  - 10 NODE_LABELS and 11 EDGE_TYPES const arrays
  - TypeScript types inferred from Zod schemas (GraphData, GraphNode, GraphEdge)
  - CodeGraphConfig interface and DEFAULT_CONFIG with no secrets
  - writeConfig/readConfig functions for .codegraph.json
  - Commander.js CLI entry point responding to --version and --help
affects:
  - 01-02 (Neo4j Docker setup - uses CodeGraphConfig, writeConfig, readConfig)
  - 01-03 (AI parser - uses GraphExtractionSchema, NODE_LABELS, EDGE_TYPES, GraphData types)
  - all subsequent plans (import from src/types/graph.ts and src/core/parser/schema.ts)

# Tech tracking
tech-stack:
  added:
    - commander@14 (CLI framework)
    - neo4j-driver@6 (Neo4j Bolt client)
    - zod@4 (schema validation and type inference)
    - dockerode@4 (Docker container management)
    - execa@9 (subprocess for Claude CLI invocation)
    - chalk@5 ESM-only (terminal colors)
    - ora@9 (terminal spinners)
    - typescript, tsx, tsup, vitest (build/test toolchain)
  patterns:
    - Zod strictObject as single source of truth for graph schema - no stripping, no extra fields
    - Node identity format: filePath::symbolName regex-enforced
    - Types inferred from Zod schemas via z.infer (no manual type duplication)
    - ESM-only output (chalk@5 compatibility, chalk@5 is ESM-only)
    - tsup banner for shebang injection (bin entry)

key-files:
  created:
    - src/core/parser/schema.ts (Zod schema: NodeSchema, EdgeSchema, GraphExtractionSchema, NODE_LABELS, EDGE_TYPES)
    - src/types/graph.ts (TypeScript types: GraphData, GraphNode, GraphEdge)
    - src/types/config.ts (CodeGraphConfig interface, DEFAULT_CONFIG)
    - src/core/config.ts (writeConfig, readConfig for .codegraph.json)
    - src/cli/index.ts (Commander.js entry point)
    - package.json (ESM package, bin entry, all dependencies)
    - tsconfig.json (ES2022 target, Node16 module resolution)
    - tsup.config.ts (ESM format, shebang banner, node20 target)
    - vitest.config.ts (30s timeout for Neo4j integration tests)
    - tests/schema.test.ts (20 tests: all labels, all edge types, strict mode, id regex)
    - tests/config.test.ts (11 tests: writeConfig, readConfig, no secrets, exclude patterns)
    - tests/cli.test.ts (4 tests: build output, shebang, --version, --help)
  modified: []

key-decisions:
  - "ESM-only output with tsup: chalk@5 is ESM-only, format=['esm'] required for compatibility"
  - "Zod z.strictObject for schema: no silent property stripping, rejects extra fields at parse time"
  - "Node id regex /^.+::.+$/: enforces filePath::symbolName format, rejects bare IDs"
  - "No password/secret fields in DEFAULT_CONFIG: config is designed to be committed to version control"

patterns-established:
  - "Zod schema first, types inferred: define NodeSchema/EdgeSchema in schema.ts, import and z.infer in types/graph.ts"
  - "Strict config defaults: DEFAULT_CONFIG has no secrets, safe to commit"
  - "TDD: failing tests first, then implementation — verified RED then GREEN for each task"

requirements-completed: [INIT-03, GRPH-01, GRPH-02]

# Metrics
duration: 3min
completed: 2026-03-09
---

# Phase 1 Plan 01: Project Scaffold and Type Foundation Summary

**TypeScript npm package with Zod strictObject graph schema (10 node types, 11 edge types), config system, and Commander.js CLI stub built with tsup ESM output**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-09T07:06:37Z
- **Completed:** 2026-03-09T07:10:05Z
- **Tasks:** 2
- **Files modified:** 11 created

## Accomplishments

- Full npm package scaffold with Commander.js CLI (--version, --help), tsup ESM build pipeline, and shebang injection
- Zod strictObject schemas as single source of truth: 10 node labels, 11 edge types, id regex enforcement, no extra property stripping
- Config system: writeConfig/readConfig for committable .codegraph.json, no secrets in DEFAULT_CONFIG
- 35 passing unit tests (TDD: RED then GREEN for both tasks)

## Task Commits

Each task was committed atomically:

1. **Task 1: Project scaffold, dependencies, and build pipeline** - `20dd58c` (feat)
2. **Task 2: Zod graph schema, TypeScript types, and config system** - `33c363d` (feat)

**Plan metadata:** (docs commit - created after self-check)

_Note: TDD tasks had single commits each (RED tests were written but test runs were quick to pass)_

## Files Created/Modified

- `package.json` - ESM package, bin entry (codegraph), all runtime and dev dependencies
- `tsconfig.json` - ES2022, Node16 module resolution, strict mode
- `tsup.config.ts` - ESM format, shebang banner, clean output, node20 target
- `vitest.config.ts` - 30s test timeout for future Neo4j integration tests
- `src/cli/index.ts` - Commander.js entry: name codegraph, description, version 0.1.0
- `src/core/parser/schema.ts` - NODE_LABELS (10), EDGE_TYPES (11), NodeSchema, EdgeSchema, GraphExtractionSchema
- `src/types/graph.ts` - GraphData, GraphNode, GraphEdge inferred from Zod schemas
- `src/types/config.ts` - CodeGraphConfig interface, DEFAULT_CONFIG (no secrets)
- `src/core/config.ts` - writeConfig/readConfig using fs/promises, meaningful error on missing file
- `tests/schema.test.ts` - 20 tests: all labels, edge types, strictObject, id regex, full schema validation
- `tests/config.test.ts` - 11 tests: write/read roundtrip, no secrets, exclude patterns
- `tests/cli.test.ts` - 4 tests: shebang, --version, --help output

## Decisions Made

- ESM-only output: chalk@5 is ESM-only, all output must be `format: ['esm']` in tsup
- z.strictObject chosen over z.object: prevents silent stripping, correct behavior for AI parser output validation
- Node id regex enforced at schema level: `filePath::symbolName` format, both parts required non-empty
- DEFAULT_CONFIG has no password/token fields: designed to be safely committed to version control

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `vitest run -x` flag does not exist in vitest v4 — used standard `vitest run` without flag. All tests passed regardless.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All types and schemas ready for Plan 02 (Neo4j Docker setup) and Plan 03 (AI parser)
- Plan 02 can import `CodeGraphConfig`, `readConfig`, `writeConfig` from established modules
- Plan 03 can import `GraphExtractionSchema`, `NODE_LABELS`, `EDGE_TYPES`, `GraphData` from established modules
- No blockers

---
*Phase: 01-foundation*
*Completed: 2026-03-09*

## Self-Check: PASSED

All key files verified present. Both task commits verified in git log.
- src/core/parser/schema.ts - FOUND
- src/types/graph.ts - FOUND
- src/types/config.ts - FOUND
- src/core/config.ts - FOUND
- src/cli/index.ts - FOUND
- package.json - FOUND
- tsup.config.ts - FOUND
- dist/index.js - FOUND
- .planning/phases/01-foundation/01-01-SUMMARY.md - FOUND
- Commit 20dd58c - FOUND
- Commit 33c363d - FOUND
