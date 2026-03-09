---
phase: 01-foundation
plan: 03
subsystem: infra
tags: [commander, chalk, neo4j-driver, execa, zod, claude-cli, graph-writer, status-command, ai-parser]

# Dependency graph
requires:
  - phase: 01-01
    provides: GraphExtractionSchema, GraphData types, NODE_LABELS, EDGE_TYPES, Commander CLI entry
  - phase: 01-02
    provides: getDriver/closeDriver singleton, readConfig, Neo4j MERGE constraints

provides:
  - codegraph status command (Neo4j health, node count, sync placeholder)
  - Graph writer using MERGE for idempotent node and edge persistence
  - AI parser invoking Claude CLI subprocess with structured JSON output
  - Full Phase 1 test suite: 52 passing, 2 integration tests skipped

affects:
  - 02-sync (AI parser produces GraphData that sync pipeline writes via writeGraph)
  - all subsequent plans (use writeGraph for all graph persistence)

# Tech tracking
tech-stack:
  added:
    - chalk@5 for status command terminal formatting (green/red connection indicators)
    - z.toJSONSchema() from Zod v4 built-in for --json-schema flag generation
  patterns:
    - MERGE-only graph writes: writer.ts always uses MERGE (never CREATE), backed by constraints
    - Claude CLI subprocess via execa with stdio ['inherit', 'pipe', 'pipe'] to prevent hang
    - Zod strict schema validation of Claude CLI output before any use
    - Skip-and-warn on parse failure: no retry, file is skipped, processing continues
    - Status command tries readConfig() first; exits 1 with message if not initialized

key-files:
  created:
    - src/cli/commands/status.ts (makeStatusCommand — health display with chalk formatting)
    - src/core/graph/writer.ts (writeGraph — MERGE-based node/edge persistence)
    - src/core/parser/ai-parser.ts (parseFile — Claude CLI subprocess with Zod validation)
    - tests/status.test.ts (4 unit tests: connected, disconnected, no-config, closeDriver)
    - tests/ai-parser.test.ts (9 unit tests with mocked execa, 2 integration tests skipped)
  modified:
    - src/cli/index.ts (added program.addCommand(makeStatusCommand()))

key-decisions:
  - "z.toJSONSchema() for --json-schema flag: Zod v4 built-in, avoids manual schema construction"
  - "Integration determinism test marked skip: requires live Claude CLI, present for Phase 1 gate"
  - "stdio ['inherit', 'pipe', 'pipe']: stdin inherit prevents Claude CLI from hanging waiting for input"

patterns-established:
  - "MERGE-only writes: all graph writes go through writeGraph which uses MERGE (never CREATE)"
  - "Parser null contract: parseFile returns null (not throws) on any failure — callers check null"
  - "Subprocess isolation: execa with stdio inherit for stdin, pipe for stdout/stderr collection"

requirements-completed: [INIT-02, SYNC-04]

# Metrics
duration: 4min
completed: 2026-03-09
---

# Phase 1 Plan 03: Status Command, Graph Writer, and AI Parser Summary

**`codegraph status` showing Neo4j health + node count, MERGE-based graph writer, and Claude CLI subprocess parser with Zod strict validation completing Phase 1**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-09T07:23:38Z
- **Completed:** 2026-03-09T07:27:30Z
- **Tasks:** 2
- **Files modified:** 5 created, 1 modified

## Accomplishments

- `codegraph status` displays green/red Neo4j connection health, node count, sync placeholder, and full URI
- Graph writer uses MERGE exclusively for nodes and edges — backed by 10 uniqueness constraints from Plan 02
- AI parser invokes Claude CLI via execa with `--model haiku --output-format json --json-schema` and `stdio: ['inherit', 'pipe', 'pipe']`
- Zod strict schema validates all Claude CLI output before returning; returns null and warns on any failure
- Full Phase 1 test suite: 52 tests passing, 2 integration tests present (marked skip, require Claude CLI)

## Task Commits

Each task was committed atomically:

1. **Task 1: Status command and graph writer** - `00835df` (feat)
2. **Task 2: AI parser with Claude CLI subprocess and determinism test** - `b6de70a` (feat)

**Plan metadata:** (docs commit - created after self-check)

## Files Created/Modified

- `src/cli/commands/status.ts` - makeStatusCommand with chalk formatting, connected/disconnected states, node count query
- `src/core/graph/writer.ts` - writeGraph using MERGE for nodes and edges, never CREATE
- `src/core/parser/ai-parser.ts` - buildPrompt and parseFile with Claude CLI subprocess, Zod validation, skip-and-warn
- `src/cli/index.ts` - added program.addCommand(makeStatusCommand())
- `tests/status.test.ts` - 4 unit tests: connected shows count, disconnected shows error, no-config exits 1, closeDriver always called
- `tests/ai-parser.test.ts` - 9 unit tests (mocked execa): valid JSON, invalid JSON, extra props, execa throw, correct flags, stdio config, invalid label; 2 integration tests marked skip

## Decisions Made

- **z.toJSONSchema() from Zod v4 built-in**: No need to manually construct JSON Schema — `z.toJSONSchema(GraphExtractionSchema)` produces the required schema for `--json-schema` flag.
- **Integration determinism test marked skip**: The test exists and is executable, but requires a working Claude CLI installation. Marked as `.skip` so the full suite passes without Claude CLI in CI, and can be run manually with `describe.skip` removed.
- **stdio: ['inherit', 'pipe', 'pipe']**: stdin must be `inherit` (not `pipe`). If stdin is `pipe` and Claude CLI attempts to read from it, the process hangs waiting for input that never arrives.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Phase 1 complete: scaffold, Neo4j Docker, `codegraph init`, `codegraph status`, graph writer (MERGE), AI parser all done
- Phase 2 (sync pipeline) can import `parseFile` from `src/core/parser/ai-parser.ts` and `writeGraph` from `src/core/graph/writer.ts`
- Uniqueness constraints from Plan 02 back all `writeGraph` MERGE operations
- Integration determinism test (Phase 1 gate) present at `tests/ai-parser.test.ts` — remove `.skip` to run against live Claude CLI
- No blockers

---
*Phase: 01-foundation*
*Completed: 2026-03-09*

## Self-Check: PASSED

All key files verified present. Both task commits verified in git log.
- src/cli/commands/status.ts - FOUND
- src/core/graph/writer.ts - FOUND
- src/core/parser/ai-parser.ts - FOUND
- src/cli/index.ts - FOUND
- tests/status.test.ts - FOUND
- tests/ai-parser.test.ts - FOUND
- .planning/phases/01-foundation/01-03-SUMMARY.md - FOUND
- Commit 00835df - FOUND
- Commit b6de70a - FOUND
