---
phase: 03-full-cli
plan: 01
subsystem: cli
tags: [commander, json, dead-code, cypher, neo4j]

# Dependency graph
requires:
  - phase: 02-core-graph
    provides: getImpact, syncProject, getDriver — the core functions the CLI wraps
provides:
  - Global --json flag on all codegraph commands (impact, sync, status, dead-code)
  - Dead-code detection via getDeadCode() Cypher query with entry-point filtering
  - Machine-readable JSON output for CI pipeline integration (ADVN-01)
  - codegraph dead-code command listing zero-in-degree nodes (ADVN-02)
affects: [04-mcp-server]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "cmd.optsWithGlobals<{ json?: boolean }>() for reading global flags in subcommands"
    - "ENTRY_POINT_LABELS Set for filtering expected zero-in-degree nodes"
    - "Null spinner pattern: const spinner = opts.json ? null : ora().start() to suppress stdout contamination"
    - "makeTestProgram() wrapper in tests to simulate parent program with global --json option"

key-files:
  created:
    - src/core/dead-code/query.ts
    - src/cli/commands/dead-code.ts
    - tests/json-output.test.ts
    - tests/dead-code.test.ts
  modified:
    - src/cli/index.ts
    - src/cli/commands/impact.ts
    - src/cli/commands/sync.ts
    - src/cli/commands/status.ts

key-decisions:
  - "cmd.optsWithGlobals() not this.optsWithGlobals(): arrow functions don't bind this, captured cmd variable is cleaner"
  - "Null spinner when --json: const spinner = opts.json ? null : ora() prevents any spinner text contaminating stdout"
  - "Status command refactored from chained .action() to captured cmd variable to access optsWithGlobals()"
  - "ENTRY_POINT_LABELS Set(['Endpoint','Service','Test','File']): these nodes have no incoming edges by design"
  - "Test wrapper makeTestProgram() creates parent Command with --json to simulate real CLI parent-child option inheritance"
  - "allowUnknownOption(true) on parent in tests: Commander requires this to not reject subcommand args as unknown"

patterns-established:
  - "Global option access pattern: cmd.optsWithGlobals<{ json?: boolean }>() at top of action handler"
  - "JSON output guard: if (opts.json) { console.log(JSON.stringify(result, null, 2)) } else { existing display }"
  - "Test isolation pattern: makeTestProgram(subCmd) wraps subcommands with parent for global option testing"

requirements-completed: [ADVN-01, ADVN-02]

# Metrics
duration: 5min
completed: 2026-03-09
---

# Phase 3 Plan 01: Full CLI Summary

**Global --json flag on all CLI commands plus dead-code detection via zero-incoming-edge Cypher query with entry-point filtering**

## Performance

- **Duration:** 5 min
- **Started:** 2026-03-09T09:01:53Z
- **Completed:** 2026-03-09T09:07:00Z
- **Tasks:** 2
- **Files modified:** 8 (4 modified, 4 created)

## Accomplishments
- Added `.option('--json')` to root program; all existing commands (impact, sync, status) now emit clean JSON to stdout
- Ora spinner is suppressed entirely when `--json` is active — no stdout contamination
- Status command refactored from chained API to captured `cmd` variable for proper `optsWithGlobals()` access
- New `codegraph dead-code` command finds zero-incoming-edge nodes with entry-point label filtering
- 10 new unit tests covering all JSON branches and dead-code query logic

## Task Commits

Each task was committed atomically:

1. **Task 1: Global --json flag + retrofit existing commands** - `8081297` (feat)
2. **Task 2: Dead-code detection core module, CLI command, and tests** - `ef9e4bd` (feat)

_Note: TDD tasks had RED phase (tests written and confirmed failing) before GREEN phase (implementation)._

## Files Created/Modified
- `src/cli/index.ts` - Added global --json option; imported and registered makeDeadCodeCommand()
- `src/cli/commands/impact.ts` - Added optsWithGlobals() check; JSON branch emits ImpactResult
- `src/cli/commands/sync.ts` - Null spinner when --json; JSON branch emits SyncResult
- `src/cli/commands/status.ts` - Refactored to captured cmd variable; JSON branch for connected/disconnected
- `src/core/dead-code/query.ts` - getDeadCode() with NOT ()-[]->(n) Cypher and ENTRY_POINT_LABELS filter
- `src/cli/commands/dead-code.ts` - makeDeadCodeCommand() with JSON + human-readable grouped tree output
- `tests/json-output.test.ts` - 5 tests verifying JSON validity and no ANSI escapes for all commands
- `tests/dead-code.test.ts` - 5 tests covering query result mapping, entry-point filtering, Cypher pattern

## Decisions Made
- `cmd.optsWithGlobals()` used over `this.optsWithGlobals()` — arrow function closures don't bind `this`
- Spinner suppressed completely (not just silenced) when `--json` is set — `ora` writes to stdout and would corrupt JSON
- Status command refactored from chained `.action()` to captured `cmd` — required to call `cmd.optsWithGlobals()`
- `ENTRY_POINT_LABELS = new Set(['Endpoint', 'Service', 'Test', 'File'])` — these nodes have no callers by architectural design, not by being dead code
- Test wrapper `makeTestProgram()` creates parent Command with global `--json` — needed because tests invoke subcommands in isolation without the real parent program
- `allowUnknownOption(true)` on parent in test wrapper — Commander rejects subcommand args as unknown without this

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Commander version uses `allowUnknownOption` (singular) not `allowUnknownOptions` (plural)**
- **Found during:** Task 1 (json-output test setup)
- **Issue:** Plan's test approach required parent command to not reject subcommand args; `allowUnknownOptions` not a function in this Commander version
- **Fix:** Used `allowUnknownOption(true)` (singular) after confirming via inspection
- **Files modified:** tests/json-output.test.ts
- **Verification:** Tests pass after correction
- **Committed in:** 8081297 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking — API surface mismatch)
**Impact on plan:** Minor API spelling correction, no architectural change.

## Issues Encountered
- Commander.js `optsWithGlobals()` only traverses parent chain when commands are wired together — testing subcommands in isolation requires wrapping in a parent program with the global option defined.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All CLI commands now CI-friendly: any pipeline can call `codegraph <cmd> --json` and parse output
- Dead-code detection is ready for MCP server integration as a graph tool
- Build succeeds: `npx tsup` produces dist/index.js with no errors
- Full test suite: 89 tests passing (13 test files, 2 skipped integration tests)
- No blockers for Phase 4 (MCP Server)

---
*Phase: 03-full-cli*
*Completed: 2026-03-09*
