---
phase: 03-full-cli
plan: 02
subsystem: cli
tags: [neo4j, cypher, claude-cli, nl-query, mutation-guard, baseline, diff, breaking-changes]

# Dependency graph
requires:
  - phase: 03-full-cli-01
    provides: global --json flag, cmd.optsWithGlobals pattern, makeXxxCommand pattern, ora spinner pattern
  - phase: 02-core-graph
    provides: getDriver/closeDriver from neo4j/client.ts, NODE_LABELS/EDGE_TYPES from schema.ts
provides:
  - codegraph query <question>: NL-to-Cypher via Claude CLI subprocess with mutation guard
  - codegraph check --save-baseline: capture and save .codegraph-baseline.json
  - codegraph check: diff live graph against baseline, exit 1 on breaking changes
affects: [phase-04, ci-integration, future-query-features]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Mutation guard: /\\b(MERGE|CREATE|SET|DELETE|REMOVE|DETACH)\\b/i applied before Neo4j execution"
    - "Graph snapshot as JSON file: nodeIds + edgeFingerprints arrays in .codegraph-baseline.json"
    - "CI-safe exit codes: process.exit(1) on breaking changes, exit 0 otherwise"
    - "Empty graph pre-check: count(n) before NL query to surface sync error early"

key-files:
  created:
    - src/core/query/nl-query.ts
    - src/cli/commands/query.ts
    - src/core/check/snapshot.ts
    - src/core/check/diff.ts
    - src/cli/commands/check.ts
    - tests/query.test.ts
    - tests/check.test.ts
  modified:
    - src/cli/index.ts

key-decisions:
  - "Mutation guard regex /\\b(MERGE|CREATE|SET|DELETE|REMOVE|DETACH)\\b/i: case-insensitive word-boundary match catches all write operations"
  - "Empty graph pre-check via count(n): returns actionable error 'Run codegraph sync first' before calling Claude CLI"
  - "Edge fingerprints as 'fromId->type->toId' strings: human-readable, sortable, diff-able without special data structures"
  - "Additions not breaking: diffSnapshots only reports removals, new nodes/edges in live are never flagged"
  - "process.exit(1) on breaking changes: CI-safe pattern matches codegraph check contract for pipeline integration"

patterns-established:
  - "NL query pattern: Claude CLI subprocess → raw text Cypher → mutation guard → Neo4j executeQuery"
  - "Snapshot diff pattern: Set-based lookup for O(n) removal detection across nodeIds and edgeFingerprints"
  - "Check command pattern: --save-baseline writes baseline, default invocation diffs and exits appropriately"

requirements-completed: [QURY-01, ADVN-03]

# Metrics
duration: 3min
completed: 2026-03-09
---

# Phase 3 Plan 02: NL Query and Breaking-Change Detection Summary

**NL-to-Cypher query command with Claude CLI subprocess and mutation guard, plus graph snapshot/diff check command with CI-safe exit codes**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-09T09:09:40Z
- **Completed:** 2026-03-09T09:12:50Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments
- `codegraph query <question>` sends NL question to Claude CLI haiku, receives raw Cypher, applies mutation guard (MERGE/CREATE/SET/DELETE/REMOVE/DETACH rejection), executes safe Cypher against Neo4j, returns records
- `codegraph check --save-baseline` captures current graph (node IDs + edge fingerprints) and writes `.codegraph-baseline.json`
- `codegraph check` loads saved baseline, captures live graph, diffs for removed nodes/edges, exits 1 on breaking changes (CI-safe)
- Both commands support `--json` for machine-readable output; 17 new tests pass, full suite 106 pass 0 regressions

## Task Commits

Each task was committed atomically:

1. **Task 1: NL query core module, CLI command, and tests** - `a0ab6d7` (feat)
2. **Task 2: Check command with baseline snapshot, diff, and tests** - `de0a493` (feat)

_Note: TDD tasks — both used RED (failing tests) then GREEN (implementation) approach_

## Files Created/Modified
- `src/core/query/nl-query.ts` - NLQueryResult interface, buildNLQueryPrompt, nlQuery with mutation guard and empty-graph check
- `src/cli/commands/query.ts` - makeQueryCommand: codegraph query <question> with ora spinner and --json
- `src/core/check/snapshot.ts` - GraphSnapshot interface, saveSnapshot/loadSnapshot for .codegraph-baseline.json
- `src/core/check/diff.ts` - BreakingChange/CheckResult interfaces, captureSnapshot via Neo4j, diffSnapshots (removals only)
- `src/cli/commands/check.ts` - makeCheckCommand: --save-baseline and diff modes with CI exit codes
- `src/cli/index.ts` - Added makeQueryCommand and makeCheckCommand imports and addCommand calls
- `tests/query.test.ts` - 8 tests: prompt building, mutation guard (MERGE/CREATE/DELETE), success path, Claude failure, Neo4j failure
- `tests/check.test.ts` - 9 tests: save/load snapshot, null on missing file, captureSnapshot Cypher, diffSnapshots removals/additions/identical

## Decisions Made
- Mutation guard regex `/\b(MERGE|CREATE|SET|DELETE|REMOVE|DETACH)\b/i` with word boundaries ensures partial matches don't slip through (e.g., "CREATES" won't trigger but "CREATE" will)
- Empty graph pre-check before calling Claude CLI prevents wasting API calls and surfaces the actionable error message early
- Edge fingerprints as `fromId->type->toId` strings are human-readable, trivially sortable and diff-able, and match the Neo4j Cypher concatenation pattern
- `diffSnapshots` is a pure function (no Neo4j calls) — clean separation from `captureSnapshot` enables direct unit testing without mocks

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Vitest v4 does not support `-x` flag (unknown option) — used plain `npx vitest run` without the flag. Tests passed correctly.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- `codegraph query` and `codegraph check` are fully functional and wired into the CLI
- Full test suite passes with no regressions
- Build succeeds (32.63 KB ESM bundle)
- Ready for Phase 3 Plan 03 (remaining CLI plans or Phase 4)

## Self-Check: PASSED

All files verified present. All commits verified in git history.

---
*Phase: 03-full-cli*
*Completed: 2026-03-09*
