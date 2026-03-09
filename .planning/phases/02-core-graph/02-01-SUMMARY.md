---
phase: 02-core-graph
plan: 01
subsystem: sync
tags: [fast-glob, sha256, neo4j, mark-and-sweep, incremental-sync, tdd]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: writeGraph(), parseFile(), getDriver(), readConfig(), CodeGraphConfig types
provides:
  - computeHash() SHA-256 file content hashing (src/core/sync/file-hash.ts)
  - sweepOrphans() mark-and-sweep orphan node deletion (src/core/sync/sweeper.ts)
  - syncProject() full incremental sync pipeline (src/core/sync/pipeline.ts)
  - writeGraph() extended with syncRunId/contentHash/filePath options (src/core/graph/writer.ts)
  - codegraph sync CLI command with ora spinner (src/cli/commands/sync.ts)
affects: [03-impact-analysis, 04-mcp-server]

# Tech tracking
tech-stack:
  added: [fast-glob]
  patterns:
    - "syncRunId stamped on all nodes — enables mark-and-sweep orphan detection"
    - "count-then-delete pattern in sweepOrphans — avoids unnecessary write transactions"
    - "TDD RED/GREEN for all sync modules — tests written before implementation"
    - "Mocked driver pattern for unit tests — no live Neo4j required in CI"
    - "Sequential file processing in pipeline — avoids overwhelming AI parser"

key-files:
  created:
    - src/core/sync/file-hash.ts
    - src/core/sync/sweeper.ts
    - src/core/sync/pipeline.ts
    - src/cli/commands/sync.ts
    - tests/sync-incremental.test.ts
    - tests/sync.test.ts
  modified:
    - src/core/graph/writer.ts (added WriteGraphOptions with syncRunId/contentHash/filePath)
    - src/cli/index.ts (wired makeSyncCommand)

key-decisions:
  - "syncRunId via randomUUID() per sync run — each run gets a unique ID for mark-and-sweep"
  - "sweepOrphans count-then-delete — count first to avoid empty write transactions"
  - "CALL {} IN TRANSACTIONS fallback — handles Neo4j versions without batched execute support"
  - "Sequential file processing in pipeline — prevents overwhelming Claude CLI subprocess"
  - "writeGraph backward compatible — undefined options = Phase 1 behavior preserved"
  - "File nodes use id=filePath::file — consistent with node id convention filePath::symbolName"

patterns-established:
  - "Mark-and-sweep sync: stamp syncRunId on every node touched in a run, sweep nodes without it"
  - "Incremental hash check: MATCH File node, compare contentHash, skip if same"
  - "Pipeline onProgress callback: spinner.text updated per-file for UX feedback"

requirements-completed: [SYNC-01, SYNC-02, SYNC-03]

# Metrics
duration: 15min
completed: 2026-03-09
---

# Phase 2 Plan 01: Sync Pipeline Summary

**SHA-256 incremental sync pipeline with syncRunId mark-and-sweep orphan deletion, fast-glob discovery, and `codegraph sync` CLI command backed by 19 unit tests (no Neo4j required)**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-03-09T08:07:49Z
- **Completed:** 2026-03-09T08:22:00Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments

- Full sync pipeline: fast-glob file discovery, SHA-256 hash-based incremental skipping, AI parse for changed files, syncRunId-stamped graph writes, and mark-and-sweep orphan deletion
- `codegraph sync` CLI command with ora progress spinner and scanned/parsed/skipped/deleted/errors summary
- Extended `writeGraph()` with optional syncRunId/contentHash/filePath — backward compatible with Phase 1
- 19 unit tests (10 + 9) covering all behaviors without requiring live Neo4j

## Task Commits

Each task was committed atomically:

1. **Task 1: Sync core modules** - `0893154` (feat)
   - file-hash.ts, sweeper.ts, writeGraph extension, sync-incremental tests
2. **Task 2: Sync pipeline and CLI** - `16cfa50` (feat)
   - pipeline.ts, sync.ts command, cli/index.ts wire-up, sync tests

_Note: Both tasks used TDD (RED failing tests committed as part of implementation commit)_

## Files Created/Modified

- `src/core/sync/file-hash.ts` - computeHash() using node:crypto SHA-256
- `src/core/sync/sweeper.ts` - sweepOrphans() with count-then-delete, batched transaction fallback
- `src/core/sync/pipeline.ts` - syncProject() full pipeline with SyncResult
- `src/cli/commands/sync.ts` - makeSyncCommand() with ora spinner and result display
- `src/core/graph/writer.ts` - Extended with WriteGraphOptions (syncRunId, contentHash, filePath)
- `src/cli/index.ts` - Added makeSyncCommand() registration
- `tests/sync-incremental.test.ts` - 10 unit tests for computeHash, writeGraph, sweepOrphans
- `tests/sync.test.ts` - 9 unit tests for syncProject pipeline

## Decisions Made

- **syncRunId via randomUUID():** Each sync run gets a fresh UUID stamped on every node touched; nodes without the current syncRunId are orphans.
- **count-then-delete pattern:** sweepOrphans counts before deleting to avoid empty write transactions.
- **CALL {} IN TRANSACTIONS fallback:** Some Neo4j configurations don't support batched execution via executeQuery; fallback to simple DETACH DELETE ensures correctness.
- **Sequential file processing:** Parallel AI parse would overwhelm Claude CLI subprocess; sequential ensures predictable throughput.
- **writeGraph backward compatible:** Adding optional WriteGraphOptions means all Phase 1 callers work without modification.
- **File nodes use id=filePath::file:** Consistent with the established `filePath::symbolName` convention from Phase 1.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required beyond what Phase 1 established.

## Next Phase Readiness

- `codegraph sync` is fully operational — graph data can now be populated for impact analysis
- All 71 Phase 1 + Phase 2 unit tests pass; 2 skipped due to Docker/Neo4j availability
- Build succeeds with no errors (`npx tsup`)
- Phase 3 (impact analysis) can now query the populated graph

---
*Phase: 02-core-graph*
*Completed: 2026-03-09*
